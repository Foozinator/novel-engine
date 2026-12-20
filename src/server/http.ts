import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { Duplex } from 'node:stream';
import { WebSocketServer } from 'ws';
import type { Runtime } from '../renderer/runtime';
import { resolveCoverPath } from '../main/coverAsset';
import {
  clearSessionCookie,
  parseCookies,
  sessionCookie,
  sessionCookieName,
  type AuthStore,
  type LoginThrottle,
} from './auth';
import { clientAddress } from './clientAddress';
import type { ServerConfig } from './config';
import type { ClientRegistry } from './ClientRegistry';
import type { FileStore } from './FileStore';
import { checkOrigin } from './origin';
import type { RpcServer } from './rpc';

/**
 * The HTTP side of the server (#73). Without a session it serves the login page
 * and nothing else. With one it serves the renderer build, the cover route,
 * uploads and downloads, and upgrades `/rpc` to the socket.
 */

export interface HttpDeps {
  config: ServerConfig;
  auth: AuthStore;
  throttle: LoginThrottle;
  files: FileStore;
  rpc: RpcServer;
  /** Open sockets: sign-out closes the session's. */
  clients: ClientRegistry;
  /** Needed for `/asset/cover/:slug`. */
  booksDir: string;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
};

const APP_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
  "connect-src 'self'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'";
const LOGIN_CSP = "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

const BASE_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  // Not `no-referrer`: with it browsers send `Origin: null` on same-origin form
  // POSTs, and the Origin check would refuse the login.
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
} as const;

