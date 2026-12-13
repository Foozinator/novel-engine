'use strict';
/**
 * Runs inside the `spur` container (`node - < docker/smoke-client.js`), signed
 * in like a browser. PHASE=create makes a book and builds it; PHASE=check looks
 * for it again after the containers were recreated.
 */
const fs = require('node:fs');
const http = require('node:http');
const WebSocket = require('ws');

const { ORIGIN: origin, TOKEN: token, PHASE: phase } = process.env;
const host = new URL(origin).host;

function login() {
  return new Promise((resolve, reject) => {
    const body = new URLSearchParams({ token }).toString();
    const req = http.request(
      {
        host: '127.0.0.1',
        port: 8420,
        method: 'POST',
        path: '/login',
        headers: { Host: host, Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': body.length },
      },
      (res) => {
        res.resume();
        if (res.statusCode !== 303) return reject(new Error(`login answered ${res.statusCode}`));
        resolve(res.headers['set-cookie'][0].split(';')[0]);
      },
    );
    req.on('error', reject);
    req.end(body);
  });
}

function expect(condition, message) {
  if (!condition) throw new Error(message);
  console.log(`  ok: ${message}`);
}

async function main() {
  const cookie = await login();
  const ws = new WebSocket('ws://127.0.0.1:8420/rpc', { headers: { Host: host, Origin: origin, Cookie: cookie } });
  const waiting = new Map();
  await new Promise((resolve, reject) => {
    ws.on('error', reject);
    ws.on('message', (data) => {
      const frame = JSON.parse(data.toString());
      if (frame.t === 'ready') resolve();
      if (frame.t === 'result') waiting.get(frame.id)?.(frame);
    });
  });
  let next = 0;
  const call = (ch, ...args) =>
    new Promise((resolve, reject) => {
      const id = `smoke-${++next}`;
      waiting.set(id, (frame) => (frame.ok ? resolve(frame.value) : reject(new Error(`${ch}: ${frame.error}`))));
      ws.send(JSON.stringify({ t: 'invoke', id, ch, args }));
    });

  if (phase === 'create') {
    const providers = await call('providers:list');
    expect(providers.length === 1 && providers[0].id === 'claude-cli', 'the Claude CLI is the only provider');
    const refused = await call('providers:add', { id: 'x', type: 'openai-compatible', baseUrl: 'http://egress:3128' }).then(
      () => false,
      () => true,
    );
    expect(refused, 'another provider cannot be added');

    const { slug } = await call('books:create', 'Smoke Test');
    await call('files:write', slug, 'chapters/01-rain/draft.md', '# Rain\n\nIt rained all week.\n');
    const result = await call('build:run', slug);
    for (const format of ['docx', 'epub']) {
      const built = result.formats.find((f) => f.format === format);
      expect(built && !built.error && fs.statSync(built.path).size > 0, `${format.toUpperCase()} builds${built?.error ? `: ${built.error}` : ''}`);
    }
  } else {
    const books = await call('books:list');
    expect(books.some((b) => b.slug === 'smoke-test'), 'the book is still there');
  }
  ws.close();
}

main().catch((err) => {
  console.error(`  FAIL: ${err.message}`);
  process.exit(1);
});
