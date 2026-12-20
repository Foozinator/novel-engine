import fs from 'node:fs';
import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import path from 'node:path';
import WebSocket from 'ws';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChannelRouter } from '../main/ipc/router';
import { cleanupTempDirs, makeTempDir } from '../test/tempDir';
import type { ServerFrame } from '../bridge/protocol';
import { createServerApp, type ServerApp } from './app';
import { loadConfig, type ServerConfig } from './config';

/**
 * End to end over real HTTP and WebSocket, with a router of fake handlers: what
 * an anonymous visitor may reach, what login gives, and that the socket runs
 * the router. The real handlers are covered by `handlers.test.ts`.
 */

let app: ServerApp;
let config: ServerConfig;
let base: string;
let token: string;
let originHeader: string;

beforeEach(async () => {
  const root = await makeTempDir();
  const webRoot = path.join(root, 'app', '.vite', 'web');
  fs.mkdirSync(path.join(webRoot, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(webRoot, 'index.html'), '<!doctype html><title>Spur</title><div id="root"></div>');
  fs.writeFileSync(path.join(webRoot, 'assets', 'app.js'), 'console.log(1)');

  const booksDir = path.join(root, 'data', 'books');
  fs.mkdirSync(path.join(booksDir, 'my-book'), { recursive: true });
  fs.writeFileSync(path.join(booksDir, 'my-book', 'about.json'), JSON.stringify({ coverImage: 'cover.png' }));
  fs.writeFileSync(path.join(booksDir, 'my-book', 'cover.png'), 'PNGDATA');

  config = {
    ...loadConfig({ NOVEL_ENGINE_DATA_DIR: path.join(root, 'data'), SPUR_STATE_DIR: path.join(root, 'state'), SPUR_PORT: '0' }, path.join(root, 'app')),
    allowedOrigins: [],
  };

  const router = new ChannelRouter();
  router.handle('books:list', () => ['my-book']);
  router.handle('settings:load', () => ({ allowWebFetch: false }));
  router.handle('dataFolder:change', () => true);

  // Port 0 gives a free port; allow the origins that port makes.
  const probe = await new Promise<number>((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const p = (s.address() as AddressInfo).port;
      s.close(() => resolve(p));
    });
  });
  config.port = probe;
  config.allowedOrigins = [`http://localhost:${probe}`, `http://127.0.0.1:${probe}`];

  app = createServerApp(config, router, booksDir);
  token = (await app.auth.init()) as string;
  await new Promise<void>((resolve) => app.server.listen(probe, '127.0.0.1', resolve));
  base = `http://localhost:${probe}`;
  originHeader = base;
});

afterEach(async () => {
  app.server.closeAllConnections();
  await new Promise((r) => app.server.close(r));
  await cleanupTempDirs();
});

async function login(): Promise<string> {
  const res = await fetch(`${base}/login`, {
    method: 'POST',
    redirect: 'manual',
    headers: { Origin: originHeader, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }),
  });
  expect(res.status).toBe(303);
  const cookie = res.headers.get('set-cookie') as string;
  return cookie.split(';')[0];
}

function openSocket(headers: Record<string, string>): Promise<{ ws?: WebSocket; status?: number }> {
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://localhost:${config.port}/rpc`, { headers });
    ws.on('unexpected-response', (_req, res) => resolve({ status: res.statusCode }));
    ws.on('error', () => {});
    ws.on('open', () => resolve({ ws }));
  });
}

const nextFrame = (ws: WebSocket, match: (f: ServerFrame) => boolean): Promise<ServerFrame> =>
  new Promise((resolve) => {
    const on = (d: WebSocket.RawData) => {
      const f = JSON.parse(d.toString()) as ServerFrame;
      if (match(f)) {
        ws.off('message', on);
        resolve(f);
      }
    };
    ws.on('message', on);
  });

