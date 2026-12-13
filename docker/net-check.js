'use strict';
/**
 * Runs inside the `spur` container. Each argument is `direct:<host>:<port>` (must
 * fail), `proxy-allowed:<host>:<port>` or `proxy-refused:<host>:<port>`.
 */
const http = require('node:http');
const net = require('node:net');

const proxy = new URL(process.env.HTTPS_PROXY);

const direct = (host, port) =>
  new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const done = (value) => {
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(4000, () => done('no answer'));
    socket.on('connect', () => done('connected'));
    socket.on('error', (err) => done(err.code));
  });

const viaProxy = (host, port) =>
  new Promise((resolve) => {
    const req = http.request({ host: proxy.hostname, port: proxy.port, method: 'CONNECT', path: `${host}:${port}` });
    req.setTimeout(15000, () => req.destroy(new Error('no answer')));
    req.on('connect', (res, socket) => {
      socket.destroy();
      resolve(res.statusCode);
    });
    req.on('error', (err) => resolve(err.message));
    req.end();
  });

async function main() {
  let failed = false;
  // With `node -`, argv also holds the `-`.
  for (const arg of process.argv.slice(1).filter((a) => a.includes(':'))) {
    const [kind, host, port] = arg.split(':');
    const got = kind === 'direct' ? await direct(host, Number(port)) : await viaProxy(host, Number(port));
    const ok = kind === 'direct' ? got !== 'connected' : kind === 'proxy-allowed' ? got === 200 : got === 403;
    console.log(`  ${ok ? 'ok' : 'FAIL'}: ${kind} ${host}:${port} -> ${got}`);
    failed ||= !ok;
  }
  process.exit(failed ? 1 : 0);
}

void main();