const escapeHtml = (text: string): string => text.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The sign-in page. It links to the source of this version: visitors use the app over a network (AGPL section 13). */
export function loginPage(sourceUrl: string, message?: string): string {
  const note = message ? `<p class="err">${message.replace(/[<>&"]/g, '')}</p>` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Novel Engine Spur — sign in</title><style>
body{font:16px system-ui,sans-serif;background:#16181d;color:#e8e6e1;display:grid;place-items:center;min-height:100vh;margin:0}
form{background:#1f2229;padding:2rem;border-radius:10px;width:min(22rem,90vw);display:grid;gap:1rem}
h1{font-size:1.1rem;margin:0}input,button{font:inherit;padding:.6rem;border-radius:6px;border:1px solid #3a3f4b;background:#12141a;color:inherit}
button{background:#c8a45c;color:#16181d;border:0;cursor:pointer}.err{color:#f08a7a;margin:0}small{opacity:.7}
a{color:inherit}footer{position:fixed;bottom:1rem;font-size:.8rem;opacity:.7}
</style></head><body><form method="post" action="/login"><h1>Novel Engine Spur</h1>${note}
<label>Access token<br><input name="token" type="password" autocomplete="current-password" autofocus required></label>
<button type="submit">Sign in</button><small>The token was printed when the server first started.</small></form>
<footer><a href="${escapeHtml(sourceUrl)}" target="_blank" rel="noopener noreferrer">Source code of this version (AGPL-3.0)</a></footer></body></html>`;
}

function readBody(req: http.IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', reject);
  });
}

export function browserRuntime(config: ServerConfig): Runtime {
  return {
    kind: 'browser',
    windowControls: false,
    openFolders: false,
    changeDataFolder: false,
    updateCli: false,
    autoDraft: false,
    chapterJob: true,
    webFetchLocked: config.allowWebFetch,
    otherProviders: !config.claudeOnly,
    dataDirEnv: 'NOVEL_ENGINE_DATA_DIR',
    sourceUrl: config.sourceUrl,
  };
}

export function createHttpServer(deps: HttpDeps): http.Server {
  const { config, auth, throttle, files, rpc, clients, booksDir } = deps;
  const wss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 * 1024 });

  const send = (res: http.ServerResponse, status: number, body: string, headers: http.OutgoingHttpHeaders = {}): void => {
    res.writeHead(status, { ...BASE_HEADERS, 'Cache-Control': 'no-store', ...headers });
    res.end(body);
  };
  const sendJson = (res: http.ServerResponse, status: number, value: unknown): void =>
    send(res, status, JSON.stringify(value), { 'Content-Type': 'application/json; charset=utf-8' });

  const cookieOf = (req: http.IncomingMessage): string | undefined => parseCookies(req.headers.cookie)[sessionCookieName(config.secureCookie)];

  const serveFile = (res: http.ServerResponse, file: string, headers: http.OutgoingHttpHeaders): void => {
    const stream = fs.createReadStream(file);
    stream.on('error', () => {
      if (!res.headersSent) send(res, 404, 'Not found');
      else res.destroy();
    });
    stream.on('open', () => {
      res.writeHead(200, { ...BASE_HEADERS, ...headers });
      stream.pipe(res);
    });
  };

  async function handleLogin(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const ip = clientAddress(req, config.trustProxy);
    const wait = throttle.retryAfter(ip);
    if (wait > 0) {
      return send(res, 429, loginPage(config.sourceUrl, `Too many attempts. Try again in ${Math.ceil(wait / 1000)} seconds.`), {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': LOGIN_CSP,
        'Retry-After': String(Math.ceil(wait / 1000)),
      });
    }
    let token = '';
    try {
      token = new URLSearchParams(await readBody(req, 4096)).get('token') ?? '';
    } catch {
      return send(res, 413, 'Too large');
    }
    if (!(await auth.verifyToken(token))) {
      throttle.recordFailure(ip);
      return send(res, 401, loginPage(config.sourceUrl, 'That token is not right.'), {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': LOGIN_CSP,
      });
    }
    throttle.recordSuccess(ip);
    res.writeHead(303, { ...BASE_HEADERS, Location: '/', 'Set-Cookie': sessionCookie(auth.createSession(), config.secureCookie), 'Cache-Control': 'no-store' });
    res.end();
  }

  async function handleUpload(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const rawName = req.headers['x-filename'];
    let name = 'upload';
    try {
      if (typeof rawName === 'string') name = decodeURIComponent(rawName);
    } catch {
      // Keep the default name.
    }
    const declared = Number(req.headers['content-length'] ?? '0');
    if (declared > config.maxUploadBytes) return send(res, 413, 'File too large');

    const target = files.newUpload(name);
    const out = fs.createWriteStream(target.path, { mode: 0o600 });
    let size = 0;
    let aborted = false;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > config.maxUploadBytes && !aborted) {
        aborted = true;
        out.destroy();
        fs.rmSync(path.dirname(target.path), { recursive: true, force: true });
        send(res, 413, 'File too large');
        req.destroy();
      }
    });
    req.pipe(out);
    // A client that disconnects mid-body (a tablet losing Wi-Fi) never ends the request.
    req.on('close', () => {
      if (req.complete || aborted) return;
      aborted = true;
      out.destroy();
      fs.rmSync(path.dirname(target.path), { recursive: true, force: true });
    });
    out.on('finish', () => {
      // The path is what the import channels take; the channel guard accepts only paths in the uploads folder.
      if (!aborted) sendJson(res, 200, { id: target.id, name: target.name, path: target.path });
    });
    out.on('error', () => {
      if (!aborted) send(res, 500, 'Upload failed');
    });
  }

  function handleStatic(url: URL, res: http.ServerResponse): void {
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    let file = path.join(config.webRoot, path.normalize(rel));
    if (!file.startsWith(config.webRoot + path.sep)) return send(res, 404, 'Not found');
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      // A path with no extension is a client-side route.
      if (path.extname(file)) return send(res, 404, 'Not found');
      file = path.join(config.webRoot, 'index.html');
    }
    const ext = path.extname(file);
    const isHtml = ext === '.html';
    serveFile(res, file, {
      'Content-Type': MIME[ext] ?? 'application/octet-stream',
      'Cache-Control': isHtml ? 'no-store' : 'public, max-age=31536000, immutable',
      ...(isHtml ? { 'Content-Security-Policy': APP_CSP } : {}),
    });
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://placeholder');
      const method = req.method ?? 'GET';
      const mutating = method !== 'GET' && method !== 'HEAD';

      const refused = checkOrigin(config.allowedOrigins, req.headers, { requireOrigin: mutating });
      if (refused) return send(res, 403, 'Forbidden');

      // Login is the one thing an anonymous visitor may do.
      if (url.pathname === '/login') {
        if (method === 'POST') return await handleLogin(req, res);
        if (method === 'GET') {
          return send(res, 200, loginPage(config.sourceUrl), { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': LOGIN_CSP });
        }
        return send(res, 405, 'Method not allowed');
      }

      const sessionKey = auth.sessionKey(cookieOf(req));
      if (!sessionKey) {
        const isPage = method === 'GET' && !/^\/(api|asset|download|upload|rpc)(\/|$)/.test(url.pathname);
        if (isPage) {
          res.writeHead(303, { ...BASE_HEADERS, Location: '/login', 'Cache-Control': 'no-store' });
          return void res.end();
        }
        return send(res, 401, 'Sign in required');
      }

      if (url.pathname === '/logout' && method === 'POST') {
        auth.revoke(cookieOf(req));
        // Revoking the cookie is not enough: a socket opened earlier would keep serving every channel.
        clients.closeSession(sessionKey);
        res.writeHead(303, { ...BASE_HEADERS, Location: '/login', 'Set-Cookie': clearSessionCookie(config.secureCookie), 'Cache-Control': 'no-store' });
        return void res.end();
      }

      if (method === 'GET' && url.pathname === '/api/runtime') return sendJson(res, 200, browserRuntime(config));

      if (method === 'GET' && url.pathname === '/api/import-dirs') {
        const dirs = config.importDir
          ? fs.readdirSync(config.importDir, { withFileTypes: true })
              .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
              .map((d) => ({ name: d.name, path: path.join(config.importDir as string, d.name) }))
          : [];
        return sendJson(res, 200, { enabled: config.importDir !== null, dirs });
      }

      const cover = /^\/asset\/cover\/([^/]+)$/.exec(url.pathname);
      if (method === 'GET' && cover) {
        let file: string | null = null;
        try {
          file = resolveCoverPath(booksDir, decodeURIComponent(cover[1]));
        } catch {
          // Malformed escape — 404
        }
        if (!file) return send(res, 404, 'Not found');
        return serveFile(res, file, {
          'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
          'Cache-Control': 'private, max-age=0, must-revalidate',
        });
      }

      if (method === 'POST' && url.pathname === '/upload') return await handleUpload(req, res);

      const download = /^\/download\/([0-9a-f]{32})\/([^/]+)$/.exec(url.pathname);
      if (method === 'GET' && download) {
        const file = files.resolveDownload(download[1], decodeURIComponent(download[2]));
        if (!file) return send(res, 404, 'Not found');
        return serveFile(res, file, {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(file))}`,
          'Cache-Control': 'no-store',
        });
      }

      if (method === 'GET' || method === 'HEAD') return handleStatic(url, res);
      return send(res, 405, 'Method not allowed');
    } catch (err) {
      console.error('[http] request failed:', err);
      if (!res.headersSent) send(res, 500, 'Server error');
      else res.destroy();
    }
  });

  server.on('upgrade', (req: http.IncomingMessage, socket: Duplex, head: Buffer) => {
    const reject = (status: number, text: string): void => {
      socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\n\r\n`);
      socket.destroy();
    };
    const url = new URL(req.url ?? '/', 'http://placeholder');
    if (url.pathname !== '/rpc') return reject(404, 'Not Found');
    if (checkOrigin(config.allowedOrigins, req.headers, { requireOrigin: true })) return reject(403, 'Forbidden');
    const sessionKey = auth.sessionKey(cookieOf(req));
    if (!sessionKey) return reject(401, 'Unauthorized');
    wss.handleUpgrade(req, socket, head, (ws) => rpc.handleConnection(ws, sessionKey));
  });

  server.on('close', () => wss.close());
  return server;
}
