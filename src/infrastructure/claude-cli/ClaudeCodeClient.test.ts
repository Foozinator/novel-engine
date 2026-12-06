import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IDatabaseService } from '@domain/interfaces';
import type { StreamEvent } from '@domain/types';
import { makeFakeSpawn, type FakeSpawn } from '../../test/fakeProcess';
import {
  assistantText,
  assistantThinking,
  assistantToolUse,
  initEvent,
  ndjson,
  resultEvent,
  toolResult,
} from '../../test/fixtures/claude-ndjson';

// ClaudeCodeClient imports spawn/execFile from bare 'child_process' and
// promisifies execFile at module load — both need hoisted mock plumbing.
const holder = vi.hoisted(() => ({
  spawn: undefined as ((...args: unknown[]) => unknown) | undefined,
  execFile: undefined as
    | ((cmd: string, args: string[]) => Promise<{ stdout: string; stderr: string }>)
    | undefined,
}));

vi.mock('child_process', async () => {
  const { promisify } = await import('node:util');
  const execFile = Object.assign(
    () => undefined,
    { [promisify.custom]: (cmd: string, args: string[]) => holder.execFile?.(cmd, args) }
  );
  return {
    spawn: (...args: unknown[]) => holder.spawn?.(...args),
    execFile,
  };
});

// The lookup checks the disk on Windows, and CI has no `claude` there. Its own tests are in agentRun.test.ts.
vi.mock('./agentRun', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./agentRun')>()),
  resolveExecutable: (name: string) => name,
}));

import { ClaudeCodeClient, extractRunCostUsd } from './ClaudeCodeClient';

const BOOKS_DIR = '/fake/books';

let fake: FakeSpawn;
let persistBatch: ReturnType<typeof vi.fn>;
let client: ClaudeCodeClient;
let events: StreamEvent[];

function makeClient(): ClaudeCodeClient {
  persistBatch = vi.fn();
  const db = { persistStreamEventBatch: persistBatch } as unknown as IDatabaseService;
  return new ClaudeCodeClient(BOOKS_DIR, db);
}

type SendOverrides = Partial<Parameters<ClaudeCodeClient['sendMessage']>[0]>;

