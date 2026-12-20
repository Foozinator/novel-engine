import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './config';

const base = { NOVEL_ENGINE_DATA_DIR: '/srv/data', SPUR_STATE_DIR: '/srv/state' };

describe('loadConfig', () => {
  it('needs absolute data and state folders', () => {
    expect(() => loadConfig({}, '/app')).toThrow(/NOVEL_ENGINE_DATA_DIR is required/);
    expect(() => loadConfig({ NOVEL_ENGINE_DATA_DIR: '/srv/data' }, '/app')).toThrow(/SPUR_STATE_DIR is required/);
    expect(() => loadConfig({ NOVEL_ENGINE_DATA_DIR: 'data', SPUR_STATE_DIR: '/s' }, '/app')).toThrow(/absolute/);
  });

  it('refuses a state folder inside the data folder, or the reverse: agents can write to the data folder', () => {
    expect(() => loadConfig({ ...base, SPUR_STATE_DIR: '/srv/data/state' }, '/app')).toThrow(/must not contain each other/);
    expect(() => loadConfig({ ...base, NOVEL_ENGINE_DATA_DIR: '/srv/state/data' }, '/app')).toThrow(/must not contain each other/);
  });

  it('defaults to loopback, plain HTTP on localhost, a plain cookie and page fetching off', () => {
    const c = loadConfig(base, '/app');
    expect(c).toMatchObject({
      bind: '127.0.0.1',
      port: 8420,
      allowWebFetch: false,
      secureCookie: false,
      trustProxy: false,
      importDir: null,
      allowedOrigins: ['http://localhost:8420', 'http://127.0.0.1:8420'],
      webRoot: path.join(path.resolve('/app'), '.vite', 'web'),
    });
  });

  it('trusts X-Forwarded-For only when asked to', () => {
    expect(loadConfig({ ...base, SPUR_TRUST_PROXY: 'true' }, '/app').trustProxy).toBe(true);
    expect(loadConfig({ ...base, SPUR_TRUST_PROXY: 'nope' }, '/app').trustProxy).toBe(false);
  });

  it('uses a Secure __Host- cookie when every origin is https', () => {
    const c = loadConfig({ ...base, SPUR_BIND: '0.0.0.0', SPUR_ALLOWED_ORIGINS: 'https://spur.example.net, https://other.example.net:8443' }, '/app');
    expect(c.secureCookie).toBe(true);
    expect(c.allowedOrigins).toEqual(['https://spur.example.net', 'https://other.example.net:8443']);
  });

  it('refuses plain HTTP for anything but loopback, so a LAN login can never lose its Secure cookie quietly', () => {
    expect(() => loadConfig({ ...base, SPUR_ALLOWED_ORIGINS: 'http://192.168.1.79:8420' }, '/app')).toThrow(ConfigError);
    expect(() => loadConfig({ ...base, SPUR_BIND: '0.0.0.0' }, '/app')).toThrow(/plain-HTTP/);
    expect(() => loadConfig({ ...base, SPUR_ALLOWED_ORIGINS: 'https://a.example, http://localhost:8420' }, '/app')).toThrow(/mixes|plain-HTTP/);
  });

  it('validates the port, origins and upload limit', () => {
    expect(() => loadConfig({ ...base, SPUR_PORT: 'abc' }, '/app')).toThrow(/SPUR_PORT/);
    expect(() => loadConfig({ ...base, SPUR_ALLOWED_ORIGINS: 'ftp://x' }, '/app')).toThrow(/http\(s\)/);
    expect(() => loadConfig({ ...base, SPUR_ALLOWED_ORIGINS: 'not a url' }, '/app')).toThrow(/invalid origin/);
    expect(() => loadConfig({ ...base, SPUR_MAX_UPLOAD_MB: '0' }, '/app')).toThrow(/SPUR_MAX_UPLOAD_MB/);
    expect(loadConfig({ ...base, SPUR_MAX_UPLOAD_MB: '2' }, '/app').maxUploadBytes).toBe(2 * 1024 * 1024);
  });

  it('reads the page-fetch switch and the import folder', () => {
    const c = loadConfig({ ...base, SPUR_ALLOW_WEB_FETCH: 'true', SPUR_IMPORT_DIR: '/mnt/import' }, '/app');
    expect(c.allowWebFetch).toBe(true);
    expect(c.importDir).toBe(path.resolve('/mnt/import'));
    expect(() => loadConfig({ ...base, SPUR_IMPORT_DIR: 'rel' }, '/app')).toThrow(/SPUR_IMPORT_DIR/);
  });

  it('limits providers to the Claude CLI only when asked', () => {
    expect(loadConfig(base, '/app').claudeOnly).toBe(false);
    expect(loadConfig({ ...base, SPUR_CLAUDE_ONLY: 'true' }, '/app').claudeOnly).toBe(true);
  });

  describe('source link (AGPL section 13)', () => {
    const SHA = 'a'.repeat(40);

    it('points at the commit the image was built from', () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spur-rev-'));
      try {
        fs.writeFileSync(path.join(dir, 'REVISION'), `${SHA}\n`);
        expect(loadConfig(base, dir).sourceUrl).toBe(`https://github.com/Foozinator/novel-engine/tree/${SHA}`);
        expect(loadConfig({ ...base, SPUR_REVISION: 'b'.repeat(40) }, dir).sourceUrl).toMatch(/tree\/b{40}$/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });

    it('falls back to the project page when no commit is known or the file is not one', () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spur-rev-'));
      try {
        expect(loadConfig(base, dir).sourceUrl).toBe('https://github.com/Foozinator/novel-engine');
        fs.writeFileSync(path.join(dir, 'REVISION'), 'not a commit');
        expect(loadConfig(base, dir).sourceUrl).toBe('https://github.com/Foozinator/novel-engine');
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });

    it('lets an operator who changed the code point at their own copy, and refuses other schemes', () => {
      expect(loadConfig({ ...base, SPUR_SOURCE_URL: 'https://git.example.net/me/spur' }, '/app').sourceUrl).toBe('https://git.example.net/me/spur');
      expect(() => loadConfig({ ...base, SPUR_SOURCE_URL: 'javascript:alert(1)' }, '/app')).toThrow(/SPUR_SOURCE_URL/);
      expect(() => loadConfig({ ...base, SPUR_SOURCE_URL: 'nope' }, '/app')).toThrow(/SPUR_SOURCE_URL/);
    });
  });
});
