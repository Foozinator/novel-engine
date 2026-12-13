/**
 * Failed, refused and subagent tool calls (#144). The fixtures are real Claude
 * CLI 2.1.318 transcripts of a throwaway book, with paths rewritten and
 * thinking blocks and ids of the session removed.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IDatabaseService } from '@domain/interfaces';
import type { RunToolReport, StreamEvent, ToolUseInfo } from '@domain/types';
import { EMPTY_TOOL_REPORT, addToolToReport, formatToolSummary } from '@domain/toolReport';
import { makeFakeSpawn, type FakeSpawn } from '../../test/fakeProcess';

const holder = vi.hoisted(() => ({
  spawn: undefined as ((...args: unknown[]) => unknown) | undefined,
}));

vi.mock('child_process', async () => {
  const { promisify } = await import('node:util');
  const execFile = Object.assign(() => undefined, { [promisify.custom]: () => undefined });
  return { spawn: (...args: unknown[]) => holder.spawn?.(...args), execFile };
});

vi.mock('./agentRun', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./agentRun')>()),
  resolveExecutable: (name: string) => name,
}));

import { ClaudeCodeClient } from './ClaudeCodeClient';

let fake: FakeSpawn;

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  fake = makeFakeSpawn();
  holder.spawn = fake.spawnMock as unknown as (...args: unknown[]) => unknown;
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function replayLines(lines: string): Promise<StreamEvent[]> {
  const db = { persistStreamEventBatch: vi.fn() } as unknown as IDatabaseService;
  const client = new ClaudeCodeClient('/books', db);
  const events: StreamEvent[] = [];
  const done = client.sendMessage({
    model: 'haiku',
    systemPrompt: 'test',
    messages: [{ role: 'user', content: 'go' }],
    maxTokens: 100,
    conversationId: 'conv-1',
    bookSlug: 'throwaway',
    onEvent: (e) => events.push(e),
  });
  await vi.waitFor(() => expect(fake.spawnMock).toHaveBeenCalled());
  const child = fake.lastChild();
  child.stdout.emit('data', Buffer.from(lines));
  child.emit('close', 0);
  await done;
  return events;
}

async function replay(fixture: string): Promise<StreamEvent[]> {
  return replayLines(await readFile(path.join(__dirname, '../../test/fixtures', fixture), 'utf-8'));
}

const tools = (events: StreamEvent[]): ToolUseInfo[] =>
  events.flatMap((e) => (e.type === 'toolUse' ? [e.tool] : []));

const report = (events: StreamEvent[]): RunToolReport => tools(events).reduce(addToolToReport, EMPTY_TOOL_REPORT);

const responseText = (events: StreamEvent[]): string =>
  events.map((e) => (e.type === 'textDelta' ? e.text : '')).join('');

describe('failed and refused calls', () => {
  it('reports a failed Edit with its error text and no written file', async () => {
    const events = await replay('failed-calls.jsonl');
    const edit = tools(events).find((t) => t.toolName === 'Edit' && t.status !== 'started');

    expect(edit).toMatchObject({ status: 'error', filePath: '/books/throwaway/chapters/01-a/draft.md' });
    expect(edit?.error).toBe('String to replace not found in file.\nString: purple elephant');
    expect(edit?.refused).toBeUndefined();
    const done = events.find((e) => e.type === 'done');
    expect(done?.type === 'done' && done.filesTouched).toEqual({});
  });

  it('marks permission denials as refused and counts them apart from failures', async () => {
    const result = report(await replay('failed-calls.jsonl'));

    expect(result.failures.map((f) => [f.toolName, f.refused, f.target])).toEqual([
      ['Edit', false, '/books/throwaway/chapters/01-a/draft.md'],
      ['Read', true, '/outside/outside.txt'],
      ['Write', true, '/outside/nope.txt'],
      ['Write', true, '/outside/nope2.txt'],
    ]);
    expect(formatToolSummary(result)).toBe('1 tool call failed, 3 refused.');
  });

  it('reads permission_denials when no live denial event came first', async () => {
    const lines = JSON.stringify({
      type: 'result',
      subtype: 'success',
      is_error: false,
      permission_denials: [{ tool_name: 'Bash', tool_use_id: 't1', tool_input: { command: 'sed -i s/a/b/ x' } }],
    });
    const events = await replayLines(`${lines}\n`);

    expect(tools(events)).toEqual([
      { toolName: 'Bash', toolId: 't1', status: 'error', refused: true, target: 'sed -i s/a/b/ x' },
    ]);
    expect(events.findIndex((e) => e.type === 'toolUse')).toBeLessThan(events.findIndex((e) => e.type === 'done'));
  });
});

describe('subagents', () => {
  it('ties nested calls and their failures to the Agent call', async () => {
    const events = await replay('subagent-failures.jsonl');
    const agentId = tools(events).find((t) => t.toolName === 'Agent')!.toolId;
    const result = report(events);

    expect(result.subagents).toEqual([{ toolId: agentId, label: 'Edit draft and read outside file', outcome: 'completed' }]);
    expect(result.failures.map((f) => [f.toolName, f.refused, f.parentToolId])).toEqual([
      ['Edit', false, agentId],
      ['Read', true, agentId],
    ]);
  });

  it('keeps the subagent\'s own text out of the reply', async () => {
    const events = await replay('subagent-failures.jsonl');

    expect(responseText(events)).toContain('Done. The subagent reported');
    expect(responseText(events)).not.toContain('Here is what happened on each step');
  });

  it('marks a subagent that hit its turn limit, though the CLI calls it completed', async () => {
    const result = report(await replay('subagent-turn-limit.jsonl'));

    expect(result.subagents[0].outcome).toBe('turn-limit');
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]).toMatchObject({ toolName: 'Agent', refused: false });
    expect(result.failures[0].error).toContain('stopped at its 2-turn limit');
  });

  it('runs subagents in the foreground, so a run has one result', async () => {
    await replay('subagent-turn-limit.jsonl');
    const options = fake.spawnMock.mock.calls[0][2] as { env: NodeJS.ProcessEnv };

    expect(options.env.CLAUDE_CODE_DISABLE_BACKGROUND_TASKS).toBe('1');
  });
});