function send(overrides: SendOverrides = {}): Promise<void> {
  return client.sendMessage({
    model: 'claude-opus-4-20250514',
    systemPrompt: 'You are a test agent.',
    messages: [{ role: 'user', content: 'Write chapter one.' }],
    maxTokens: 8192,
    conversationId: 'conv-1',
    bookSlug: 'my-book',
    onEvent: (e) => events.push(e),
    ...overrides,
  });
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  fake = makeFakeSpawn();
  holder.spawn = fake.spawnMock as unknown as (...args: unknown[]) => unknown;
  holder.execFile = undefined;
  client = makeClient();
  events = [];
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('sendMessage — happy path', () => {
  it('translates the CLI event stream into StreamEvents and resolves', async () => {
    const promise = send();
    const child = await fake.waitForChild();

    child.pushStdout(
      ndjson([
        initEvent,
        assistantThinking('Let me plan the chapter opening carefully.'),
        assistantText('Here is the chapter.'),
        assistantToolUse('tool-1', 'Write', 'chapters/01-opening/draft.md'),
        toolResult('tool-1', { filePath: 'chapters/01-opening/draft.md' }),
        resultEvent({ result: 'Chapter written.', inputTokens: 100, outputTokens: 50 }),
      ])
    );
    child.exit(0);
    await promise;

    const types = events.map((e) => e.type);
    expect(types).toEqual([
      'blockStart', // thinking
      'progressStage', // thinking
      'thinkingDelta',
      'blockEnd',
      'thinkingSummary',
      'blockStart', // text
      'textDelta',
      'blockEnd',
      'toolUse', // started
      'progressStage', // drafting
      'toolUse', // complete
      'toolDuration',
      'progressStage', // editing (Write to an already-touched path)
      'progressStage', // complete
      'done',
      'filesChanged', // emitted in the close handler, after done
    ]);

    const done = events.find((e) => e.type === 'done');
    expect(done).toMatchObject({
      inputTokens: 100,
      outputTokens: 50,
      thinkingTokens: 0, // thinking buffer reset at blockEnd
      filesTouched: { 'chapters/01-opening/draft.md': 1 },
    });

    const filesChanged = events.find((e) => e.type === 'filesChanged');
    expect(filesChanged).toMatchObject({ paths: ['chapters/01-opening/draft.md'] });

    const summary = events.find((e) => e.type === 'thinkingSummary');
    expect(summary).toMatchObject({
      summary: { text: 'Let me plan the chapter opening carefully.' },
    });
  });

  it('reports the model an alias resolved to from the init event, once, and on done', async () => {
    const promise = send({ model: 'opus' });
    const child = await fake.waitForChild();

    child.pushStdout(
      ndjson([
        { ...initEvent, model: 'claude-opus-5-5' },
        { ...initEvent, model: 'claude-opus-5-5' }, // repeated init must not re-emit
        assistantText('Hi.'),
        resultEvent({ result: 'Hi.', inputTokens: 1, outputTokens: 1 }),
      ])
    );
    child.exit(0);
    await promise;

    expect(events.filter((e) => e.type === 'modelResolved')).toEqual([
      { type: 'modelResolved', model: 'claude-opus-5-5' },
    ]);
    expect(events.find((e) => e.type === 'done')).toMatchObject({ model: 'claude-opus-5-5' });
  });

  it('reports the CLI session ID from the init event', async () => {
    const id = '75ec574a-73de-429a-9e73-facdeba6f9ae';
    const promise = send();
    const child = await fake.waitForChild();
    child.pushStdout(ndjson([{ ...initEvent, session_id: id }, resultEvent({ result: 'ok' })]));
    child.exit(0);
    await promise;

    expect(events.filter((e) => e.type === 'cliSession')).toEqual([{ type: 'cliSession', sessionId: id }]);
  });

  it('leaves done.model unset when the init event names no model', async () => {
    const promise = send();
    const child = await fake.waitForChild();
    child.pushStdout(ndjson([initEvent, resultEvent({ result: 'ok' })]));
    child.exit(0);
    await promise;

    expect(events.some((e) => e.type === 'modelResolved')).toBe(false);
    expect(events.find((e) => e.type === 'done')).not.toHaveProperty('model');
  });

  it('separates multiple assistant text turns with a paragraph break', async () => {
    const promise = send();
    const child = await fake.waitForChild();

    child.pushStdout(ndjson([assistantText('First turn.'), assistantText('Second turn.')]));
    child.exit(0);
    await promise;

    const texts = events.filter((e) => e.type === 'textDelta').map((e) => e.text);
    expect(texts).toEqual(['First turn.', '\n\n', 'Second turn.']);
  });

  it('falls back to the result text when no text deltas were streamed', async () => {
    const promise = send();
    const child = await fake.waitForChild();

    child.pushStdout(ndjson([resultEvent({ result: 'Full result text.', inputTokens: 1, outputTokens: 2 })]));
    child.exit(0);
    await promise;

    const texts = events.filter((e) => e.type === 'textDelta').map((e) => e.text);
    expect(texts).toEqual(['Full result text.']);
  });
});

describe('sendMessage — usage and cost', () => {
  const RESUME_ID = '75ec574a-73de-429a-9e73-facdeba6f9ae';

  it('reports cache reads/writes and this run\'s CLI-reported cost on done', async () => {
    const promise = send();
    const child = await fake.waitForChild();
    child.pushStdout(
      ndjson([
        resultEvent({
          inputTokens: 2,
          outputTokens: 4,
          cacheReadTokens: 21832,
          cacheWriteTokens: 15832,
          totalCostUsd: 0.0034,
          runCostByModel: { 'claude-haiku-5-5': 0.003, 'claude-opus-5-5': 0.0004 },
        }),
      ])
    );
    child.exit(0);
    await promise;

    const done = events.find((e) => e.type === 'done');
    expect(done).toMatchObject({
      inputTokens: 2,
      outputTokens: 4,
      cacheReadTokens: 21832,
      cacheWriteTokens: 15832,
    });
    expect((done as { costUsd?: number }).costUsd).toBeCloseTo(0.0034, 10);
  });

  it('reports zero cache tokens and no cost when the CLI sends neither', async () => {
    const promise = send();
    const child = await fake.waitForChild();
    child.pushStdout(ndjson([resultEvent({ inputTokens: 10, outputTokens: 5 })]));
    child.exit(0);
    await promise;

    const done = events.find((e) => e.type === 'done');
    expect(done).toMatchObject({ cacheReadTokens: 0, cacheWriteTokens: 0 });
    expect(done).not.toHaveProperty('costUsd');
  });

  it('on a --resume run, uses the per-run cost, not the cumulative session total', async () => {
    const promise = send({ resumeCliSessionId: RESUME_ID });
    const child = await fake.waitForChild();
    child.pushStdout(
      ndjson([resultEvent({ totalCostUsd: 0.0063, runCostByModel: { 'claude-haiku-5-5': 0.0029 } })])
    );
    child.exit(0);
    await promise;

    expect(events.find((e) => e.type === 'done')).toMatchObject({ costUsd: 0.0029 });
  });

  it('on a --resume run with no per-run cost, reports no cost rather than the session total', async () => {
    const promise = send({ resumeCliSessionId: RESUME_ID });
    const child = await fake.waitForChild();
    child.pushStdout(ndjson([resultEvent({ totalCostUsd: 0.0063 })]));
    child.exit(0);
    await promise;

    expect(events.find((e) => e.type === 'done')).not.toHaveProperty('costUsd');
  });

  it('carries the exhausted attempt\'s usage on a max-turns error', async () => {
    const promise = send();
    const child = await fake.waitForChild();
    child.pushStdout(
      ndjson([
        resultEvent({
          subtype: 'error_max_turns',
          isError: true,
          inputTokens: 40,
          outputTokens: 900,
          cacheReadTokens: 500000,
          cacheWriteTokens: 30000,
          runCostByModel: { 'claude-opus-5-5': 1.25 },
        }),
      ])
    );
    child.exit(1);
    await expect(promise).rejects.toThrow();

    expect(events.find((e) => e.type === 'error')).toMatchObject({
      isMaxTurns: true,
      usage: { inputTokens: 40, outputTokens: 900, cacheReadTokens: 500000, cacheWriteTokens: 30000, costUsd: 1.25 },
    });
  });
});

describe('extractRunCostUsd', () => {
  it('sums model_usage_since_last_result costs across models', () => {
    expect(
      extractRunCostUsd(
        { total_cost_usd: 9, model_usage_since_last_result: { a: { costUSD: 0.5 }, b: { costUSD: 0.25 } } },
        true,
      ),
    ).toBe(0.75);
  });

  it('falls back to total_cost_usd on a fresh run only', () => {
    expect(extractRunCostUsd({ total_cost_usd: 0.4 }, false)).toBe(0.4);
    expect(extractRunCostUsd({ total_cost_usd: 0.4 }, true)).toBeUndefined();
  });

  it('ignores malformed cost fields', () => {
    expect(extractRunCostUsd({ model_usage_since_last_result: { a: { costUSD: 'x' } } }, false)).toBeUndefined();
    expect(extractRunCostUsd({ model_usage_since_last_result: { a: null }, total_cost_usd: 0.2 }, false)).toBe(0.2);
    expect(extractRunCostUsd({ total_cost_usd: Number.NaN }, false)).toBeUndefined();
  });
});

describe('sendMessage — spawn contract', () => {
  it('assembles CLI args and delivers the prompt via stdin, not argv', async () => {
    const promise = send({
      maxTurns: 12,
      messages: [
        { role: 'user', content: 'First ask' },
        { role: 'assistant', content: 'First answer' },
        { role: 'user', content: 'Second ask' },
      ],
    });
    const child = await fake.waitForChild();

    const { command, args, options } = fake.lastCall();
    expect(command).toBe('claude');
    expect(args).toContain('--print');
    expect(args.join(' ')).toContain('--output-format stream-json');
    expect(args.join(' ')).toContain('--model claude-opus-4-20250514');
    expect(args.join(' ')).toContain('--max-turns 12');
    expect(args).toContain('--system-prompt-file');
    expect(args.join(' ')).toContain(`--add-dir ${BOOKS_DIR}`);
    expect(args).not.toContain('--effort'); // no thinking budget requested
    expect(options.cwd).toBe(path.join(BOOKS_DIR, 'my-book'));

    // Prompt goes through stdin as a Human/Assistant transcript
    expect(child.stdin.written).toBe('Human: First ask\n\nAssistant: First answer\n\nHuman: Second ask');
    expect(child.stdin.writableEnded).toBe(true);
    expect(args.join(' ')).not.toContain('Second ask');

    child.exit(0);
    await promise;
  });

  it('defaults the working directory to the books folder and keeps @ as plain text', async () => {
    const promise = send({ bookSlug: undefined });
    const child = await fake.waitForChild();
    const { options } = fake.lastCall();
    expect(options.cwd).toBe(BOOKS_DIR);
    expect((options.env as NodeJS.ProcessEnv).CLAUDE_CODE_DISABLE_FILE_MENTIONS).toBe('1');
    child.exit(0);
    await promise;
  });

  it.each(['/fake', '/fake/books/../elsewhere', '/fake/books-2'])('refuses the working directory %s', async (workingDir) => {
    await send({ workingDir });
    expect(fake.spawnMock).not.toHaveBeenCalled();
    expect(events).toEqual([{ type: 'error', message: `Working directory is outside the books folder: ${workingDir}` }]);
  });

  it('adds --effort high when a thinking budget is set and prefers workingDir over bookSlug', async () => {
    const promise = send({ thinkingBudget: 8000, workingDir: path.join(BOOKS_DIR, 'explicit') });
    await fake.waitForChild();

    const { args, options } = fake.lastCall();
    expect(args.join(' ')).toContain('--effort high');
    expect(options.cwd).toBe(path.join(BOOKS_DIR, 'explicit'));

    fake.lastChild().exit(0);
    await promise;
  });

  it('continues a CLI session with --resume and sends only the new message', async () => {
    const id = '75ec574a-73de-429a-9e73-facdeba6f9ae';
    const promise = send({
      resumeCliSessionId: id,
      messages: [{ role: 'user', content: 'Continue where you left off.' }],
    });
    const child = await fake.waitForChild();

    const { args } = fake.lastCall();
    expect(args.join(' ')).toContain(`--resume ${id}`);
    expect(args).toContain('--system-prompt-file');
    expect(child.stdin.written).toBe('Continue where you left off.');

    child.exit(0);
    await promise;
  });

  it('refuses a resume ID that is not a CLI session UUID', async () => {
    await send({ resumeCliSessionId: '--dangerously-skip-permissions' });

    expect(fake.children.length).toBe(0);
    expect(events).toEqual([
      { type: 'error', message: expect.stringContaining('Invalid CLI session ID') },
    ]);
  });

  it('scopes file tools to the books dir, offers no shell, and loads no settings sources', async () => {
    const promise = send();
    await fake.waitForChild();

    const { args } = fake.lastCall();
    const allowed = args[args.indexOf('--allowedTools') + 1].split(',');
    expect(allowed).toEqual(expect.arrayContaining([
      'Read(//fake/books/**)', 'Write(//fake/books/**)', 'Edit(//fake/books/**)', 'WebFetch',
    ]));
    expect(allowed).not.toContain('Read');
    expect(allowed).not.toContain('Write');
    expect(allowed).not.toContain('Edit');
    expect(allowed.join(',')).not.toMatch(/Bash|PowerShell|mcp__/);
    expect(args[args.indexOf('--setting-sources') + 1]).toBe('');
    expect(args).toEqual(expect.arrayContaining(['--strict-mcp-config', '--disable-slash-commands']));
    expect(args).not.toContain('--mcp-config');

    const tools = args[args.indexOf('--tools') + 1].split(',');
    expect(tools).toEqual(expect.arrayContaining(['Read', 'Write', 'Edit', 'WebFetch']));
    for (const name of ['Bash', 'PowerShell', 'Monitor', 'Skill']) expect(tools).not.toContain(name);

    const settings = JSON.parse(await readFile(args[args.indexOf('--settings') + 1], 'utf-8'));
    expect(settings.autoMemoryEnabled).toBe(false);
    expect(settings.env.CLAUDE_CODE_DISABLE_FILE_MENTIONS).toBe('1');
    expect(settings.permissions.deny).toContain('Edit(//fake/books/**/[Hh][Ee][Aa][Dd])');

    const env = fake.lastCall().options.env as NodeJS.ProcessEnv;
    expect(env.ENABLE_CLAUDEAI_MCP_SERVERS).toBe('false');
    expect(env.CLAUDE_CODE_DISABLE_AUTO_MEMORY).toBe('1');
    expect(env.GIT_DIR).toMatch(/no-repository\.git$/);

    // The system prompt file tells the model the same limits
    const promptFile = args[args.indexOf('--system-prompt-file') + 1];
    const written = await readFile(promptFile, 'utf-8');
    expect(written.startsWith('You are a test agent.')).toBe(true);
    expect(written).toContain('There is no shell');
    expect(written).toContain('cannot rename or delete');

    fake.lastChild().exit(0);
    await promise;
  });

  it('gives a run on a book the book tools, and closes them when the CLI exits', async () => {
    const db = { persistStreamEventBatch: vi.fn() } as unknown as IDatabaseService;
    client = new ClaudeCodeClient(BOOKS_DIR, db, { trashDir: '/fake/data/trash' });
    const promise = send();
    const child = await fake.waitForChild();

    const { args } = fake.lastCall();
    expect(args[args.indexOf('--allowedTools') + 1]).toContain('mcp__book__move');
    const config = JSON.parse(await readFile(args[args.indexOf('--mcp-config') + 1], 'utf-8'));
    const { url, headers } = config.mcpServers.book;
    expect(args.join(' ')).not.toContain(headers.Authorization.slice(7)); // the token stays out of argv
    const ping = (): Promise<Response> =>
      fetch(url, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) });
    expect((await ping()).status).toBe(200);

    child.exit(0);
    await promise;
    await expect(ping()).rejects.toThrow();
  });

  it.each([{ bookSlug: undefined }, { workingDir: `${BOOKS_DIR}/_pitches` }])('gives no book tools without a book (%o)', async (overrides) => {
    const db = { persistStreamEventBatch: vi.fn() } as unknown as IDatabaseService;
    client = new ClaudeCodeClient(BOOKS_DIR, db, { trashDir: '/fake/data/trash' });
    const promise = send(overrides);
    const child = await fake.waitForChild();
    expect(fake.lastCall().args).not.toContain('--mcp-config');
    child.exit(0);
    await promise;
  });

  it('never sends a lone message that the CLI would read as a slash command', async () => {
    const promise = send({ messages: [{ role: 'user', content: '\n /security-review\nRevise chapter two.' }] });
    const child = await fake.waitForChild();
    expect(child.stdin.written).toBe('Human: \n /security-review\nRevise chapter two.');
    child.exit(0);
    await promise;
  });

  it('rejects oversized system prompts before spawning', async () => {
    await send({ systemPrompt: 'x'.repeat(500_001) });

    expect(fake.children.length).toBe(0);
    expect(events).toEqual([
      { type: 'error', message: expect.stringContaining('System prompt exceeds 500KB limit') },
    ]);
  });

  it('adds extra tool scopes and drops WebFetch when the setting is off', async () => {
    const db = { persistStreamEventBatch: vi.fn() } as unknown as IDatabaseService;
    client = new ClaudeCodeClient(BOOKS_DIR, db, {
      extraToolScopes: ['/fake/data/series/**', '/fake/data/author-profile.md'],
      loadSettings: async () => ({ allowWebFetch: false }),
    });
    const promise = send();
    await fake.waitForChild();

    const { args } = fake.lastCall();
    const allowed = args[args.indexOf('--allowedTools') + 1].split(',');
    expect(allowed).toEqual(expect.arrayContaining([
      'Read(//fake/data/series/**)', 'Edit(//fake/data/series/**)', 'Write(//fake/data/author-profile.md)',
    ]));
    expect(allowed).not.toContain('WebFetch');
    expect(args[args.indexOf('--tools') + 1]).not.toContain('WebFetch');
    expect(allowed).toContain('WebSearch');

    const written = await readFile(args[args.indexOf('--system-prompt-file') + 1], 'utf-8');
    expect(written).toContain('WebFetch is turned off');

    fake.lastChild().exit(0);
    await promise;
  });

  it('writes the system prompt into a private temp directory', async () => {
    const promise = send();
    await fake.waitForChild();

    const promptFile = fake.lastCall().args[fake.lastCall().args.indexOf('--system-prompt-file') + 1];
    expect(path.basename(path.dirname(promptFile))).toMatch(/^novel-engine-sysprompt-/);
    if (process.platform !== 'win32') {
      const { stat } = await import('node:fs/promises');
      expect((await stat(promptFile)).mode & 0o777).toBe(0o600);
      expect((await stat(path.dirname(promptFile))).mode & 0o777).toBe(0o700);
    }

    fake.lastChild().exit(0);
    await promise;
  });

  it('refuses a book slug that is not a single folder name', async () => {
    for (const bookSlug of ['../elsewhere', '/etc', 'a/b']) {
      events = [];
      await send({ bookSlug });
      expect(events, bookSlug).toEqual([
        { type: 'error', message: expect.stringContaining('Invalid book slug') },
      ]);
    }
    expect(fake.children.length).toBe(0);
  });
});

