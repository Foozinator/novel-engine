import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { DRAFTS_DIR, PITCH_ROOM_SLUG, RUN_LOG_FILE } from '@domain/constants';

/**
 * How Novel Engine runs `codex exec`, so an agent run doesn't depend on how
 * Codex is set up on the machine and can't reach beyond the author's books.
 *
 * - Filesystem: a permissions profile replaces `--sandbox workspace-write`.
 *   Reads and writes are limited to the books folder and the other scopes the
 *   Claude agents have. Everything else, `~/.codex/auth.json` and `~/.ssh`
 *   included, isn't visible to commands the agent runs. No network in commands.
 * - Configuration: user config, rules and project docs aren't loaded, and
 *   connectors, plugins, hooks and browser tools are off.
 * - Environment: the CLI gets an allow-listed environment and the commands it
 *   runs get Codex's "core" set (no keys or tokens).
 *
 * All of this needs a Codex CLI that is at least `CODEX_MIN_VERSION` and has
 * the flags checked by `isHardenedCodex`. Older ones are refused rather than
 * run with a wider sandbox.
 */

/** Name of the permissions profile NE defines for its runs. */
export const CODEX_PROFILE = 'novel_engine';

/**
 * Flags a Codex CLI must list in `codex exec --help` before NE runs agents on
 * it. Without them user config and rules would load.
 */
export const CODEX_REQUIRED_FLAGS = ['--ignore-user-config', '--ignore-rules'] as const;

/**
 * The oldest Codex CLI NE runs agents on: the version the settings below were
 * checked against. The flags in CODEX_REQUIRED_FLAGS arrived earlier than the
 * permissions-profile behaviour NE relies on, so the flags alone don't say a
 * CLI honours the profile. Raise this when a newer version is verified to be
 * needed; lower it only after checking the older one.
 */
export const CODEX_MIN_VERSION = '0.177.4';

/**
 * Features switched off for agent runs: connectors that come with a ChatGPT
 * account, plugins, hooks, and the browser and computer tools. A flag a CLI
 * doesn't know makes it exit with "Unknown feature flag", which NE reports.
 */
export const CODEX_DISABLED_FEATURES = [
  'apps', 'plugins', 'hooks', 'browser_use', 'computer_use', 'in_app_browser',
] as const;

/** True when `exec --help` output lists every flag in CODEX_REQUIRED_FLAGS. */
export function isHardenedCodex(helpText: string): boolean {
  return CODEX_REQUIRED_FLAGS.every((flag) => helpText.includes(flag));
}

/** `[major, minor, patch]` from `codex --version` output such as "codex-cli 0.177.4", or undefined. */
export function parseCodexVersion(text: string): [number, number, number] | undefined {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(text);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : undefined;
}

/**
 * True when `versionText` (the output of `codex --version`) names a version of
 * at least CODEX_MIN_VERSION. A pre-release suffix is ignored. Output that
 * names no version is not accepted.
 */
export function isSupportedCodexVersion(versionText: string): boolean {
  const version = parseCodexVersion(versionText);
  const min = parseCodexVersion(CODEX_MIN_VERSION)!;
  if (!version) return false;
  for (let i = 0; i < 3; i++) {
    if (version[i] !== min[i]) return version[i] > min[i];
  }
  return true;
}

/**
 * The Codex executable on an absolute PATH entry, or undefined. Not looked for
 * in the working directory, which on Windows is searched first by a bare name.
 *
 * On Windows an npm or pnpm install puts only a `codex.cmd` shim on PATH, which
 * can't be spawned without a shell, so the native executable behind it is
 * returned instead.
 */
export function findCodexOnPath(
  searchPath: string = process.env.PATH ?? '',
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
): string | undefined {
  const windows = platform === 'win32';
  const names = windows ? ['codex.exe', 'codex.com', 'codex.cmd'] : ['codex'];
  for (const entry of searchPath.split(windows ? ';' : ':')) {
    const dir = entry.replace(/^["']|["']$/g, '');
    if (!(windows ? /^([A-Za-z]:[\\/]|\\\\)/.test(dir) : dir.startsWith('/'))) continue;
    for (const name of names) {
      const candidate = path.join(dir, name);
      try {
        if (!statSync(candidate).isFile()) continue;
      } catch {
        continue; // Not here.
      }
      if (!name.endsWith('.cmd')) return candidate;
      const native = nativeCodexBehindShim(candidate, arch);
      if (native) return native;
    }
  }
  return undefined;
}

/**
 * The native `codex.exe` that an npm or pnpm `codex.cmd` shim ends up running:
 * the shim names `bin/codex.js`, which starts the executable in the platform
 * package (`@openai/codex-win32-<arch>`). Resolved the way codex.js does it.
 */
export function nativeCodexBehindShim(shim: string, arch: string = process.arch): string | undefined {
  try {
    const target = /"%~?dp0%?\\?([^"\r\n]*codex\.js)"/i.exec(readFileSync(shim, 'utf-8'))?.[1];
    if (!target) return undefined;
    const script = realpathSync(path.join(path.dirname(shim), ...target.split(/[\\/]+/)));
    const packageRoot = path.dirname(path.dirname(script));
    const require = createRequire(script);

    const builds = [['x64', 'x86_64'], ['arm64', 'aarch64']];
    // The installed build follows the Node that installed it, so try this machine's first.
    builds.sort(([a]) => (a === arch ? -1 : 1));
    for (const [name, cpu] of builds) {
      let vendor: string;
      try {
        vendor = path.join(path.dirname(require.resolve(`@openai/codex-win32-${name}/package.json`)), 'vendor');
      } catch {
        vendor = path.join(packageRoot, 'vendor');
      }
      const exe = path.join(vendor, `${cpu}-pc-windows-msvc`, 'bin', 'codex.exe');
      if (existsSync(exe)) return exe;
    }
  } catch {
    // Unreadable shim or a missing script: not a Codex install we can use.
  }
  return undefined;
}

