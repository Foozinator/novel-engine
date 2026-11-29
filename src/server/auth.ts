import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Access token and sessions (#73).
 *
 * The token is generated on first start and printed once. Only a scrypt hash
 * is stored, in the server's state folder, which is kept outside the data
 * folder so agents cannot read or overwrite it. A login trades the token for a
 * random session ID. Only the SHA-256 of the ID is stored, so a copy of the
 * state folder cannot be replayed as a cookie.
 */

export const TOKEN_FILE = 'access-token.json';
export const SESSIONS_FILE = 'sessions.json';
/** The `__Host-` prefix needs `Secure` and an `https:` page. Plain HTTP on loopback uses the bare name. */
export const SESSION_COOKIE = '__Host-spur-session';
export const SESSION_COOKIE_PLAIN = 'spur-session';

export const sessionCookieName = (secure: boolean): string => (secure ? SESSION_COOKIE : SESSION_COOKIE_PLAIN);
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

type TokenRecord = { salt: string; hash: string };
type SessionRecord = { id: string; expires: number };

function scryptAsync(secret: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(secret, salt, 32, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

function writeAtomic(file: string, data: string): void {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

export class AuthStore {
  private token: TokenRecord | null = null;
  private sessions = new Map<string, number>();

  constructor(
    private readonly stateDir: string,
    private readonly now: () => number = Date.now,
  ) {}

  /**
   * Load or create the token. Returns the new token when one was generated
   * (first start, or `resetToken`), otherwise `null`. A reset also ends every session.
   */
  async init(options: { resetToken?: boolean } = {}): Promise<string | null> {
    fs.mkdirSync(this.stateDir, { recursive: true, mode: 0o700 });
    const tokenFile = path.join(this.stateDir, TOKEN_FILE);
    let created: string | null = null;

    if (!options.resetToken && fs.existsSync(tokenFile)) {
      this.token = JSON.parse(fs.readFileSync(tokenFile, 'utf-8')) as TokenRecord;
    } else {
      created = randomBytes(32).toString('base64url');
      const salt = randomBytes(16);
      this.token = { salt: salt.toString('hex'), hash: (await scryptAsync(created, salt)).toString('hex') };
      writeAtomic(tokenFile, JSON.stringify(this.token));
      this.sessions.clear();
      this.saveSessions();
    }

    if (created === null) this.loadSessions();
    return created;
  }

  async verifyToken(candidate: string): Promise<boolean> {
    if (!this.token || typeof candidate !== 'string' || candidate.length === 0 || candidate.length > 256) return false;
    const key = await scryptAsync(candidate, Buffer.from(this.token.salt, 'hex'));
    return timingSafeEqual(key, Buffer.from(this.token.hash, 'hex'));
  }

  /** Start a session. Returns the raw ID for the cookie. */
  createSession(): string {
    const raw = randomBytes(32).toString('base64url');
    this.prune();
    this.sessions.set(sha256(raw), this.now() + SESSION_TTL_MS);
    this.saveSessions();
    return raw;
  }

  /** The session's stable key (the hash), or `null` when the cookie is unknown or expired. */
  sessionKey(raw: string | undefined): string | null {
    if (!raw) return null;
    const key = sha256(raw);
    const expires = this.sessions.get(key);
    if (expires === undefined) return null;
    if (expires <= this.now()) {
      this.sessions.delete(key);
      this.saveSessions();
      return null;
    }
    return key;
  }

  /** True while the session behind a key (from `sessionKey`) exists and has not expired. */
  isKeyActive(key: string): boolean {
    const expires = this.sessions.get(key);
    return expires !== undefined && expires > this.now();
  }

  revoke(raw: string | undefined): void {
    if (raw && this.sessions.delete(sha256(raw))) this.saveSessions();
  }

  private prune(): void {
    const now = this.now();
    for (const [key, expires] of this.sessions) if (expires <= now) this.sessions.delete(key);
  }

  private loadSessions(): void {
    try {
      const list = JSON.parse(fs.readFileSync(path.join(this.stateDir, SESSIONS_FILE), 'utf-8')) as SessionRecord[];
      for (const s of list) if (typeof s.id === 'string' && typeof s.expires === 'number') this.sessions.set(s.id, s.expires);
      this.prune();
    } catch {
      // No sessions yet, or an unreadable file: everyone logs in again.
    }
  }

  private saveSessions(): void {
    const list: SessionRecord[] = [...this.sessions].map(([id, expires]) => ({ id, expires }));
    writeAtomic(path.join(this.stateDir, SESSIONS_FILE), JSON.stringify(list));
  }
}

/** Slows guessing: after 5 failures from one address, further tries wait with exponential delay (max 15 min). */
export class LoginThrottle {
  private failures = new Map<string, { count: number; until: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Milliseconds the caller must still wait, or 0. */
  retryAfter(ip: string): number {
    const f = this.failures.get(ip);
    return f ? Math.max(0, f.until - this.now()) : 0;
  }

  recordFailure(ip: string): void {
    const count = (this.failures.get(ip)?.count ?? 0) + 1;
    const delay = count < 5 ? 0 : Math.min(2 ** (count - 5) * 1000, 15 * 60 * 1000);
    this.failures.set(ip, { count, until: this.now() + delay });
    if (this.failures.size > 1000) this.failures.delete(this.failures.keys().next().value as string);
  }

  recordSuccess(ip: string): void {
    this.failures.delete(ip);
  }
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

export function sessionCookie(raw: string, secure: boolean): string {
  return `${sessionCookieName(secure)}=${raw}; HttpOnly; ${secure ? 'Secure; ' : ''}SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_MS / 1000}`;
}

export function clearSessionCookie(secure: boolean): string {
  return `${sessionCookieName(secure)}=; HttpOnly; ${secure ? 'Secure; ' : ''}SameSite=Strict; Path=/; Max-Age=0`;
}
