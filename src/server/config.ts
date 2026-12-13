import path from 'node:path';

/**
 * Server configuration (#73). Everything comes from the environment, so a
 * compose file can set it. Nothing here reads a secret.
 */
export interface ServerConfig {
  /** Books, database, settings. `NOVEL_ENGINE_DATA_DIR`. */
  dataDir: string;
  /**
   * Access-token hash, sessions, uploads and downloads. `SPUR_STATE_DIR`.
   * Never inside the data folder: agents can write there.
   */
  stateDir: string;
  bind: string;
  port: number;
  /** Exact origins (scheme, host, port) the page may be served from. */
  allowedOrigins: string[];
  /** Fixes the `allowWebFetch` setting. `SPUR_ALLOW_WEB_FETCH`, default off. */
  allowWebFetch: boolean;
  /**
   * Claude CLI is the only provider. `SPUR_CLAUDE_ONLY`, set by the container
   * image (#74): its network reaches nothing else.
   */
  claudeOnly: boolean;
  /** Folder a data-folder import may read from. `SPUR_IMPORT_DIR`. */
  importDir: string | null;
  maxUploadBytes: number;
  /**
   * `__Host-` + `Secure` session cookie. False only for plain HTTP on loopback
   * (local testing): browsers refuse a `__Host-` cookie over `http:` even on localhost.
   */
  secureCookie: boolean;
  appRoot: string;
  resourcesPath: string;
  agentsSourceDir: string;
  guideSourcePath: string;
  /** The built web renderer. */
  webRoot: string;
}

export class ConfigError extends Error {}

const TRUE = new Set(['1', 'true', 'yes', 'on']);

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function isInside(parent: string, child: string): boolean {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function loadConfig(
  env: Readonly<Record<string, string | undefined>>,
  cwd: string = process.cwd(),
): ServerConfig {
  const dataDir = env.NOVEL_ENGINE_DATA_DIR?.trim();
  if (!dataDir) throw new ConfigError('NOVEL_ENGINE_DATA_DIR is required (the folder for books, database and settings).');
  if (!path.isAbsolute(dataDir)) throw new ConfigError('NOVEL_ENGINE_DATA_DIR must be an absolute path.');

  const stateDir = env.SPUR_STATE_DIR?.trim();
  if (!stateDir) throw new ConfigError('SPUR_STATE_DIR is required (the folder for the login token hash and sessions).');
  if (!path.isAbsolute(stateDir)) throw new ConfigError('SPUR_STATE_DIR must be an absolute path.');
  const data = path.resolve(dataDir);
  const state = path.resolve(stateDir);
  if (isInside(data, state) || isInside(state, data)) {
    throw new ConfigError('SPUR_STATE_DIR and NOVEL_ENGINE_DATA_DIR must not contain each other: agents can write to the data folder.');
  }

  const port = Number(env.SPUR_PORT ?? '8420');
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new ConfigError('SPUR_PORT must be a port number.');
  const bind = env.SPUR_BIND?.trim() || '127.0.0.1';

  const origins = (env.SPUR_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)
    .map((o) => {
      let u: URL;
      try {
        u = new URL(o);
      } catch {
        throw new ConfigError(`SPUR_ALLOWED_ORIGINS has an invalid origin: ${o}`);
      }
      if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new ConfigError(`SPUR_ALLOWED_ORIGINS needs http(s) origins: ${o}`);
      return u.origin;
    });
  const allowedOrigins = origins.length > 0 ? origins : [`http://localhost:${port}`, `http://127.0.0.1:${port}`];

  // Plain HTTP is for local testing only. Anything else must be served over HTTPS
  // (TLS in front of the server, #94) so the session cookie can be `Secure`.
  const bindIsLoopback = LOOPBACK_HOSTS.has(bind);
  let secureCookie = false;
  for (const o of allowedOrigins) {
    const u = new URL(o);
    if (u.protocol === 'https:') {
      secureCookie = true;
    } else if (!LOOPBACK_HOSTS.has(u.hostname) || !bindIsLoopback) {
      throw new ConfigError(
        `SPUR_ALLOWED_ORIGINS has a plain-HTTP origin (${o}). Plain HTTP is allowed only for localhost with SPUR_BIND on loopback; serve everything else over HTTPS.`,
      );
    }
  }
  if (secureCookie && allowedOrigins.some((o) => o.startsWith('http:'))) {
    throw new ConfigError('SPUR_ALLOWED_ORIGINS mixes http and https origins. Use https only.');
  }

  const importDirRaw = env.SPUR_IMPORT_DIR?.trim();
  if (importDirRaw && !path.isAbsolute(importDirRaw)) throw new ConfigError('SPUR_IMPORT_DIR must be an absolute path.');

  const maxMb = Number(env.SPUR_MAX_UPLOAD_MB ?? '100');
  if (!Number.isFinite(maxMb) || maxMb <= 0) throw new ConfigError('SPUR_MAX_UPLOAD_MB must be a positive number.');

  const appRoot = path.resolve(env.SPUR_APP_ROOT?.trim() || cwd);
  return {
    dataDir: data,
    stateDir: state,
    bind,
    port,
    allowedOrigins,
    allowWebFetch: TRUE.has((env.SPUR_ALLOW_WEB_FETCH ?? '').trim().toLowerCase()),
    claudeOnly: TRUE.has((env.SPUR_CLAUDE_ONLY ?? '').trim().toLowerCase()),
    importDir: importDirRaw ? path.resolve(importDirRaw) : null,
    maxUploadBytes: Math.floor(maxMb * 1024 * 1024),
    secureCookie,
    appRoot,
    resourcesPath: path.join(appRoot, 'resources'),
    agentsSourceDir: path.join(appRoot, 'agents'),
    guideSourcePath: path.join(appRoot, 'docs', 'USER_GUIDE.md'),
    webRoot: path.join(appRoot, '.vite', 'web'),
  };
}
