import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StreamEvent } from '@domain/types';
import { StreamManager } from './StreamManager';
import { makeConversation, makeDb } from '../test/db';
import { makeUsageRecorder } from '../test/fakes';

let db: ReturnType<typeof makeDb>;
let manager: StreamManager;
let usageRecords: ReturnType<typeof makeUsageRecorder>['records'];
let forwarded: StreamEvent[];
let conversationId: string;

function start(options: Parameters<StreamManager['startStream']>[1] = {}) {
  return manager.startStream(
    {
      conversationId,
      agentName: 'Verity',
      model: 'test-model',
      bookSlug: 'test-book',
      sessionId: 'session-1',
      callId: 'call-1',
      onEvent: (e) => forwarded.push(e),
    },
    options
  );
}

const doneEvent = (filesTouched: Record<string, number> = {}): StreamEvent => ({
  type: 'done',
  inputTokens: 10,
  outputTokens: 5,
  thinkingTokens: 2,
  filesTouched,
});

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  db = makeDb();
  const recorder = makeUsageRecorder();
  usageRecords = recorder.records;
  manager = new StreamManager(db, recorder.usage);
  forwarded = [];
  conversationId = makeConversation(db).id;
  db.createStreamSession({
    id: 'session-1',
    conversationId,
    agentName: 'Verity',
    model: 'test-model',
    bookSlug: 'test-book',
    startedAt: '2026-01-01 00:00:00',
    endedAt: null,
    finalStage: 'idle',
    filesTouched: {},
    interrupted: false,
  });
});

afterEach(() => {
  db.close();
  vi.restoreAllMocks();
});

describe('stream lifecycle', () => {
  it('registers the stream, emits callStart, and accumulates deltas', () => {
    const stream = start();

    expect(forwarded[0]).toMatchObject({ type: 'callStart', agentName: 'Verity', bookSlug: 'test-book' });
    expect(manager.getActiveStream()).toMatchObject({ conversationId, progressStage: 'idle' });
    expect(manager.getActiveStreamForBook('test-book')?.sessionId).toBe('session-1');
    expect(manager.getActiveStreamForBook('other-book')).toBeNull();

    stream.onEvent({ type: 'thinkingDelta', text: 'hmm ' });
    stream.onEvent({ type: 'textDelta', text: 'Hello' });
    stream.onEvent({ type: 'textDelta', text: ' world' });
    stream.onEvent({ type: 'progressStage', stage: 'drafting' });

    expect(stream.getResponseBuffer()).toBe('Hello world');
    expect(stream.getThinkingBuffer()).toBe('hmm ');
    expect(manager.getActiveStream()).toMatchObject({
      textBuffer: 'Hello world',
      thinkingBuffer: 'hmm ',
      progressStage: 'drafting',
    });
  });

  it('done saves the assistant message, records usage, ends the session, and clears the stream', () => {
    const stream = start();
    stream.onEvent({ type: 'textDelta', text: 'The reply.' });
    stream.onEvent({ type: 'thinkingDelta', text: 'reasoning' });
    stream.onEvent(doneEvent({ 'a.md': 1 }));

    const messages = db.getMessages(conversationId);
    expect(messages.at(-1)).toMatchObject({ role: 'assistant', content: 'The reply.', thinking: 'reasoning' });

    expect(usageRecords).toEqual([
      { conversationId, inputTokens: 10, outputTokens: 5, thinkingTokens: 2, cacheReadTokens: 0, cacheWriteTokens: 0, model: 'test-model' },
    ]);

    expect(db.getActiveStreamSessions()).toEqual([]); // session ended
    expect(manager.getActiveStream()).toBeNull();
    expect(forwarded.at(-1)?.type).toBe('done'); // still forwarded to caller
  });

  it('records usage against the resolved model when done carries one', () => {
    const stream = start();
    stream.onEvent({ ...(doneEvent({}) as StreamEvent & { type: 'done' }), model: 'claude-opus-5-5' });
    expect(usageRecords.at(-1)).toMatchObject({ model: 'claude-opus-5-5' });
  });

  it('records cache tokens and the reported cost when done carries them', () => {
    const stream = start();
    stream.onEvent({
      ...(doneEvent({}) as StreamEvent & { type: 'done' }),
      cacheReadTokens: 30_000,
      cacheWriteTokens: 1_200,
      costUsd: 0.04,
    });
    expect(usageRecords.at(-1)).toMatchObject({ cacheReadTokens: 30_000, cacheWriteTokens: 1_200, costUsd: 0.04 });
  });

  it('error ends the session without saving a message and invokes onError with the partial buffer', async () => {
    const onError = vi.fn(async () => undefined);
    const stream = start({ onError });

    stream.onEvent({ type: 'textDelta', text: 'partial out' });
    stream.onEvent({ type: 'error', message: 'boom' });
    await stream.awaitPendingHook();

    expect(onError).toHaveBeenCalledWith('partial out');
    expect(db.getMessages(conversationId).some((m) => m.role === 'assistant')).toBe(false);
    expect(usageRecords).toEqual([]);
    expect(manager.getActiveStream()).toBeNull();
    expect(db.getActiveStreamSessions()).toEqual([]);
  });

  it('awaitPendingHook waits for the async onDone hook (and resolves immediately without one)', async () => {
    let hookFinished = false;
    const stream = start({
      onDone: async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        hookFinished = true;
      },
    });

    stream.onEvent(doneEvent());
    expect(hookFinished).toBe(false);
    await stream.awaitPendingHook();
    expect(hookFinished).toBe(true);

    const bare = start();
    await expect(bare.awaitPendingHook()).resolves.toBeUndefined();
  });
});

