import os from 'node:os';
import path from 'node:path';
import { existsSync, realpathSync, statSync } from 'node:fs';
import { CLAUDE_CLI_AGENT_ENV, toClaudeCliRulePath } from '@domain/constants';

/**
 * Where to find `name` without looking in the child's working directory.
 *
 * On Windows, libuv tries the child's cwd before PATH, and agents run with
 * cwd set to a book folder, so resolve from absolute PATH entries only.
 * Elsewhere the name is enough: `agentRunEnv` drops relative PATH entries.
 */
export function resolveExecutable(
  name: string,
  platform: NodeJS.Platform = process.platform,
  searchPath: string = process.env.PATH ?? '',
): string {
  if (platform !== 'win32') return name;
  for (const entry of searchPath.split(';')) {
    const dir = entry.replace(/^["']|["']$/g, '');
    if (!/^([A-Za-z]:[\\/]|\\\\)/.test(dir)) continue;
    for (const ext of ['.com', '.exe']) {
      const candidate = path.win32.join(dir, `${name}${ext}`);
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
    }
  }
  throw Object.assign(new Error(`${name} was not found on PATH`), { code: 'ENOENT' });
}

/**
 * The `--settings` file for an agent run. Flag settings outrank user settings,
 * and their deny rules outrank every allow rule.
 */
export function buildAgentSettings(
  booksDir: string,
  env: NodeJS.ProcessEnv = process.env,
  home: string = os.homedir(),
): object {
  const configDir = env.CLAUDE_CONFIG_DIR ? path.resolve(env.CLAUDE_CONFIG_DIR) : path.join(home, '.claude');
  const configDirs = new Set([configDir]);
  try {
    configDirs.add(realpathSync(configDir));
  } catch {
    // Not created yet.
  }

  const deny = [
    ...[...configDirs].map((dir) => `Edit(${toClaudeCliRulePath(dir)}/**)`),
    `Edit(${toClaudeCliRulePath(path.join(home, '.claude.json'))})`,
    // A HEAD file is what lets git treat an ordinary folder as a repository.
    `Edit(${toClaudeCliRulePath(booksDir)}/**/[Hh][Ee][Aa][Dd])`,
    // The app writes the run log and the draft snapshots. Agents never need to.
    `Edit(${toClaudeCliRulePath(booksDir)}/*/[Pp][Ii][Pp][Ee][Ll][Ii][Nn][Ee]-[Ll][Oo][Gg].jsonl)`,
    `Edit(${toClaudeCliRulePath(booksDir)}/*/[Dd][Rr][Aa][Ff][Tt][Ss]/**)`,
  ];

  return {
    autoMemoryEnabled: false,
    includeGitInstructions: false,
    env: { ...CLAUDE_CLI_AGENT_ENV },
    permissions: { deny },
  };
}

/**
 * Environment for an agent run. `privateDir` is this run's temp directory.
 *
 * GIT_DIR names a repository that doesn't exist, so the CLI's own git calls
 * never load configuration from a book folder. Loopback skips any proxy so
 * the CLI can reach the book tools.
 */
export function agentRunEnv(
  privateDir: string,
  base: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...base,
    ...CLAUDE_CLI_AGENT_ENV,
    GIT_DIR: path.join(privateDir, 'no-repository.git'),
  };

  const windows = platform === 'win32';
  const separator = windows ? ';' : ':';
  const keys = Object.keys(env);

  for (const key of keys.filter((k) => (windows ? /^path$/i.test(k) : k === 'PATH'))) {
    env[key] = env[key]
      ?.split(separator)
      .filter((dir) => (windows ? /^"?([A-Za-z]:[\\/]|\\\\|%)/.test(dir) : dir.startsWith('/')))
      .join(separator);
  }

  const proxyKeys = keys.filter((k) => /^no_proxy$/i.test(k));
  for (const key of proxyKeys.length > 0 ? proxyKeys : ['NO_PROXY']) {
    env[key] = [env[key], '127.0.0.1', 'localhost'].filter(Boolean).join(',');
  }

  return env;
}
