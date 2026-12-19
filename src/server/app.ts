import type http from 'node:http';
import type { ChannelRouter } from '../main/ipc/router';
import { AuthStore, LoginThrottle } from './auth';
import { createGuard } from './channelGuard';
import { ClientRegistry } from './ClientRegistry';
import type { ServerConfig } from './config';
import { FileStore } from './FileStore';
import { createHttpServer } from './http';
import { RpcServer } from './rpc';
import { WebHost } from './WebHost';

/**
 * Wires the server's own parts around a router (#73). It does not touch the
 * data folder, so tests can drive it with a router of fake handlers;
 * `main.ts` supplies the real one from `composeApp`.
 */
export interface ServerApp {
  server: http.Server;
  auth: AuthStore;
  files: FileStore;
  clients: ClientRegistry;
  host: WebHost;
}

export function createServerApp(config: ServerConfig, router: ChannelRouter, booksDir: string, parts?: {
  clients?: ClientRegistry;
  files?: FileStore;
  host?: WebHost;
}): ServerApp {
  const files = parts?.files ?? new FileStore(config.stateDir);
  const clients = parts?.clients ?? new ClientRegistry();
  const host = parts?.host ?? new WebHost(files, clients);
  const auth = new AuthStore(config.stateDir);
  const guard = createGuard({
    uploadsDir: files.uploadsDir,
    importDir: config.importDir,
    allowWebFetch: config.allowWebFetch,
    claudeOnly: config.claudeOnly,
  });
  const rpc = new RpcServer({ router, guard, files, clients, isSessionActive: (key) => auth.isKeyActive(key) });
  const server = createHttpServer({ config, auth, throttle: new LoginThrottle(), files, rpc, clients, booksDir });
  return { server, auth, files, clients, host };
}