describe('file tracking', () => {
  it('accumulates deduplicated filesChanged paths and tracks Write/Edit tool durations', () => {
    const stream = start();

    stream.onEvent({ type: 'filesChanged', paths: ['a.md', 'b.md'] });
    stream.onEvent({ type: 'filesChanged', paths: ['b.md', 'c.md'] });
    stream.onEvent({
      type: 'toolDuration',
      tool: { toolName: 'Write', toolId: 't1', filePath: 'a.md', status: 'complete', startedAt: 0, endedAt: 1, durationMs: 1 },
    });
    stream.onEvent({
      type: 'toolDuration',
      tool: { toolName: 'Read', toolId: 't2', filePath: 'x.md', status: 'complete', startedAt: 0, endedAt: 1, durationMs: 1 },
    });

    expect(stream.getChangedFiles()).toEqual(['a.md', 'b.md', 'c.md']);
    expect(manager.getActiveStream()?.filesTouched).toEqual({ 'a.md': 1 }); // Read not counted
  });

  it('trackFilesChanged: false disables accumulation', () => {
    const stream = start({ trackFilesChanged: false });
    stream.onEvent({ type: 'filesChanged', paths: ['a.md'] });
    expect(stream.getChangedFiles()).toEqual([]);
  });
});

describe('cleanup paths', () => {
  it('cleanupAbortedStream returns partial state once and removes the stream', () => {
    const stream = start();
    stream.onEvent({ type: 'textDelta', text: 'partial' });
    stream.onEvent({ type: 'thinkingDelta', text: 'thought' });
    stream.onEvent({ type: 'progressStage', stage: 'drafting' });

    const aborted = manager.cleanupAbortedStream(conversationId);
    expect(aborted).toMatchObject({
      textBuffer: 'partial',
      thinkingBuffer: 'thought',
      sessionId: 'session-1',
      progressStage: 'drafting',
    });

    expect(manager.getActiveStream()).toBeNull();
    expect(manager.cleanupAbortedStream(conversationId)).toBeNull(); // already gone
    expect(manager.cleanupAbortedStream('unknown')).toBeNull();
  });

  it('cleanupErroredStream ends the session and clears the entry', () => {
    start();
    manager.cleanupErroredStream(conversationId, 'session-1');

    expect(manager.getActiveStream()).toBeNull();
    expect(db.getActiveStreamSessions()).toEqual([]);
  });
});

describe('tool report', () => {
  const failedEdit: StreamEvent = {
    type: 'toolUse',
    tool: { toolName: 'Edit', toolId: 't1', filePath: '/b/draft.md', status: 'error', error: 'not found' },
  };

  it('saves failed calls with the assistant message and does not count them as written', () => {
    const stream = start();
    stream.onEvent(failedEdit);
    stream.onEvent({
      type: 'toolDuration',
      tool: { toolName: 'Edit', toolId: 't1', filePath: '/b/draft.md', status: 'error', startedAt: 0 },
    });
    expect(manager.getActiveStream()?.filesTouched).toEqual({});
    stream.onEvent(doneEvent());

    expect(db.getMessages(conversationId)[0].toolReport?.failures).toEqual([
      { toolId: 't1', toolName: 'Edit', target: '/b/draft.md', error: 'not found', refused: false },
    ]);
  });

  it('saves no report for a clean run', () => {
    const stream = start();
    stream.onEvent({ type: 'toolUse', tool: { toolName: 'Read', toolId: 't2', status: 'complete' } });
    stream.onEvent(doneEvent());

    expect(db.getMessages(conversationId)[0].toolReport).toBeUndefined();
  });
});

describe('files used (#244)', () => {
  const tool = (toolId: string, toolName: string, path: string, status: 'started' | 'complete' | 'error'): StreamEvent => ({
    type: 'toolUse',
    tool: { toolId, toolName, filePath: `/data/books/test-book/${path}`, displayPath: path, status },
  });

  it('saves successful reads and writes with the message, and leaves failed reads out', () => {
    const stream = start();
    stream.onEvent(tool('1', 'Read', 'source/voice-profile.md', 'started'));
    stream.onEvent(tool('1', 'Read', 'source/voice-profile.md', 'complete'));
    // The same call reported twice counts once.
    stream.onEvent(tool('1', 'Read', 'source/voice-profile.md', 'complete'));
    stream.onEvent(tool('2', 'Read', 'source/missing.md', 'error'));
    stream.onEvent(tool('3', 'Edit', 'chapters/01-a/draft.md', 'complete'));
    stream.onEvent({ type: 'filesSupplied', paths: ['source/scene-outline.md'] });
    expect(manager.getActiveStream()?.toolReport?.files).toHaveLength(3);
    stream.onEvent(doneEvent());

    const [message] = db.getMessages(conversationId);
    expect(message.toolReport?.files).toEqual([
      { toolId: '1', kind: 'read', path: 'source/voice-profile.md' },
      { toolId: '3', kind: 'write', path: 'chapters/01-a/draft.md' },
      { toolId: 'supplied:source/scene-outline.md', kind: 'supplied', path: 'source/scene-outline.md' },
    ]);
  });

  it('saves that the provider does not report reads', () => {
    const stream = start();
    stream.onEvent({ type: 'readsUnreported' });
    stream.onEvent(doneEvent());

    expect(db.getMessages(conversationId)[0].toolReport?.readsUnreported).toBe(true);
  });
});
