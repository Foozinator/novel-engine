import net, { type AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPolicy } from './policy';
import { createEgressProxy } from './proxy';

/** Real sockets on loopback. The upstream is an echo server standing in for the public host. */

let echo: net.Server;
let proxy: ReturnType<typeof createEgressProxy>;
const log = vi.fn();
const connect = vi.fn();
const sockets: net.Socket[] = [];

const port = (server: net.Server): number => (server.address() as AddressInfo).port;
const listen = (server: net.Server): Promise<void> => new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

beforeEach(async () => {
  log.mockReset();
  connect.mockReset();
  echo = net.createServer((socket) => socket.pipe(socket));
  await listen(echo);
  connect.mockImplementation(() => net.connect({ host: '127.0.0.1', port: port(echo) }));
  proxy = createEgressProxy({
    policy: createPolicy({ allowPublic: false }),
    lookup: async () => ['160.79.104.10'],
    connect,
    log,
  });
  await listen(proxy);
});

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.destroy();
  proxy.closeAllConnections();
  await new Promise((r) => proxy.close(r));
  await new Promise((r) => echo.close(r));
});

/** Sends `request` and resolves with everything received once `until` shows up or the socket closes. */
function exchange(request: string, until: string, then?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: '127.0.0.1', port: port(proxy) }, () => socket.write(request));
    sockets.push(socket);
    let received = '';
    let sent = false;
    socket.on('data', (chunk) => {
      received += chunk.toString();
      if (then && !sent && received.includes('200 Connection Established')) {
        sent = true;
        socket.write(then);
      }
      if (received.includes(until)) resolve(received);
    });
    socket.on('close', () => resolve(received));
    socket.on('error', reject);
  });
}

const connectTo = (authority: string): string => `CONNECT ${authority} HTTP/1.1\r\nHost: ${authority}\r\n\r\n`;

describe('egress proxy', () => {
  it('tunnels to an allowed host at the address it checked', async () => {
    const reply = await exchange(connectTo('api.anthropic.com:443'), 'ping', 'ping');
    expect(reply).toContain('200 Connection Established');
    expect(reply).toContain('ping');
    expect(connect).toHaveBeenCalledWith('160.79.104.10', 443);
  });

  it('refuses any other host and never dials it', async () => {
    const reply = await exchange(connectTo('example.com:443'), '\r\n\r\n');
    expect(reply).toContain('403 Forbidden');
    expect(connect).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(expect.stringContaining('example.com:443'));
  });

  it('refuses a malformed target', async () => {
    await expect(exchange(connectTo('[::1]:443'), '\r\n\r\n')).resolves.toContain('400 Bad Request');
    expect(connect).not.toHaveBeenCalled();
  });

  it('refuses plain HTTP', async () => {
    const reply = await exchange('GET http://api.anthropic.com/ HTTP/1.1\r\nHost: api.anthropic.com\r\n\r\n', '\r\n\r\n');
    expect(reply).toContain('405');
    expect(connect).not.toHaveBeenCalled();
  });

  it('answers 502 when the upstream cannot be reached', async () => {
    const closed = net.createServer();
    await listen(closed);
    const dead = port(closed);
    await new Promise((r) => closed.close(r));
    connect.mockImplementation(() => net.connect({ host: '127.0.0.1', port: dead }));
    await expect(exchange(connectTo('api.anthropic.com:443'), '\r\n\r\n')).resolves.toContain('502 Bad Gateway');
  });
});
