import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IDatabaseService } from '@domain/interfaces';
import type { StreamEvent } from '@domain/types';
import { makeFakeSpawn, type FakeSpawn } from '../../test/fakeProcess';
import { agentDelta, ndjson, turnCompleted } from '../../test/fixtures/codex-events';
import { cleanupTempDirs, makeTempDir } from '../../test/tempDir';

const holder = vi.hoisted(() => ({
  spawn: undefined as ((...args: unknown[]) => unknown) | undefined,
  execFile: undefined as ((cmd: string, args: string[], opts?: object) => Promise<{ stdout: string; stderr: string }>) | undefined,
}));

vi.mock('node:child_process', async () => {
  const { promisify } = await import('node:util');
  const execFile = Object.assign(
    () => undefined,
    { [promisify.custom]: (cmd: string, args: string[], opts?: object) => holder.execFile?.(cmd, args, opts) }
  );
  return { spawn: (...args: unknown[]) => holder.spawn?.(...args), execFile };
});

import { CodexCliClient } from './CodexCliClient';

const HARDENED_HELP = '--ignore-user-config  --ignore-rules  --add-dir <dir>';

let booksDir: string;
let bookDir: string;
let fake: FakeSpawn;
let client: CodexCliClient;
let events: StreamEvent[];

/** execFile fake: --version answers with the given text, `exec --help` prints the given help. */
function wireExecFile(helpText: string, versionText = 'codex-cli 0.177.4'): void {
  holder.execFile = vi.fn(async (_cmd: string, args: string[]) => {
    if (args[0] === '--version') return { stdout: versionText, stderr: '' };
    return { stdout: helpText, stderr: '' };
  });
}

function send(overrides: Partial<Parameters<CodexCliClient['sendMessage']>[0]> = {}): Promise<void> {
  return client.sendMessage({
    model: 'gpt-5.3-codex',
    systemPrompt: 'You are Verity.',
    messages: [{ role: 'user', content: 'Draft the scene.' }],
    maxTokens: 8192,
    conversationId: 'conv-1',
    bookSlug: 'my-book',
    onEvent: (e) => events.push(e),
    ...overrides,
  });
}

/** Drive the fake child to a clean success so the send promise resolves. */
async function finishCleanly(promise: Promise<void>): Promise<void> {
  const child = await fake.waitForChild(fake.children.length - 1);
  child.pushStdout(ndjson([agentDelta('ok'), turnCompleted({ inputTokens: 1, outputTokens: 1 })]));
  child.exit(0);
  await promise;
}

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  booksDir = await makeTempDir();
  bookDir = path.join(booksDir, 'my-book');
  await mkdir(bookDir, { recursive: true });
  fake = makeFakeSpawn();
  holder.spawn = fake.spawnMock as unknown as (...args: unknown[]) => unknown;
  wireExecFile(HARDENED_HELP);
  client = new CodexCliClient(
    booksDir,
    { persistStreamEventBatch: vi.fn() } as unknown as IDatabaseService,
    { extraWriteRoots: ['/data/series', '/data/author-profile.md'], findExecutable: () => 'codex' },
  );
  events = [];
});

afterEach(async () => {
  await cleanupTempDirs();
  vi.restoreAllMocks();
});