/**
 * What the sandbox must be able to read to start a command: the Codex
 * executable, which it launches again inside. For an npm install that is the
 * `@openai` folder holding the package and its platform binary; otherwise the
 * file itself. Nothing else of the install is wider than that, and CODEX_HOME,
 * where the login is, is not part of it.
 */
export function codexInstallRoots(executable: string | undefined): string[] {
  if (!executable) return [];
  let real: string;
  try {
    real = realpathSync(executable);
  } catch {
    return [executable];
  }
  for (let dir = path.dirname(real); dir !== path.dirname(dir); dir = path.dirname(dir)) {
    const manifest = path.join(dir, 'package.json');
    if (!existsSync(manifest)) continue;
    try {
      const { name } = JSON.parse(readFileSync(manifest, 'utf-8')) as { name?: string };
      if (name === '@openai/codex') return [path.dirname(dir)];
    } catch {
      // Not a manifest we can read.
    }
  }
  return [real];
}

/** A TOML basic string. JSON escapes are valid TOML ones for paths. */
function tomlString(value: string): string {
  return JSON.stringify(value);
}

export type CodexRunScopes = {
  /** Where the agent's commands may write: the books folder, series bibles, author profile. */
  writeRoots: string[];
  /** Readable besides `:minimal` and the write roots, e.g. the Codex install the sandbox re-launches. */
  readRoots?: string[];
};

/**
 * What agents must not write inside any book: the app's run log and draft
 * snapshots, and the folders git and Codex read configuration from. A file
 * planted there would be trusted by the app or by a later run in that book.
 */
const PROTECTED_BOOK_ENTRIES = [DRAFTS_DIR, RUN_LOG_FILE, '.git', '.codex', '.claude', 'HEAD'];

/** The part of PROTECTED_BOOK_ENTRIES the app itself writes. Kept for every book even when the full set doesn't fit. */
const APP_DATA_ENTRIES = [DRAFTS_DIR, RUN_LOG_FILE];

/**
 * Longest `permissions.<profile>.filesystem` value NE will put on a command
 * line. Windows caps the whole line at 32,767 characters.
 */
export const MAX_FILESYSTEM_RULES_LENGTH = 24_000;

/** The books in the books folder: its subfolders, except the Pitch Room's working area. */
function listBookDirs(booksDir: string): string[] {
  try {
    return readdirSync(booksDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name !== PITCH_ROOM_SLUG)
      .map((entry) => path.join(booksDir, entry.name));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw err; // Can't tell which books exist: don't run with some unprotected.
  }
}

/**
 * Exact paths, because a glob in a permissions profile can only deny. Every
 * book in the books folder is covered, not only the one the run is in: the
 * write scope is the whole folder, and a run in one book could otherwise
 * rewrite another's run log or drafts. A book created during the run isn't
 * covered until the next one. `appDataOnly` keeps just the app's own files
 * (`drafts/`, the run log) for every book except the run's own, for when the
 * full set would make the command line too long.
 */
export function protectedBookPaths(cwd: string, booksDir: string, appDataOnly = false): string[] {
  const relative = path.relative(booksDir, cwd);
  const ownBook = relative && !relative.startsWith('..') && !path.isAbsolute(relative)
    ? path.join(booksDir, relative.split(/[\\/]/)[0])
    : undefined;
  return listBookDirs(booksDir).flatMap((dir) =>
    (appDataOnly && dir !== ownBook ? APP_DATA_ENTRIES : PROTECTED_BOOK_ENTRIES).map((name) => path.join(dir, name)),
  );
}