describe('sendMessage — stream parsing edges', () => {
  it('reassembles a JSON object split across stdout chunks', async () => {
    const promise = send();
    const child = await fake.waitForChild();

    const line = JSON.stringify(assistantText('split across chunks'));
    child.pushStdout(line.slice(0, 20));
    child.pushStdout(line.slice(20) + '\n');
    child.exit(0);
    await promise;

    const texts = events.filter((e) => e.type === 'textDelta').map((e) => e.text);
    expect(texts).toEqual(['split across chunks']);
  });

  it('parses a final line left in the buffer without a trailing newline', async () => {
    const promise = send();
    const child = await fake.waitForChild();

    child.pushStdout(JSON.stringify(resultEvent({ inputTokens: 7, outputTokens: 3 }))); // no \n
    child.exit(0);
    await promise;

    expect(events.find((e) => e.type === 'done')).toMatchObject({ inputTokens: 7, outputTokens: 3 });
  });

  it('skips malformed NDJSON lines without emitting errors', async () => {
    const promise = send();
    const child = await fake.waitForChild();

    child.pushStdout('this is not json\n' + ndjson([assistantText('still works')]));
    child.exit(0);
    await promise;

    expect(events.some((e) => e.type === 'error')).toBe(false);
    expect(events.filter((e) => e.type === 'textDelta').length).toBe(1);
  });

  it('emits a synthetic done when the CLI exits 0 without a result event', async () => {
    const promise = send();
    const child = await fake.waitForChild();

    child.pushStdout(ndjson([assistantText('partial output')]));
    child.exit(0);
    await promise;

    expect(events.find((e) => e.type === 'done')).toMatchObject({
      inputTokens: 0,
      outputTokens: 0,
      filesTouched: {},
    });
  });
});

