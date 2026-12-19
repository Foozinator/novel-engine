import { mkdirSync } from 'node:fs';
import { APP_NAME } from '@domain/constants';
import { MigrationBackupError } from '@infra/database';
import { acquireDataFolderLock, describeHolder } from '@infra/lock';
import { composeApp } from '../main/composition';
import { checkUsable } from '../main/dataLocation';
import { registerIpcHandlers } from '../main/ipc/handlers';
import { ChannelRouter } from '../main/ipc/router';
import { createServerApp } from './app';
import { ClientRegistry } from './ClientRegistry';
import { ConfigError, loadConfig } from './config';
import { FileStore } from './FileStore';
import { WebHost } from './WebHost';

/**
 * Headless server entry (#73). The same services and handlers as the desktop
 * app, served to browsers instead of a window. Run it with `npm run serve`.
 *
 * Unlike the desktop app this does not call `fixShellPath()`: the server is
 * started from a service manager or a container, where PATH is already set.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * What must be undone on the way out: the data-folder lock, and the services
 * (watchers, database). Set as startup proceeds, so a failure at any point
 * releases whatever was already taken.
 */
const cleanup: { lock: (() => void) | null; dispose: (() => void) | null } = { lock: null, dispose: null };

function releaseEverything(): void {
  for (const step of [cleanup.dispose, cleanup.lock]) {
    try {
      step?.();
    } catch (err) {
      console.error('[server] cleanup failed:', err);
    }
  }
  cleanup.dispose = null;
  cleanup.lock = null;
}

async function main(): Promise<void> {
  const config = loadConfig(process.env);

  const problem = checkUsable(config.dataDir);
  if (problem) throw new ConfigError(problem);
  mkdirSync(config.stateDir, { recursive: true, mode: 0o700 });

  // One process per data folder (#75).
  const lock = acquireDataFolderLock(config.dataDir, APP_NAME);
  if (!lock.acquired) {
    throw new ConfigError(`The data folder is already in use by ${describeHolder(lock.holder)}: ${config.dataDir}`);
  }
  cleanup.lock = lock.release;

  const files = new FileStore(config.stateDir);
  const clients = new ClientRegistry();
  const host = new WebHost(files, clients);

  let composition;
  try {
    composition = await composeApp({
      userDataPath: config.dataDir,
      resourcesPath: config.resourcesPath,
      agentsSourceDir: config.agentsSourceDir,
      guideSourcePath: config.guideSourcePath,
      host,
      events: clients,
      claudeOnly: config.claudeOnly,
    });
  } catch (err) {
    if (err instanceof MigrationBackupError) throw new ConfigError(`Cannot start: ${err.message}`);
    throw err;
  }
  cleanup.dispose = composition.dispose;

  // The deployment decides page fetching, not the page (#73).
  await composition.services.settings.update({ allowWebFetch: config.allowWebFetch });

  const router = new ChannelRouter();
  registerIpcHandlers(
    router,
    host,
    clients,
    composition.services,
    {
      userDataPath: config.dataDir,
      booksDir: composition.booksDir,
      dataFolder: { current: config.dataDir, defaultDir: config.dataDir, source: 'env' },
      promptSync: composition.promptSync,
    },
    { onActiveBookChanged: composition.onActiveBookChanged },
  );

  const app = createServerApp(config, router, composition.booksDir, { clients, files, host });
  const newToken = await app.auth.init({ resetToken: process.argv.includes('--reset-token') });
  if (newToken) {
    console.log('\n================================================================');
    console.log('  Access token (shown once, only its hash is stored):\n');
    console.log(`  ${newToken}\n`);
    console.log('  Lost it? Restart with --reset-token to make a new one.');
    console.log('================================================================\n');
  }

  files.sweep(DAY_MS);
  const sweeper = setInterval(() => files.sweep(DAY_MS), 60 * 60 * 1000);
  sweeper.unref();

  await new Promise<void>((resolve, reject) => {
    app.server.once('error', reject);
    app.server.listen(config.port, config.bind, resolve);
  });
  console.log(`[server] ${APP_NAME} listening on http://${config.bind}:${config.port}`);
  console.log(`[server] data folder: ${config.dataDir}`);
  console.log(`[server] allowed origins: ${config.allowedOrigins.join(', ')}`);

  let stopping = false;
  const stop = (signal: string): void => {
    if (stopping) return;
    stopping = true;
    console.log(`[server] ${signal} received, shutting down`);
    clearInterval(sweeper);
    app.server.close();
    app.server.closeAllConnections();
    releaseEverything();
    process.exit(0);
  };
  process.on('SIGINT', () => stop('SIGINT'));
  process.on('SIGTERM', () => stop('SIGTERM'));
}

// An uncaught exception can leave a request, a job or a half-written file in an unknown state. Unlike
// the desktop app, the server has a supervisor (a container's restart policy), so stop cleanly and let it restart.
process.on('uncaughtException', (err) => {
  console.error('[server] uncaught exception, shutting down:', err);
  releaseEverything();
  process.exit(1);
});
process.on('unhandledRejection', (err) => console.error('[server] unhandled rejection:', err));

main().catch((err) => {
  console.error(err instanceof ConfigError ? `[server] ${err.message}` : err);
  releaseEverything();
  process.exit(1);
});
