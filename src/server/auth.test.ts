import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanupTempDirs, makeTempDir } from '../test/tempDir';
import {
  AuthStore,
  LoginThrottle,
  SESSIONS_FILE,
  SESSION_TTL_MS,
  TOKEN_FILE,
  clearSessionCookie,
  parseCookies,
  sessionCookie,
} from './auth';

afterEach(cleanupTempDirs);

describe('AuthStore', () => {
  it('prints a token once and stores only its hash', async () => {
    const dir = await makeTempDir();
    const auth = new AuthStore(dir);
    const token = await auth.init();
    expect(token).toMatch(/^[\w-]{40,}$/);

    const stored = fs.readFileSync(path.join(dir, TOKEN_FILE), 'utf-8');
    expect(stored).not.toContain(token as string);
    // Windows has no POSIX modes (files report 0o666), so the permission check is Unix-only.
    if (process.platform !== 'win32') {
      expect(fs.statSync(path.join(dir, TOKEN_FILE)).mode & 0o777).toBe(0o600);
    }

    expect(await auth.verifyToken(token as string)).toBe(true);
    expect(await auth.verifyToken('wrong')).toBe(false);
    expect(await auth.verifyToken('')).toBe(false);
    expect(await auth.verifyToken('x'.repeat(500))).toBe(false);

    // A second start keeps the token and does not print another.
    const again = new AuthStore(dir);
    expect(await again.init()).toBeNull();
    expect(await again.verifyToken(token as string)).toBe(true);
  });

  it('resetting the token replaces it and ends every session', async () => {
    const dir = await makeTempDir();
    const auth = new AuthStore(dir);
    const first = (await auth.init()) as string;
    const cookie = auth.createSession();

    const reset = new AuthStore(dir);
    const second = (await reset.init({ resetToken: true })) as string;
    expect(second).not.toBe(first);
    expect(await reset.verifyToken(first)).toBe(false);
    expect(await reset.verifyToken(second)).toBe(true);
    expect(reset.sessionKey(cookie)).toBeNull();
  });

  it('keeps sessions across a restart, and stores only their hashes', async () => {
    const dir = await makeTempDir();
    const auth = new AuthStore(dir);
    await auth.init();
    const raw = auth.createSession();
    expect(fs.readFileSync(path.join(dir, SESSIONS_FILE), 'utf-8')).not.toContain(raw);

    const restarted = new AuthStore(dir);
    await restarted.init();
    expect(restarted.sessionKey(raw)).toBe(auth.sessionKey(raw));
    expect(restarted.sessionKey(raw)).not.toBeNull();
    expect(restarted.sessionKey('forged')).toBeNull();
    expect(restarted.sessionKey(undefined)).toBeNull();
  });

  it('says whether a session key is still active, for sockets that outlive a login', async () => {
    const dir = await makeTempDir();
    let now = 1_000_000;
    const auth = new AuthStore(dir, () => now);
    await auth.init();
    const raw = auth.createSession();
    const key = auth.sessionKey(raw) as string;
    expect(auth.isKeyActive(key)).toBe(true);
    expect(auth.isKeyActive('unknown')).toBe(false);

    auth.revoke(raw);
    expect(auth.isKeyActive(key)).toBe(false);

    const second = auth.createSession();
    const secondKey = auth.sessionKey(second) as string;
    now += SESSION_TTL_MS + 1;
    expect(auth.isKeyActive(secondKey)).toBe(false);
  });

  it('expires sessions after 30 days and can revoke one', async () => {
    const dir = await makeTempDir();
    let now = 1_000_000;
    const auth = new AuthStore(dir, () => now);
    await auth.init();
    const a = auth.createSession();
    const b = auth.createSession();

    auth.revoke(a);
    expect(auth.sessionKey(a)).toBeNull();
    expect(auth.sessionKey(b)).not.toBeNull();

    now += SESSION_TTL_MS + 1;
    expect(auth.sessionKey(b)).toBeNull();
  });
});

describe('LoginThrottle', () => {
  it('allows four failures, then makes the caller wait longer each time, per address', () => {
    let now = 0;
    const t = new LoginThrottle(() => now);
    for (let i = 0; i < 4; i++) t.recordFailure('1.1.1.1');
    expect(t.retryAfter('1.1.1.1')).toBe(0);

    t.recordFailure('1.1.1.1'); // fifth
    expect(t.retryAfter('1.1.1.1')).toBe(1000);
    now += 1000;
    expect(t.retryAfter('1.1.1.1')).toBe(0);
    t.recordFailure('1.1.1.1'); // sixth
    expect(t.retryAfter('1.1.1.1')).toBe(2000);

    expect(t.retryAfter('2.2.2.2')).toBe(0);
    t.recordSuccess('1.1.1.1');
    expect(t.retryAfter('1.1.1.1')).toBe(0);
  });
});

describe('cookies', () => {
  it('uses the __Host- prefix with Secure, and the bare name only for plain loopback HTTP', () => {
    expect(sessionCookie('abc', true)).toMatch(/^__Host-spur-session=abc; HttpOnly; Secure; SameSite=Strict; Path=\/;/);
    expect(sessionCookie('abc', false)).toMatch(/^spur-session=abc; HttpOnly; SameSite=Strict; Path=\/;/);
    expect(sessionCookie('abc', false)).not.toContain('Secure');
    expect(clearSessionCookie(true)).toContain('Max-Age=0');
  });

  it('parses a cookie header', () => {
    expect(parseCookies('a=1; spur-session=xyz; b=2=3')).toEqual({ a: '1', 'spur-session': 'xyz', b: '2=3' });
    expect(parseCookies(undefined)).toEqual({});
  });
});