describe('sendMessage — failure paths', () => {
  it('maps spawn ENOENT to the install-instructions error and rejects', async () => {
    const promise = send();
    const child = await fake.waitForChild();

    child.fail(Object.assign(new Error('spawn claude ENOENT'), { code: 'ENOENT' }));

    await expect(promise).rejects.toThrow(/Claude Code CLI not found/);
    expect(events).toContainEqual({
      type: 'error',
      message: expect.stringContaining('Claude Code CLI not found'),
    });
  });

  it('rejects with stderr output on nonzero exit', async () => {
    const promise = send();
    const child = await fake.waitForChild();

    child.pushStderr('boom: invalid flag');
    child.exit(2);

    await expect(promise).rejects.toThrow('boom: invalid flag');
    expect(events).toContainEqual({ type: 'error', message: 'boom: invalid flag' });
  });

  it('an error result (e.g. error_max_turns) emits one rich error and suppresses the generic close error', async () => {
    const promise = send();
    const child = await fake.waitForChild();

    child.pushStdout(
      ndjson([resultEvent({ subtype: 'error_max_turns', isError: true, result: 'Ran out of turns' })])
    );
    child.exit(1);

    await expect(promise).rejects.toThrow();
    const errors = events.filter((e) => e.type === 'error');
    expect(errors.length).toBe(1);
    expect(errors[0].message).toContain('error_max_turns');
    expect(errors[0].message).toContain('Ran out of turns');
    expect(errors[0]).toMatchObject({ type: 'error', isMaxTurns: true });
    expect(events.some((e) => e.type === 'done')).toBe(false);
  });

  it('a non-max-turns error result does not set isMaxTurns', async () => {
    const promise = send();
    const child = await fake.waitForChild();

    child.pushStdout(
      ndjson([resultEvent({ subtype: 'error_during_execution', isError: true, result: 'Something broke' })])
    );
    child.exit(1);

    await expect(promise).rejects.toThrow();
    const errors = events.filter((e) => e.type === 'error');
    expect(errors.length).toBe(1);
    expect(errors[0]).toMatchObject({ type: 'error', isMaxTurns: false });
  });

  it('an is_error result with subtype "success" omits the misleading "(success)" label', async () => {
    const promise = send();
    const child = await fake.waitForChild();

    const apiError =
      "API Error: 400 Claude Code 2.1.220 does not support this model; version 2.1.280 or newer is required.";
    child.pushStdout(ndjson([resultEvent({ subtype: 'success', isError: true, result: apiError })]));
    child.exit(1);

    await expect(promise).rejects.toThrow();
    const errors = events.filter((e) => e.type === 'error');
    expect(errors.length).toBe(1);
    expect(errors[0].message).toBe(`Claude CLI run failed: ${apiError}`);
    expect(errors[0].message).not.toContain('(success)');
  });

  it('a failed tool result never counts as a touched file', async () => {
    const promise = send();
    const child = await fake.waitForChild();

    child.pushStdout(
      ndjson([
        assistantToolUse('t1', 'Write', 'chapters/01/draft.md'),
        toolResult('t1', { filePath: 'chapters/01/draft.md', isError: true }),
        resultEvent({}),
      ])
    );
    child.exit(0);
    await promise;

    const done = events.find((e) => e.type === 'done');
    expect(done).toMatchObject({ filesTouched: {} });
    expect(events.some((e) => e.type === 'filesChanged')).toBe(false);
  });
});

