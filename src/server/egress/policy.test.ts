import { describe, expect, it, vi } from 'vitest';
import { createPolicy, decide, isPublicAddress, parseAuthority, PolicyError } from './policy';

const off = createPolicy({ allowPublic: false });
const on = createPolicy({ allowPublic: true });
const to = (address: string) => async () => [address];

describe('parseAuthority', () => {
  it('splits host and port, lower-cased and without a trailing dot', () => {
    expect(parseAuthority('API.Anthropic.com.:443')).toEqual({ host: 'api.anthropic.com', port: 443 });
  });

  it.each(['api.anthropic.com', 'http://a.com:443', '[::1]:443', 'a.com:0', 'a.com:70000', 'a b:443', 'user@a.com:443', ''])(
    'rejects %j',
    (value) => {
      expect(parseAuthority(value)).toBeNull();
    },
  );
});

describe('isPublicAddress', () => {
  it.each(['8.8.8.8', '160.79.104.10', '172.15.0.1', '172.32.0.1'])('allows %s', (address) => {
    expect(isPublicAddress(off, address)).toBe(true);
  });

  it.each([
    '0.0.0.0', '10.0.0.1', '100.64.0.1', '127.0.0.1', '169.254.169.254', '172.17.0.1', '192.168.1.79',
    '198.18.0.1', '224.0.0.1', '255.255.255.255', '::1', 'fe80::1', '2001:4860:4860::8888', 'not-an-address',
  ])('refuses %s', (address) => {
    expect(isPublicAddress(off, address)).toBe(false);
  });

  it('refuses the extra ranges', () => {
    const policy = createPolicy({ allowPublic: true, extraBlocked: ' 8.8.8.8 , 9.9.9.0/24 ' });
    expect(isPublicAddress(policy, '8.8.8.8')).toBe(false);
    expect(isPublicAddress(policy, '9.9.9.9')).toBe(false);
    expect(isPublicAddress(policy, '1.1.1.1')).toBe(true);
  });

  it.each(['example.com', '1.2.3.4/33', '1.2.3.4/', '1.2.3.4/8/8', '::1'])('will not start with the extra entry %s', (entry) => {
    expect(() => createPolicy({ allowPublic: false, extraBlocked: entry })).toThrow(PolicyError);
  });
});

describe('decide with page fetching off', () => {
  it('allows the API', async () => {
    await expect(decide(off, { host: 'api.anthropic.com', port: 443 }, to('160.79.104.10'))).resolves.toEqual({
      allow: true,
      addresses: ['160.79.104.10'],
    });
  });

  it('refuses any other host without resolving it', async () => {
    const lookup = vi.fn(to('93.184.216.34'));
    for (const host of ['example.com', 'api.anthropic.com.example.com', 'evil-api.anthropic.com', '160.79.104.10']) {
      await expect(decide(off, { host, port: 443 }, lookup)).resolves.toMatchObject({ allow: false });
    }
    expect(lookup).not.toHaveBeenCalled();
  });

  it('refuses other ports', async () => {
    await expect(decide(off, { host: 'api.anthropic.com', port: 80 }, to('160.79.104.10'))).resolves.toMatchObject({ allow: false });
  });

  it('refuses the API name when it resolves into the home network', async () => {
    await expect(decide(off, { host: 'api.anthropic.com', port: 443 }, to('192.168.1.1'))).resolves.toMatchObject({ allow: false });
  });
});

describe('decide with page fetching on', () => {
  it('allows a public host', async () => {
    await expect(decide(on, { host: 'example.com', port: 443 }, to('93.184.216.34'))).resolves.toMatchObject({ allow: true });
  });

  it.each(['127.0.0.1', '192.168.1.10', '10.0.0.5', '172.18.0.1', '169.254.169.254'])(
    'refuses a name that resolves to %s',
    async (address) => {
      await expect(decide(on, { host: 'rebind.example.com', port: 443 }, to(address))).resolves.toMatchObject({ allow: false });
    },
  );

  it('refuses a name with one private address among public ones', async () => {
    const lookup = async () => ['93.184.216.34', '10.0.0.1'];
    await expect(decide(on, { host: 'example.com', port: 443 }, lookup)).resolves.toMatchObject({ allow: false });
  });

  it('checks an address given as the host', async () => {
    const lookup = vi.fn(to('93.184.216.34'));
    await expect(decide(on, { host: '192.168.1.1', port: 443 }, lookup)).resolves.toMatchObject({ allow: false });
    await expect(decide(on, { host: '93.184.216.34', port: 443 }, lookup)).resolves.toMatchObject({ allow: true });
    expect(lookup).not.toHaveBeenCalled();
  });

  it('refuses a name that does not resolve', async () => {
    const fails = async (): Promise<string[]> => {
      throw new Error('ENOTFOUND');
    };
    await expect(decide(on, { host: 'nope.invalid', port: 443 }, fails)).resolves.toMatchObject({ allow: false });
    await expect(decide(on, { host: 'nope.invalid', port: 443 }, async () => [])).resolves.toMatchObject({ allow: false });
  });
});
