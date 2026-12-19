import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanupTempDirs, makeTempDir } from '../test/tempDir';

/**
 * `docker/claude`, the `claude` command in the container (#74). `env` stands in
 * for the real CLI, so the output is exactly what the CLI would be given. The
 * script only runs on Linux.
 */

const wrapper = path.resolve(__dirname, '../../docker/claude');

afterEach(cleanupTempDirs);

async function run(extra: Record<string, string>, token: string | null): Promise<string[]> {
  const tokenFile = path.join(await makeTempDir(), 'token');
  if (token !== null) fs.writeFileSync(tokenFile, token);
  const env = { PATH: process.env.PATH ?? '', SPUR_CLAUDE_BIN: '/usr/bin/env', SPUR_CLAUDE_TOKEN_FILE: tokenFile, ...extra };
  return execFileSync('bash', [wrapper], { env, encoding: 'utf-8' }).split('\n');
}

describe.skipIf(process.platform !== 'linux')('the container claude command', () => {
  it('adds the token from the secret file, without its line ending', async () => {
    const lines = await run({}, '  sk-ant-oat01-abc\r\n');
    expect(lines).toContain('CLAUDE_CODE_OAUTH_TOKEN=sk-ant-oat01-abc');
  });

  it('passes on only the variables the CLI needs', async () => {
    const lines = await run(
      {
        HOME: '/home/node',
        HTTPS_PROXY: 'http://egress:3128',
        CLAUDE_CONFIG_DIR: '/claude-state',
        GIT_DIR: '/tmp/none',
        SPUR_STATE_DIR: '/state',
        NOVEL_ENGINE_DATA_DIR: '/data',
        ANTHROPIC_API_KEY: 'key',
        SOME_SECRET: 's',
      },
      't',
    );
    const names = lines.map((l) => l.split('=')[0]);
    expect(names).toEqual(expect.arrayContaining(['PATH', 'HOME', 'HTTPS_PROXY', 'CLAUDE_CONFIG_DIR', 'GIT_DIR']));
    for (const name of ['SPUR_STATE_DIR', 'SPUR_CLAUDE_BIN', 'SPUR_CLAUDE_TOKEN_FILE', 'NOVEL_ENGINE_DATA_DIR', 'ANTHROPIC_API_KEY', 'SOME_SECRET']) {
      expect(names).not.toContain(name);
    }
  });

  it('runs without a token when there is no secret file', async () => {
    const lines = await run({}, null);
    expect(lines.some((l) => l.startsWith('CLAUDE_CODE_OAUTH_TOKEN='))).toBe(false);
  });
});
