import type { IncomingHttpHeaders } from 'node:http';

/**
 * Host and Origin checks (#73). The allowed list holds exact origins, so the
 * scheme, host and port must all match: SameSite cookies do not separate two
 * services on different ports of one host.
 *
 * Returns `null` when the request is allowed, otherwise the reason.
 */
export function checkOrigin(
  allowedOrigins: readonly string[],
  headers: IncomingHttpHeaders,
  options: { requireOrigin: boolean },
): string | null {
  const allowedHosts = new Set(allowedOrigins.map((o) => new URL(o).host));

  const host = headers.host;
  if (!host || !allowedHosts.has(host.toLowerCase())) return `Host not allowed: ${host ?? '(none)'}`;

  const origin = headers.origin;
  if (origin === undefined) return options.requireOrigin ? 'Origin header required' : null;
  if (!allowedOrigins.includes(origin)) return `Origin not allowed: ${origin}`;
  return null;
}
