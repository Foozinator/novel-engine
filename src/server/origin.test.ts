import { describe, expect, it } from 'vitest';
import { checkOrigin } from './origin';

const allowed = ['https://spur.example.net', 'http://localhost:8420'];

describe('checkOrigin', () => {
  it('accepts an allowed host with a matching origin', () => {
    expect(checkOrigin(allowed, { host: 'spur.example.net', origin: 'https://spur.example.net' }, { requireOrigin: true })).toBeNull();
    expect(checkOrigin(allowed, { host: 'localhost:8420', origin: 'http://localhost:8420' }, { requireOrigin: true })).toBeNull();
  });

  it('refuses an unknown or missing Host', () => {
    expect(checkOrigin(allowed, { host: 'evil.example' }, { requireOrigin: false })).toMatch(/Host not allowed/);
    expect(checkOrigin(allowed, {}, { requireOrigin: false })).toMatch(/Host not allowed/);
  });

  it('needs scheme, host and port to match: a service on another port of the same host is refused', () => {
    const h = { host: 'localhost:8420' };
    expect(checkOrigin(allowed, { ...h, origin: 'http://localhost:9999' }, { requireOrigin: true })).toMatch(/Origin not allowed/);
    expect(checkOrigin(allowed, { ...h, origin: 'https://localhost:8420' }, { requireOrigin: true })).toMatch(/Origin not allowed/);
    expect(checkOrigin(allowed, { ...h, origin: 'null' }, { requireOrigin: true })).toMatch(/Origin not allowed/);
  });

  it('lets a plain GET omit Origin but not a POST or an upgrade', () => {
    const h = { host: 'localhost:8420' };
    expect(checkOrigin(allowed, h, { requireOrigin: false })).toBeNull();
    expect(checkOrigin(allowed, h, { requireOrigin: true })).toMatch(/Origin header required/);
  });
});