/** The `-c` value that defines the profile's filesystem table. */
export function buildFilesystemRules(cwd: string, booksDir: string, scopes: CodexRunScopes): string {
  const render = (appDataOnly: boolean): string => {
    const entries: [string, 'read' | 'write'][] = [
      [':minimal', 'read'],
      ...(scopes.readRoots ?? []).map((root): [string, 'read'] => [root, 'read']),
      ...scopes.writeRoots.map((root): [string, 'write'] => [root, 'write']),
      ...protectedBookPaths(cwd, booksDir, appDataOnly).map((p): [string, 'read'] => [p, 'read']),
    ];
    return `{${entries.map(([key, access]) => `${tomlString(key)}=${tomlString(access)}`).join(', ')}}`;
  };
  const full = render(false);
  if (full.length <= MAX_FILESYSTEM_RULES_LENGTH) return full;
  const reduced = render(true);
  if (reduced.length > MAX_FILESYSTEM_RULES_LENGTH) {
    throw new Error('Too many books to confine a Codex run: the sandbox rules would not fit on a command line.');
  }
  return reduced;
}

/** Everything between `codex` and the output flags for one agent run. */
export function buildCodexRunArgs(options: {
  model: string;
  cwd: string;
  booksDir: string;
  scopes: CodexRunScopes;
  platform?: NodeJS.Platform;
}): string[] {
  const { model, cwd, booksDir, scopes, platform = process.platform } = options;
  const args = [
    'exec',
    '--json',
    '--model', model,
    '--skip-git-repo-check',
    '--cd', cwd,
    // Not config.toml, execpolicy rules or AGENTS.md. The login still comes from CODEX_HOME.
    '--ignore-user-config',
    '--ignore-rules',
    '-c', 'project_doc_max_bytes=0',
    // The permissions profile stands in for --sandbox. Nothing asks for approval.
    '-c', `default_permissions=${tomlString(CODEX_PROFILE)}`,
    '-c', `permissions.${CODEX_PROFILE}.filesystem=${buildFilesystemRules(cwd, booksDir, scopes)}`,
    '-c', `permissions.${CODEX_PROFILE}.network.enabled=false`,
    '-c', 'approval_policy="never"',
    // Commands the agent runs get HOME, PATH and the like, never keys or tokens.
    '-c', 'shell_environment_policy.inherit="core"',
    '-c', 'shell_environment_policy.ignore_default_excludes=false',
    // Web search is the model's own tool, not a command, so the profile's network rule doesn't touch it.
    '-c', 'web_search="live"',
  ];
  // Which Windows sandbox to use is normally in config.toml, which isn't loaded.
  // MXC where the device has it, else the elevated sandbox; never "unelevated",
  // which can't deny reads. Set from Codex's documentation, not yet run on Windows.
  if (platform === 'win32') args.push('-c', 'windows.sandbox="elevated"', '-c', 'features.prefer_mxc=true');
  for (const feature of CODEX_DISABLED_FEATURES) args.push('--disable', feature);
  return args;
}

/** Variables the Codex process itself keeps: its login, proxy and certificates, and the basics a program needs. */
const KEPT_ENV = [
  /^(PATH|PATHEXT|HOME|USER|USERNAME|LOGNAME|SHELL|TERM|TZ|LANGUAGE|LANG|LC_[A-Z]+)$/i,
  /^(USERPROFILE|HOMEDRIVE|HOMEPATH|APPDATA|LOCALAPPDATA|PROGRAMDATA|PROGRAMFILES|PROGRAMFILES\(X86\)|SYSTEMROOT|SYSTEMDRIVE|WINDIR|COMSPEC|TEMP|TMP|TMPDIR)$/i,
  /^XDG_(CONFIG_HOME|DATA_HOME|CACHE_HOME|STATE_HOME|RUNTIME_DIR)$/,
  /^(CODEX_HOME|CODEX_API_KEY|OPENAI_API_KEY|OPENAI_BASE_URL)$/,
  /^(https?_proxy|all_proxy|no_proxy)$/i,
  /^(SSL_CERT_FILE|SSL_CERT_DIR|NODE_EXTRA_CA_CERTS|REQUESTS_CA_BUNDLE|CURL_CA_BUNDLE)$/,
];

/**
 * Environment for an agent run. `privateDir` is this run's temp directory.
 *
 * Only the variables above are passed on, so a key or token in the app's
 * environment never reaches Codex. PATH loses relative entries, and GIT_DIR
 * names a repository that doesn't exist, so a `.git` planted in a book is never
 * read by the git calls Codex makes itself. Windows programs the CLI starts
 * don't look in the working directory first.
 */
export function codexRunEnv(
  privateDir: string,
  base: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(base)) {
    if (value !== undefined && KEPT_ENV.some((pattern) => pattern.test(key))) env[key] = value;
  }

  const windows = platform === 'win32';
  for (const key of Object.keys(env).filter((k) => (windows ? /^path$/i.test(k) : k === 'PATH'))) {
    env[key] = env[key]
      ?.split(windows ? ';' : ':')
      .filter((dir) => (windows ? /^"?([A-Za-z]:[\\/]|\\\\|%)/.test(dir) : dir.startsWith('/')))
      .join(windows ? ';' : ':');
  }

  env.GIT_DIR = path.join(privateDir, 'no-repository.git');
  if (windows) env.NoDefaultCurrentDirectoryInExePath = '1';
  return env;
}