describe('process lifecycle', () => {
  it('tracks active processes per conversation and book', async () => {
    const promise = send();
    const child = await fake.waitForChild();

    expect(client.hasActiveProcesses()).toBe(true);
    expect(client.hasActiveProcessesForBook('my-book')).toBe(true);
    expect(client.hasActiveProcessesForBook('other-book')).toBe(false);

    child.exit(0);
    await promise;

    expect(client.hasActiveProcesses()).toBe(false);
    expect(client.hasActiveProcessesForBook('my-book')).toBe(false);
  });

  it('abortStream sends SIGTERM and is a no-op for unknown conversations', async () => {
    const promise = send();
    const child = await fake.waitForChild();

    client.abortStream('conv-1');
    expect(child.killSignals).toEqual(['SIGTERM']);
    expect(client.hasActiveProcesses()).toBe(false);

    client.abortStream('conv-1'); // second abort: process already removed
    expect(child.killSignals).toEqual(['SIGTERM']);

    child.exit(1);
    await expect(promise).rejects.toThrow();
  });

  it('persists stream events in batches, flushing on done', async () => {
    const promise = send();
    const child = await fake.waitForChild();

    child.pushStdout(ndjson([assistantText('text'), resultEvent({})]));
    child.exit(0);
    await promise;

    expect(persistBatch).toHaveBeenCalled();
    const persisted = persistBatch.mock.calls.flatMap((c) => c[0] as { eventType: string; sessionId: string; sequenceNumber: number }[]);
    expect(persisted.some((r) => r.eventType === 'done')).toBe(true);
    expect(persisted.map((r) => r.sequenceNumber)).toEqual(persisted.map((_, i) => i));
  });
});

describe('isAvailable', () => {
  it('returns true when the CLI answers --version, and caches the result', async () => {
    holder.execFile = vi.fn().mockResolvedValue({ stdout: '2.1.0', stderr: '' });
    expect(await client.isAvailable()).toBe(true);

    holder.execFile = vi.fn().mockRejectedValue(new Error('gone'));
    expect(await client.isAvailable()).toBe(true); // cached

    client.invalidateAvailabilityCache();
    expect(await client.isAvailable()).toBe(false); // re-checked
  });
});
