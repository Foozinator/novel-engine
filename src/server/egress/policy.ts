import { BlockList, isIPv4 } from 'node:net';

/**
 * What the container's outbound proxy lets through (#74). The app container has
 * no other route out, so this is the whole of what it can reach.
 *
 * - HTTPS (CONNECT to port 443) only.
 * - By default only the hosts in `DEFAULT_ALLOWED_HOSTS`. With page fetching on,
 *   any public host.
 * - Either way the name is resolved here, every address it resolves to must be
 *   public, and the proxy connects to an address it checked. A name that points
 *   into the home network is refused.
 * - IPv4 only. The proxy can't know which IPv6 addresses belong to the host or
 *   the LAN, so it never connects over IPv6.
 */

export const DEFAULT_ALLOWED_HOSTS: readonly string[] = ['api.anthropic.com'];

/** IPv4 ranges that are never dialled: this host, private networks and other special use (RFC 6890). */
const SPECIAL_RANGES: ReadonlyArray<readonly [string, number]> = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10], // carrier NAT, and the range Tailscale uses
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];

export interface EgressPolicy {
  /** Exact host names reachable while page fetching is off. */
  allowedHosts: readonly string[];
  /** Page fetching is on: any public host. */
  allowPublic: boolean;
  blocked: BlockList;
}

export class PolicyError extends Error {}

/**
 * `extraBlocked` is a comma-separated list of IPv4 addresses or CIDR ranges to
 * refuse on top of the special ones, such as the home's public address.
 */
export function createPolicy(options: { allowPublic: boolean; extraBlocked?: string }): EgressPolicy {
  const blocked = new BlockList();
  for (const [address, prefix] of SPECIAL_RANGES) blocked.addSubnet(address, prefix, 'ipv4');
  for (const entry of (options.extraBlocked ?? '').split(',').map((e) => e.trim()).filter(Boolean)) {
    const [address, prefix, ...rest] = entry.split('/');
    const bits = prefix === undefined ? 32 : Number(prefix);
    if (rest.length > 0 || !isIPv4(address) || prefix === '' || !Number.isInteger(bits) || bits < 0 || bits > 32) {
      throw new PolicyError(`SPUR_EGRESS_BLOCK has an entry that is not an IPv4 address or range: ${entry}`);
    }
    blocked.addSubnet(address, bits, 'ipv4');
  }
  return { allowedHosts: DEFAULT_ALLOWED_HOSTS, allowPublic: options.allowPublic, blocked };
}

/** True for an IPv4 address that may be dialled. Anything else, IPv6 included, is not. */
export function isPublicAddress(policy: EgressPolicy, address: string): boolean {
  return isIPv4(address) && !policy.blocked.check(address, 'ipv4');
}

/** Splits a CONNECT target (`host:port`). Null for anything else, bracketed IPv6 included. */
export function parseAuthority(authority: string): { host: string; port: number } | null {
  const match = /^([A-Za-z0-9._-]{1,253}):([0-9]{1,5})$/.exec(authority);
  if (!match) return null;
  const port = Number(match[2]);
  const host = match[1].toLowerCase().replace(/\.$/, '');
  return host && port > 0 && port <= 65535 ? { host, port } : null;
}

export type Lookup = (host: string) => Promise<string[]>;

export type Decision = { allow: true; addresses: string[] } | { allow: false; reason: string };

export async function decide(
  policy: EgressPolicy,
  target: { host: string; port: number },
  lookup: Lookup,
): Promise<Decision> {
  if (target.port !== 443) return { allow: false, reason: 'only port 443 is allowed' };
  if (!policy.allowPublic && !policy.allowedHosts.includes(target.host)) {
    return { allow: false, reason: 'host is not on the allow list' };
  }
  let addresses: string[];
  try {
    addresses = isIPv4(target.host) ? [target.host] : await lookup(target.host);
  } catch {
    return { allow: false, reason: 'host did not resolve' };
  }
  if (addresses.length === 0) return { allow: false, reason: 'host did not resolve' };
  if (!addresses.every((a) => isPublicAddress(policy, a))) {
    return { allow: false, reason: 'host resolves to an address that is not public' };
  }
  return { allow: true, addresses };
}
