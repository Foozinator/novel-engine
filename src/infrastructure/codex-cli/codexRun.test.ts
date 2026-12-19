import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CODEX_DISABLED_FEATURES,
  CODEX_MIN_VERSION,
  MAX_FILESYSTEM_RULES_LENGTH,
  buildCodexRunArgs,
  buildFilesystemRules,
  codexInstallRoots,
  codexRunEnv,
  findCodexOnPath,
  isHardenedCodex,
  isSupportedCodexVersion,
  parseCodexVersion,
  nativeCodexBehindShim,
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

describe('isSupportedCodexVersion', () => {
  it('reads the version from `codex --version` output', () => {
    expect(parseCodexVersion('codex-cli 0.177.4')).toEqual([0, 177, 4]);
    expect(parseCodexVersion('codex 0.29.0\n')).toEqual([0, 29, 0]);
    expect(parseCodexVersion('codex dev build')).toBeUndefined();
  });

  it('accepts the minimum and anything newer, and refuses older', () => {
    expect(isSupportedCodexVersion(`codex-cli ${CODEX_MIN_VERSION}`)).toBe(true);
    expect(isSupportedCodexVersion('codex-cli 0.177.5')).toBe(true);
    expect(isSupportedCodexVersion('codex-cli 0.178.0-alpha.1')).toBe(true);
    expect(isSupportedCodexVersion('codex-cli 1.0.0')).toBe(true);
    expect(isSupportedCodexVersion('codex-cli 0.177.3')).toBe(false);
    expect(isSupportedCodexVersion('codex-cli 0.114.0')).toBe(false);
    expect(isSupportedCodexVersion('codex 0.29.0')).toBe(false);
  });

  it('refuses output that names no version', () => {
    expect(isSupportedCodexVersion('')).toBe(false);
    expect(isSupportedCodexVersion('codex dev build')).toBe(false);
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

  it('names the Windows sandbox on Windows only, never the unelevated one', () => {
    const options = { model: 'm', cwd, booksDir, scopes: { writeRoots: [booksDir] } };
    const windows = buildCodexRunArgs({ ...options, platform: 'win32' });
    expect(windows).toEqual(expect.arrayContaining(['windows.sandbox="elevated"', 'features.prefer_mxc=true']));
    expect(windows.join(' ')).not.toContain('unelevated');
    expect(buildCodexRunArgs({ ...options, platform: 'linux' }).join(' ')).not.toContain('windows.sandbox');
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
    const booksDir = path.join(dir, 'books');
    const cwd = path.join(booksDir, 'my-book');
    mkdirSync(cwd, { recursive: true });
    const rules = buildFilesystemRules(cwd, booksDir, { writeRoots: [booksDir] });
    for (const name of ['drafts', 'pipeline-log.jsonl', '.git', '.codex', '.claude', 'HEAD']) {
      expect(rules).toContain(`${JSON.stringify(path.join(cwd, name))}="read"`);
    }
  });

  describe('protecting every book', () => {
    const PROTECTED = ['drafts', 'pipeline-log.jsonl', '.git', '.codex', '.claude', 'HEAD'];
    let booksDir: string;
    beforeEach(() => {
      booksDir = path.join(dir, 'books');
      for (const slug of ['alpha', 'beta', '__pitch-room__']) mkdirSync(path.join(booksDir, slug), { recursive: true });
      writeFileSync(path.join(booksDir, 'stray-file.md'), 'x');
    });

    it('covers every book when the run is in one of them', () => {
      const paths = protectedBookPaths(path.join(booksDir, 'alpha'), booksDir);
      for (const slug of ['alpha', 'beta']) {
        for (const name of PROTECTED) expect(paths).toContain(path.join(booksDir, slug, name));
      }
    });

    it('covers every book when the run is in a folder inside one, or at the books folder', () => {
      for (const cwd of [path.join(booksDir, 'alpha', 'chapters'), booksDir]) {
        const paths = protectedBookPaths(cwd, booksDir);
        expect(paths).toContain(path.join(booksDir, 'alpha', 'drafts'));
        expect(paths).toContain(path.join(booksDir, 'beta', 'pipeline-log.jsonl'));
      }
    });

    it('leaves the Pitch Room\'s working area and loose files alone', () => {
      const paths = protectedBookPaths(path.join(booksDir, '__pitch-room__', 'drafts', 'abc'), booksDir);
      expect(paths.some((p) => p.includes('__pitch-room__'))).toBe(false);
      expect(paths.some((p) => p.includes('stray-file'))).toBe(false);
      expect(paths).toContain(path.join(booksDir, 'alpha', 'drafts'));
    });

    it('is empty when the books folder does not exist yet', () => {
      expect(protectedBookPaths(path.join(dir, 'nope', 'a'), path.join(dir, 'nope'))).toEqual([]);
    });

    it('keeps only the app\'s own files for the other books when asked, and all of them for the run\'s own', () => {
      const paths = protectedBookPaths(path.join(booksDir, 'alpha'), booksDir, true);
      for (const name of PROTECTED) expect(paths).toContain(path.join(booksDir, 'alpha', name));
      expect(paths).toContain(path.join(booksDir, 'beta', 'drafts'));
      expect(paths).toContain(path.join(booksDir, 'beta', 'pipeline-log.jsonl'));
      expect(paths).not.toContain(path.join(booksDir, 'beta', '.git'));
    });

    it('drops to the app\'s own files when the full set would not fit, and refuses when even that does not', () => {
      const crowded = path.join(dir, 'crowded');
      const slugs = (count: number) => Array.from({ length: count }, (_, i) => `book-${String(i).padStart(4, '0')}-${'x'.repeat(20)}`);
      for (const slug of slugs(80)) mkdirSync(path.join(crowded, slug), { recursive: true });
      const cwd = path.join(crowded, slugs(1)[0]);

      const rules = buildFilesystemRules(cwd, crowded, { writeRoots: [crowded] });
      expect(rules.length).toBeLessThanOrEqual(MAX_FILESYSTEM_RULES_LENGTH);
      expect(rules).toContain(`${JSON.stringify(path.join(crowded, slugs(80)[79], 'drafts'))}="read"`);
      expect(rules).not.toContain(`${JSON.stringify(path.join(crowded, slugs(80)[79], '.git'))}`);
      expect(rules).toContain(`${JSON.stringify(path.join(cwd, '.git'))}="read"`);

      for (const slug of slugs(300)) mkdirSync(path.join(crowded, slug), { recursive: true });
      expect(() => buildFilesystemRules(cwd, crowded, { writeRoots: [crowded] })).toThrow(/Too many books/);
    });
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
  // Real folders split on ':' only off Windows, where 'C:' would break them up.
  it.skipIf(process.platform === 'win32')('ignores relative entries, so a book folder never supplies the executable', () => {
    const exe = path.join(dir, 'codex');
    writeFileSync(exe, '');
    expect(findCodexOnPath(`.:${dir}`, 'linux')).toBe(exe);
    expect(findCodexOnPath(`.:book/bin`, 'linux')).toBeUndefined();
  });

  it.runIf(process.platform === 'win32')('takes an exe from an absolute entry only, on Windows', () => {
    const exe = path.join(dir, 'codex.exe');
    writeFileSync(exe, '');
    expect(findCodexOnPath(`.;${dir}`, 'win32')).toBe(exe);
    expect(findCodexOnPath('.;book\\bin', 'win32')).toBeUndefined();
  });

  it('finds nothing on an empty path', () => {
    expect(findCodexOnPath('', 'linux')).toBeUndefined();
  });
});

/** The files `npm install -g @openai/codex` leaves on Windows, with the platform package nested or hoisted. */
function npmInstall(prefix: string, { nested, cpu = 'x86_64', name = 'x64' }: { nested: boolean; cpu?: string; name?: string }) {
  const modules = path.join(prefix, 'node_modules');
  const launcher = path.join(modules, '@openai', 'codex');
  const platform = path.join(nested ? path.join(launcher, 'node_modules') : modules, '@openai', `codex-win32-${name}`);
  const bin = path.join(platform, 'vendor', `${cpu}-pc-windows-msvc`, 'bin');
  mkdirSync(path.join(launcher, 'bin'), { recursive: true });
  mkdirSync(bin, { recursive: true });
  writeFileSync(path.join(launcher, 'package.json'), JSON.stringify({ name: '@openai/codex' }));
  writeFileSync(path.join(platform, 'package.json'), JSON.stringify({ name: '@openai/codex' }));
  writeFileSync(path.join(launcher, 'bin', 'codex.js'), '');
  writeFileSync(path.join(bin, 'codex.exe'), '');
  const shim = path.join(prefix, 'codex.cmd');
  writeFileSync(shim, '@ECHO off\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*\r\n');
  return { shim, exe: path.join(bin, 'codex.exe'), scope: path.dirname(platform) };
}

describe('nativeCodexBehindShim', () => {
  it('finds codex.exe in the nested or hoisted platform package', () => {
    for (const nested of [true, false]) {
      const { shim, exe } = npmInstall(path.join(dir, String(nested)), { nested });
      expect(nativeCodexBehindShim(shim, 'x64')).toBe(realpathSync(exe));
    }
  });

  it('finds the arm64 build', () => {
    const { shim, exe } = npmInstall(dir, { nested: true, cpu: 'aarch64', name: 'arm64' });
    expect(nativeCodexBehindShim(shim, 'arm64')).toBe(realpathSync(exe));
  });

  it('gives the sandbox the platform package to read', () => {
    const { shim, scope } = npmInstall(dir, { nested: true });
    expect(codexInstallRoots(nativeCodexBehindShim(shim, 'x64'))).toEqual([realpathSync(scope)]);
  });

  it('is undefined for a shim of something else or with nothing behind it', () => {
    const other = path.join(dir, 'codex.cmd');
    writeFileSync(other, '"%_prog%" "%dp0%\\node_modules\\other\\cli.js" %*');
    expect(nativeCodexBehindShim(other, 'x64')).toBeUndefined();
    writeFileSync(other, '"%_prog%" "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*');
    expect(nativeCodexBehindShim(other, 'x64')).toBeUndefined();
  });

  it.runIf(process.platform === 'win32')('is what findCodexOnPath returns for an npm install', () => {
    const { exe } = npmInstall(dir, { nested: true });
    expect(findCodexOnPath(`.;${dir}`, 'win32', 'x64')).toBe(realpathSync(exe));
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
