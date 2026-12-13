import path from 'node:path';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { toClaudeCliRulePath } from '@domain/constants';
import { agentRunEnv, buildAgentSettings, resolveExecutable } from './agentRun';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'ne-agent-run-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('resolveExecutable', () => {
  it('leaves the name alone off Windows', () => {
    expect(resolveExecutable('claude', 'linux', '')).toBe('claude');
  });

  it('reports ENOENT on Windows rather than fall back to the bare name', () => {
    for (const searchPath of ['', '.', '.;books\\b;C:', '\\books']) {
      expect(() => resolveExecutable('claude', 'win32', searchPath)).toThrow(expect.objectContaining({ code: 'ENOENT' }));
    }
  });

  it.runIf(process.platform === 'win32')('finds the exe in an absolute PATH entry', () => {
    writeFileSync(path.join(dir, 'claude.exe'), '');
    expect(resolveExecutable('claude', 'win32', `.;${dir}`)).toBe(path.join(dir, 'claude.exe'));
  });
});

describe('agentRunEnv', () => {
  it('drops relative PATH entries', () => {
    expect(agentRunEnv(dir, { PATH: '.::/usr/bin:bin:/bin' }, 'linux').PATH).toBe('/usr/bin:/bin');
    expect(agentRunEnv(dir, { Path: '.;C:\\Windows;bin;\\\\srv\\tools' }, 'win32').Path).toBe('C:\\Windows;\\\\srv\\tools');
  });

  it('keeps loopback off the proxy without losing the existing list', () => {
    expect(agentRunEnv(dir, {}, 'linux').NO_PROXY).toBe('127.0.0.1,localhost');
    expect(agentRunEnv(dir, { no_proxy: 'corp' }, 'linux').no_proxy).toBe('corp,127.0.0.1,localhost');
  });

  it('overrides inherited values', () => {
    const env = agentRunEnv(dir, { GIT_DIR: '/repo/.git', CLAUDE_CODE_DISABLE_FILE_MENTIONS: '0' }, 'linux');
    expect(env.GIT_DIR).toBe(path.join(dir, 'no-repository.git'));
    expect(env.CLAUDE_CODE_DISABLE_FILE_MENTIONS).toBe('1');
  });
});

describe('buildAgentSettings', () => {
  const deny = (settings: object): string[] => (settings as { permissions: { deny: string[] } }).permissions.deny;

  it('denies writes to the CLI config folder', () => {
    const config = path.join(dir, 'config');
    expect(deny(buildAgentSettings(path.join(dir, 'books'), { CLAUDE_CONFIG_DIR: config }, dir)))
      .toContain(`Edit(${toClaudeCliRulePath(config)}/**)`);
  });

  it('denies edits to the run log and the draft snapshots in every book', () => {
    const rules = deny(buildAgentSettings(path.join(dir, 'books'), {}, dir));
    const books = toClaudeCliRulePath(path.join(dir, 'books'));
    expect(rules).toContain(`Edit(${books}/*/[Pp][Ii][Pp][Ee][Ll][Ii][Nn][Ee]-[Ll][Oo][Gg].jsonl)`);
    expect(rules).toContain(`Edit(${books}/*/[Dd][Rr][Aa][Ff][Tt][Ss]/**)`);
  });

  it.skipIf(process.platform === 'win32')('covers a linked config folder at both paths', () => {
    const real = path.join(dir, 'real');
    mkdirSync(real);
    symlinkSync(real, path.join(dir, '.claude'));
    expect(deny(buildAgentSettings(path.join(dir, 'books'), {}, dir))).toEqual(expect.arrayContaining([
      `Edit(${toClaudeCliRulePath(path.join(dir, '.claude'))}/**)`,
      `Edit(${toClaudeCliRulePath(real)}/**)`,
    ]));
  });
});
