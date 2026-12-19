import http from 'node:http';
import net from 'node:net';
import type { Duplex } from 'node:stream';
import { decide, parseAuthority, type EgressPolicy, type Lookup } from './policy';

/**
 * A forward proxy that does CONNECT and nothing else (#74). Plain HTTP requests
 * are refused, and the bytes inside a tunnel are not read.
 */

const CONNECT_TIMEOUT_MS = 10_000;

export interface ProxyDeps {
  policy: EgressPolicy;
  lookup: Lookup;
  /** Opens the upstream socket. Tests point it at a local server. */
  connect?: (address: string, port: number) => net.Socket;
  log?: (message: string) => void;
}

function refuse(socket: Duplex, status: string): void {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

/** Tries the checked addresses in turn. Never resolves the name again. */
async function dial(
  connect: NonNullable<ProxyDeps['connect']>,
  addresses: string[],
  port: number,
): Promise<net.Socket> {
  let last: unknown = new Error('no address');
  for (const address of addresses) {
    const socket = connect(address, port);
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('connect timed out')), CONNECT_TIMEOUT_MS);
        socket.once('connect', () => {
          clearTimeout(timer);
          resolve();
        });
        socket.once('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });
      return socket;
    } catch (err) {
      socket.destroy();
      last = err;
    }
  }
  throw last;
}

export function createEgressProxy(deps: ProxyDeps): http.Server {
  const connect = deps.connect ?? ((address: string, port: number) => net.connect({ host: address, port }));
  const log = deps.log ?? ((message: string) => console.log(message));

  const server = http.createServer((_req, res) => {
    res.writeHead(405, { Connection: 'close' });
    res.end();
  });

  server.on('connect', (req: http.IncomingMessage, client: Duplex, head: Buffer) => {
    client.on('error', () => client.destroy());
    void (async () => {
      const target = parseAuthority(req.url ?? '');
      if (!target) {
        log('[egress] refused a malformed CONNECT');
        return refuse(client, '400 Bad Request');
      }
      const decision = await decide(deps.policy, target, deps.lookup);
      if (!decision.allow) {
        log(`[egress] refused ${target.host}:${target.port}: ${decision.reason}`);
        return refuse(client, '403 Forbidden');
      }
      let upstream: net.Socket;
      try {
        upstream = await dial(connect, decision.addresses, target.port);
      } catch {
        log(`[egress] could not reach ${target.host}:${target.port}`);
        return refuse(client, '502 Bad Gateway');
      }
      if (client.destroyed) return void upstream.destroy();
      upstream.on('error', () => client.destroy());
      upstream.on('close', () => client.destroy());
      client.on('close', () => upstream.destroy());
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head.length > 0) upstream.write(head);
      upstream.pipe(client);
      client.pipe(upstream);
    })();
  });

  return server;
}