describe('argv assembly + workspace sandbox planning', () => {
  it('book run: cwd is the book, permissions profile limits files to the books and the agent scopes', async () => {
    const promise = send();
    await fake.waitForChild();

    const { command, args, options } = fake.lastCall();
    expect(command).toBe('codex');
    expect(args.slice(0, 2)).toEqual(['exec', '--json']);
    expect(args.join(' ')).toContain('--model gpt-5.3-codex');
    expect(args).toContain('--skip-git-repo-check');
    expect(args.join(' ')).toContain(`--cd ${bookDir}`);
    expect(args[args.length - 1]).toBe('-'); // prompt from stdin
    expect(args).toContain('--output-last-message');
    expect(options.cwd).toBe(bookDir);

    // Not the wide workspace-write sandbox, and no extra writable directory flag.
    expect(args).not.toContain('--sandbox');
    expect(args).not.toContain('--add-dir');
    expect(args).toContain('--ignore-user-config');
    expect(args).toContain('--ignore-rules');
    const rules = args.find((a) => a.startsWith('permissions.novel_engine.filesystem='))!;
    expect(rules).toContain(`${JSON.stringify(booksDir)}="write"`);
    expect(rules).toContain('"/data/series"="write"');
    expect(rules).toContain('"/data/author-profile.md"="write"');
    expect(rules).toContain(`${JSON.stringify(path.join(bookDir, 'drafts'))}="read"`);

    await finishCleanly(promise);
  });

  it('spawns Codex with an allow-listed environment, not the app\'s', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-keep');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'aws-secret');
    vi.stubEnv('GITHUB_TOKEN', 'gh-token');

    const promise = send();
    await fake.waitForChild();

    const env = fake.lastCall().options.env as NodeJS.ProcessEnv;
    expect(env.OPENAI_API_KEY).toBe('sk-keep');
    expect(env.AWS_SECRET_ACCESS_KEY).toBeUndefined();
    expect(env.GITHUB_TOKEN).toBeUndefined();
    expect(env.GIT_DIR).toContain('no-repository.git');

    await finishCleanly(promise);
    vi.unstubAllEnvs();
  });

  it('run without a book targets the books root and still protects every book\'s paths', async () => {
    const promise = send({ bookSlug: undefined, conversationId: 'conv-2' });
    await fake.waitForChild();

    const { args, options } = fake.lastCall();
    expect(options.cwd).toBe(booksDir);
    const rules = args.find((a) => a.startsWith('permissions.novel_engine.filesystem='))!;
    expect(rules).toContain(`${JSON.stringify(path.join(bookDir, 'drafts'))}="read"`);
    expect(rules).toContain(`${JSON.stringify(path.join(bookDir, 'pipeline-log.jsonl'))}="read"`);

    await finishCleanly(promise);
  });

  it('an explicit workingDir wins over the bookSlug-derived path', async () => {
    const customDir = path.join(booksDir, 'custom');
    await mkdir(customDir);

    const promise = send({ workingDir: customDir });
    await fake.waitForChild();

    const { args, options } = fake.lastCall();
    expect(options.cwd).toBe(customDir);
    expect(args.join(' ')).toContain(`--cd ${customDir}`);

    await finishCleanly(promise);
  });

  it('refuses a working directory outside the books folder', async () => {
    await expect(send({ workingDir: path.dirname(booksDir) })).rejects.toThrow(/outside the books folder/);
    expect(fake.children.length).toBe(0);
  });

  it('refuses a book slug that is not a single folder name', async () => {
    for (const bookSlug of ['../escape', 'a/b', '..']) {
      await expect(send({ bookSlug })).rejects.toThrow(/Invalid book slug/);
    }
    expect(fake.children.length).toBe(0);
  });

  it('refuses a Codex CLI that cannot ignore user config, instead of running it with a wider sandbox', async () => {
    wireExecFile('--add-dir <dir>  add a writable directory');

    await expect(send()).rejects.toThrow(/too old to run agents safely/);

    expect(fake.children.length).toBe(0);
    expect(events).toContainEqual({ type: 'error', message: expect.stringContaining('too old') });
  });

  it('refuses a Codex CLI older than the version the permissions profile was checked on, even with the flags', async () => {
    wireExecFile(HARDENED_HELP, 'codex-cli 0.176.9');

    await expect(send()).rejects.toThrow(/too old to run agents safely.*0\.177\.4/);

    expect(fake.children.length).toBe(0);
    expect(events).toContainEqual({ type: 'error', message: expect.stringContaining('0.177.4') });
  });

  it('accepts a newer Codex CLI', async () => {
    wireExecFile(HARDENED_HELP, 'codex-cli 0.200.0');
    const promise = send();
    await fake.waitForChild();
    await finishCleanly(promise);
  });

  it('refuses a Codex CLI whose version it cannot read', async () => {
    wireExecFile(HARDENED_HELP, 'codex-cli (dev build)');

    await expect(send()).rejects.toThrow(/Couldn't read this Codex CLI's version/);
    expect(fake.children.length).toBe(0);
  });

  it('protects the run log and drafts of the other books too, not only the run\'s own', async () => {
    const otherBook = path.join(booksDir, 'other-book');
    await mkdir(otherBook, { recursive: true });
    const promise = send();
    await fake.waitForChild();

    const rules = fake.lastCall().args.find((a) => a.startsWith('permissions.novel_engine.filesystem='))!;
    for (const name of ['drafts', 'pipeline-log.jsonl', '.git']) {
      expect(rules).toContain(`${JSON.stringify(path.join(otherBook, name))}="read"`);
      expect(rules).toContain(`${JSON.stringify(path.join(bookDir, name))}="read"`);
    }
    await finishCleanly(promise);
  });

  it('reports Codex as not installed when no executable is found', async () => {
    client = new CodexCliClient(
      booksDir,
      { persistStreamEventBatch: vi.fn() } as unknown as IDatabaseService,
      { findExecutable: () => undefined },
    );

    await expect(send()).rejects.toThrow(/Codex CLI not found/);
    expect(fake.children.length).toBe(0);
  });

  it('rejects before spawning when the working directory does not exist', async () => {
    await expect(send({ bookSlug: 'ghost-book' })).rejects.toThrow(/working directory does not exist/);

    expect(fake.children.length).toBe(0);
    expect(events).toContainEqual({
      type: 'error',
      message: expect.stringContaining('does not exist'),
    });
  });

  it('delivers the SYSTEM + CONVERSATION prompt via stdin', async () => {
    const promise = send({
      messages: [
        { role: 'user', content: 'First ask' },
        { role: 'assistant', content: 'Prior answer' },
        { role: 'user', content: 'Second ask' },
      ],
    });
    const child = await fake.waitForChild();

    expect(child.stdin.written).toContain('SYSTEM:\nYou are Verity.');
    expect(child.stdin.written).toContain(
      'CONVERSATION:\nUser: First ask\n\nAssistant: Prior answer\n\nUser: Second ask'
    );
    expect(child.stdin.writableEnded).toBe(true);

    await finishCleanly(promise);
  });
});
