import { describe, expect, it } from 'vitest';
import { clientAddress } from './clientAddress';

const req = (remote: string | undefined, forwarded?: string | string[]) =>
  ({ socket: { remoteAddress: remote }, headers: forwarded === undefined ? {} : { 'x-forwarded-for': forwarded } }) as Parameters<typeof clientAddress>[0];

describe('clientAddress', () => {
  it('uses the connection address when no proxy is trusted, whatever the header says', () => {
    expect(clientAddress(req('172.24.0.2', '203.0.113.9'), false)).toBe('172.24.0.2');
  });

  it('uses the address the proxy recorded when one is trusted', () => {
    expect(clientAddress(req('172.24.0.2', '192.168.1.93'), true)).toBe('192.168.1.93');
  });

  it('takes the last entry, which the nearest proxy added, not one the client made up', () => {
    expect(clientAddress(req('172.24.0.2', '10.9.9.9, 192.168.1.93'), true)).toBe('192.168.1.93');
    expect(clientAddress(req('172.24.0.2', ['10.9.9.9', '192.168.1.93']), true)).toBe('192.168.1.93');
  });

  it('falls back to the connection address for a missing or malformed header', () => {
    expect(clientAddress(req('172.24.0.2'), true)).toBe('172.24.0.2');
    expect(clientAddress(req('172.24.0.2', 'not-an-address'), true)).toBe('172.24.0.2');
    expect(clientAddress(req('172.24.0.2', ''), true)).toBe('172.24.0.2');
  });

  it('accepts IPv6', () => {
    expect(clientAddress(req('172.24.0.2', '2001:db8::1'), true)).toBe('2001:db8::1');
  });

  it('has an answer when the socket has no address', () => {
    expect(clientAddress(req(undefined), false)).toBe('unknown');
  });
});
