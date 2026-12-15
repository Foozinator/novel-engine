import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CODEX_DISABLED_FEATURES,
  buildCodexRunArgs,
  buildFilesystemRules,
  codexInstallRoots,
  codexRunEnv,
  findCodexOnPath,
  isHardenedCodex,
  protectedBookPaths,
} from './codexRun';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'ne-codex-run-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('isHardenedCodex', () => {
  it('needs both the user-config and the rules flag', () => {
    expect(isHardenedCodex('--ignore-user-config --ignore-rules')).toBe(true);
    expect(isHardenedCodex('--ignore-user-config')).toBe(false);
    expect(isHardenedCodex('--add-dir <dir>')).toBe(false);
  });
});

describe('buildCodexRunArgs', () => {
  const booksDir = path.join('/data', 'books');
  const cwd = path.join(booksDir, 'my-book');
  const args = buildCodexRunArgs({ model: 'm', cwd, booksDir, scopes: { writeRoots: [booksDir, '/data/series'], readRoots: ['/opt/codex'] } });

  it('has no user configuration, rules, project docs or approvals', () => {
    expect(args).toEqual(expect.arrayContaining(['--ignore-user-config', '--ignore-rules']));
    expect(args).toContain('project_doc_max_bytes=0');
    expect(args).toContain('approval_policy="never"');
  });

  it('uses the profile in place of the sandbox flags, with no network', () => {
    expect(args).toContain('default_permissions="novel_engine"');
    expect(args).toContain('permissions.novel_engine.network.enabled=false');
    for (const flag of ['--sandbox', '--add-dir', '--dangerously-bypass-approvals-and-sandbox', '--full-auto', '--trust']) {
      expect(args).not.toContain(flag);
    }
  });

  it('gives commands the core environment without keys', () => {
    expect(args).toContain('shell_environment_policy.inherit="core"');
    expect(args).toContain('shell_environment_policy.ignore_default_excludes=false');
  });

  it('turns off connectors, plugins, hooks and the browser and computer tools', () => {
    for (const feature of CODEX_DISABLED_FEATURES) {
      const at = args.indexOf(feature);
      expect(args[at - 1]).toBe('--disable');
    }
    expect(CODEX_DISABLED_FEATURES).toEqual(expect.arrayContaining(['apps', 'plugins', 'hooks']));
  });
});

describe('buildFilesystemRules', () => {
  it('reads the minimum, the Codex install and the roots; writes the roots', () => {
    const booksDir = '/data/books';
    const rules = buildFilesystemRules(booksDir, booksDir, { writeRoots: [booksDir, '/data/series'], readRoots: ['/opt/codex'] });
    expect(rules).toBe('{":minimal"="read", "/opt/codex"="read", "/data/books"="write", "/data/series"="write"}');
  });

  it('makes the run log, drafts and config folders of the run\'s book read-only', () => {
    const booksDir = '/data/books';
    const cwd = '/data/books/my-book';
    const rules = buildFilesystemRules(cwd, booksDir, { writeRoots: [booksDir] });
    for (const name of ['drafts', 'pipeline-log.jsonl', '.git', '.codex', '.claude', 'HEAD']) {
      expect(rules).toContain(`${JSON.stringify(path.join(cwd, name))}="read"`);
    }
    expect(protectedBookPaths(booksDir, booksDir)).toEqual([]);
  });

  it('escapes Windows paths as TOML strings', () => {
    const rules = buildFilesystemRules('C:\\Books\\b', 'C:\\Books', { writeRoots: ['C:\\Books'] });
    expect(rules).toContain('"C:\\\\Books"="write"');
  });
});

describe('codexRunEnv', () => {
  const base = {
    PATH: '/usr/bin:./book-bin:/opt/bin:',
    HOME: '/home/a',
    LANG: 'en_US.UTF-8',
    CODEX_HOME: '/home/a/.codex',
    OPENAI_API_KEY: 'sk-1',
    HTTPS_PROXY: 'http://proxy:3128',
    AWS_SECRET_ACCESS_KEY: 'x',
    GITHUB_TOKEN: 'y',
    ANTHROPIC_API_KEY: 'z',
    NOVEL_ENGINE_DATA_DIR: '/secret/place',
  };

  it('keeps the login, proxy and basics and nothing else', () => {
    const env = codexRunEnv('/tmp/run', base, 'linux');
    expect(env).toMatchObject({ HOME: '/home/a', LANG: 'en_US.UTF-8', CODEX_HOME: '/home/a/.codex', OPENAI_API_KEY: 'sk-1', HTTPS_PROXY: 'http://proxy:3128' });
    for (const key of ['AWS_SECRET_ACCESS_KEY', 'GITHUB_TOKEN', 'ANTHROPIC_API_KEY', 'NOVEL_ENGINE_DATA_DIR']) {
      expect(env).not.toHaveProperty(key);
    }
  });

  it('drops relative and empty PATH entries and points git at a repository that does not exist', () => {
    const env = codexRunEnv('/tmp/run', base, 'linux');
    expect(env.PATH).toBe('/usr/bin:/opt/bin');
    expect(env.GIT_DIR).toBe(path.join('/tmp/run', 'no-repository.git'));
  });

  it('drops relative PATH entries on Windows, whatever the key\'s case', () => {
    const env = codexRunEnv('C:\\run', { Path: '.;C:\\Windows;books\\b;\\\\srv\\tools' }, 'win32');
    expect(env.Path).toBe('C:\\Windows;\\\\srv\\tools');
    expect(env.NoDefaultCurrentDirectoryInExePath).toBe('1');
  });
});

describe('findCodexOnPath', () => {
  it('ignores relative entries, so a book folder never supplies the executable', () => {
    const exe = path.join(dir, 'codex');
    writeFileSync(exe, '');
    expect(findCodexOnPath(`.:${dir}`, 'linux')).toBe(exe);
    expect(findCodexOnPath(`.:book/bin`, 'linux')).toBeUndefined();
  });

  it('finds nothing on an empty path', () => {
    expect(findCodexOnPath('', 'linux')).toBeUndefined();
  });
});

describe('codexInstallRoots', () => {
  it('is the @openai folder of an npm install, which holds the platform binary', () => {
    const scope = path.join(dir, 'lib', 'node_modules', '@openai');
    const pkg = path.join(scope, 'codex');
    mkdirSync(path.join(pkg, 'bin'), { recursive: true });
    writeFileSync(path.join(pkg, 'package.json'), JSON.stringify({ name: '@openai/codex' }));
    writeFileSync(path.join(pkg, 'bin', 'codex.js'), '');
    mkdirSync(path.join(dir, 'bin'));
    symlinkSync(path.join(pkg, 'bin', 'codex.js'), path.join(dir, 'bin', 'codex'));

    expect(codexInstallRoots(path.join(dir, 'bin', 'codex'))).toEqual([realpathSync(scope)]);
  });

  it('is the file itself for a standalone binary', () => {
    const exe = path.join(dir, 'codex');
    writeFileSync(exe, '');
    expect(codexInstallRoots(exe)).toEqual([realpathSync(exe)]);
  });

  it('is empty when there is no executable', () => {
    expect(codexInstallRoots(undefined)).toEqual([]);
  });
});
