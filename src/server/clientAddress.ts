import type { IncomingMessage } from 'node:http';
import { isIP } from 'node:net';

/**
 * The address a request came from, for the login throttle (#94).
 *
 * Behind the container's HTTPS proxy every request arrives from the proxy's own
 * address, so counting failures by it would put everyone, the owner included,
 * into one wait after five wrong tokens from any device. With `trustProxy`
 * (`SPUR_TRUST_PROXY`) the address Caddy recorded is used instead: the last entry
 * of `X-Forwarded-For`, which is the one the nearest proxy added. Caddy replaces
 * a value a client sends. Turn it on only when the proxy is the one way in.
 */
export function clientAddress(req: Pick<IncomingMessage, 'headers' | 'socket'>, trustProxy: boolean): string {
  const direct = req.socket.remoteAddress ?? 'unknown';
  if (!trustProxy) return direct;
  const header = req.headers['x-forwarded-for'];
  const list = (Array.isArray(header) ? header.join(',') : (header ?? '')).split(',');
  const last = list[list.length - 1]?.trim();
  return last && isIP(last) ? last : direct;
}