describe('anonymous visitors', () => {
  it('get the login page and nothing else', async () => {
    const page = await fetch(`${base}/`, { redirect: 'manual' });
    expect(page.status).toBe(303);
    expect(page.headers.get('location')).toBe('/login');

    const login = await fetch(`${base}/login`);
    expect(login.status).toBe(200);
    // The sign-in page links to the source of this version (AGPL section 13).
    expect(await login.text()).toContain(`href="${config.sourceUrl}"`);
    for (const p of ['/assets/app.js', '/api/runtime', '/asset/cover/my-book', '/upload', '/download/' + '0'.repeat(32) + '/a.zip']) {
      const res = await fetch(base + p, { redirect: 'manual' });
      expect([303, 401], p).toContain(res.status);
      expect(await res.text(), p).not.toContain('console.log');
    }
    expect((await openSocket({ Origin: originHeader })).status).toBe(401);
  });

  it('are refused for a wrong Host or Origin before anything else', async () => {
    // `fetch` will not send a custom Host header, so use a raw request.
    const hostStatus = await new Promise<number>((resolve, reject) => {
      http
        .get({ host: '127.0.0.1', port: config.port, path: '/login', headers: { Host: 'evil.example' } }, (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        })
        .on('error', reject);
    });
    expect(hostStatus).toBe(403);
    const noOrigin = await fetch(`${base}/login`, { method: 'POST', body: new URLSearchParams({ token }) });
    expect(noOrigin.status).toBe(403);
    const wrongOrigin = await fetch(`${base}/login`, {
      method: 'POST',
      headers: { Origin: 'http://evil.example' },
      body: new URLSearchParams({ token }),
    });
    expect(wrongOrigin.status).toBe(403);
  });

  it('get 401 for a wrong token, and no cookie', async () => {
    const res = await fetch(`${base}/login`, {
      method: 'POST',
      headers: { Origin: originHeader },
      body: new URLSearchParams({ token: 'wrong' }),
    });
    expect(res.status).toBe(401);
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('are slowed after repeated wrong tokens', async () => {
    const attempt = () =>
      fetch(`${base}/login`, { method: 'POST', headers: { Origin: originHeader }, body: new URLSearchParams({ token: 'wrong' }) });
    for (let i = 0; i < 5; i++) await attempt();
    const res = await attempt();
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBeTruthy();
  });
});

describe('behind the proxy', () => {
  it('counts wrong tokens per device, so one device cannot lock the owner out', async () => {
    config.trustProxy = true;
    const attempt = (device: string, value: string) =>
      fetch(`${base}/login`, {
        method: 'POST',
        redirect: 'manual',
        headers: { Origin: originHeader, 'X-Forwarded-For': device },
        body: new URLSearchParams({ token: value }),
      });
    for (let i = 0; i < 6; i++) await attempt('192.168.1.50', 'wrong');
    expect((await attempt('192.168.1.50', 'wrong')).status).toBe(429);
    const owner = await attempt('192.168.1.93', token);
    expect(owner.status).toBe(303);
    expect(owner.headers.get('set-cookie')).toContain('spur-session');
  });

  it('ignores X-Forwarded-For when no proxy is trusted', async () => {
    const attempt = (device: string) =>
      fetch(`${base}/login`, { method: 'POST', headers: { Origin: originHeader, 'X-Forwarded-For': device }, body: new URLSearchParams({ token: 'wrong' }) });
    for (let i = 0; i < 5; i++) await attempt(`192.168.1.${i + 10}`);
    expect((await attempt('192.168.1.99')).status).toBe(429);
  });
});

describe('a signed-in browser', () => {
  it('gets the page with a strict CSP, the runtime and a cover', async () => {
    const cookie = await login();
    const index = await fetch(`${base}/`, { headers: { Cookie: cookie } });
    expect(index.status).toBe(200);
    expect(index.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(index.headers.get('x-frame-options')).toBe('DENY');

    const rt = (await (await fetch(`${base}/api/runtime`, { headers: { Cookie: cookie } })).json()) as Record<string, unknown>;
    expect(rt).toMatchObject({ kind: 'browser', windowControls: false, openFolders: false, autoDraft: false, chapterJob: true, webFetchLocked: false, otherProviders: true, sourceUrl: config.sourceUrl });

    const cover = await fetch(`${base}/asset/cover/my-book`, { headers: { Cookie: cookie } });
    expect(await cover.text()).toBe('PNGDATA');
    expect((await fetch(`${base}/asset/cover/..%2F..`, { headers: { Cookie: cookie } })).status).toBe(404);
    expect((await fetch(`${base}/asset/cover/unknown`, { headers: { Cookie: cookie } })).status).toBe(404);
  });

  it('cannot read outside the web root', async () => {
    const cookie = await login();
    const res = await fetch(`${base}/..%2F..%2Fstate%2Faccess-token.json`, { headers: { Cookie: cookie } });
    expect(await res.text()).not.toContain('salt');
  });

  it('uploads a file and downloads one by ID', async () => {
    const cookie = await login();
    const up = await fetch(`${base}/upload`, {
      method: 'POST',
      headers: { Cookie: cookie, Origin: originHeader, 'X-Filename': encodeURIComponent('../My Book.docx') },
      body: 'hello',
    });
    expect(up.status).toBe(200);
    const meta = (await up.json()) as { id: string; name: string; path: string };
    expect(meta.name).toBe('My Book.docx');
    expect(fs.readFileSync(meta.path, 'utf-8')).toBe('hello');
    expect(meta.path.startsWith(app.files.uploadsDir)).toBe(true);

    const dl = app.files.newDownload('out.zip');
    fs.writeFileSync(dl.path, 'ZIP');
    const got = await fetch(`${base}/download/${dl.id}/out.zip`, { headers: { Cookie: cookie } });
    expect(got.headers.get('content-disposition')).toContain("attachment; filename*=UTF-8''out.zip");
    expect(await got.text()).toBe('ZIP');
    expect((await fetch(`${base}/download/${dl.id}/other.zip`, { headers: { Cookie: cookie } })).status).toBe(404);
  });

  it('refuses an upload over the size limit', async () => {
    const cookie = await login();
    const res = await fetch(`${base}/upload`, {
      method: 'POST',
      headers: { Cookie: cookie, Origin: originHeader, 'X-Filename': 'big.md' },
      body: Buffer.alloc(config.maxUploadBytes + 1, 'a'),
    });
    expect(res.status).toBe(413);
  });

  it('runs router channels over the socket, with the guard in front', async () => {
    const cookie = await login();
    const { ws } = await openSocket({ Origin: originHeader, Cookie: cookie });
    expect(ws).toBeDefined();
    const socket = ws as WebSocket;

    const ok = nextFrame(socket, (f) => f.t === 'result' && f.id === 'a');
    socket.send(JSON.stringify({ t: 'invoke', id: 'a', ch: 'books:list', args: [] }));
    expect(await ok).toMatchObject({ ok: true, value: ['my-book'] });

    const refused = nextFrame(socket, (f) => f.t === 'result' && f.id === 'b');
    socket.send(JSON.stringify({ t: 'invoke', id: 'b', ch: 'dataFolder:change', args: [] }));
    expect(await refused).toMatchObject({ ok: false });
    socket.close();
  });

  it('is refused on the socket from a foreign origin, even with a valid cookie', async () => {
    const cookie = await login();
    expect((await openSocket({ Origin: 'http://evil.example', Cookie: cookie })).status).toBe(403);
    expect((await openSocket({ Cookie: cookie })).status).toBe(403);
  });

  it('is signed out by /logout', async () => {
    const cookie = await login();
    const out = await fetch(`${base}/logout`, { method: 'POST', redirect: 'manual', headers: { Cookie: cookie, Origin: originHeader } });
    expect(out.status).toBe(303);
    expect((await fetch(`${base}/api/runtime`, { headers: { Cookie: cookie } })).status).toBe(401);
  });

  it('closes a socket that was already open when the browser signs out', async () => {
    const cookie = await login();
    const { ws } = await openSocket({ Origin: originHeader, Cookie: cookie });
    const socket = ws as WebSocket;
    const closed = new Promise<number>((resolve) => socket.on('close', (code) => resolve(code)));

    await fetch(`${base}/logout`, { method: 'POST', redirect: 'manual', headers: { Cookie: cookie, Origin: originHeader } });
    expect(await closed).toBe(4401);
  });

  it('removes the partial file when an upload is cut off', async () => {
    const cookie = await login();
    await new Promise<void>((resolve, reject) => {
      const req = http.request({
        host: '127.0.0.1', port: config.port, path: '/upload', method: 'POST',
        headers: { Host: `localhost:${config.port}`, Origin: originHeader, Cookie: cookie, 'X-Filename': 'half.docx', 'Content-Length': '1000000' },
      });
      req.on('error', () => resolve()); // the cut-off is the point
      req.write(Buffer.alloc(1000, 'a'), () => setTimeout(() => { req.destroy(); resolve(); }, 150));
      req.on('socket', () => undefined);
      setTimeout(() => reject(new Error('upload test timed out')), 4000);
    });
    await new Promise((r) => setTimeout(r, 300));
    expect(fs.readdirSync(app.files.uploadsDir)).toEqual([]);
  });
});
