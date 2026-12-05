import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RevisionPlan, RevisionQueueEvent, StreamEvent } from '@domain/types';
import { RevisionQueueService } from './RevisionQueueService';
import { makeDb } from '../test/db';
import {
  makeFakeAgents,
  makeFakeFs,
  makeFakeRegistry,
  makeFakeSettings,
  makeFakeVersion,
  makeModelInfo,
  makeScriptedProvider,
  type FakeFileSystem,
  type ScriptedProvider,
} from '../test/fakes';
import { DEFAULT_SETTINGS, REVISION_SESSION_COMPLETE_MARKER } from '@domain/constants';

const WRANGLER_JSON = {
  sessions: [
    { index: 1, title: 'Session One', chapters: ['02-two'], taskNumbers: [1, 2], model: 'opus', prompt: 'Revise chapter two.', notes: '' },
    { index: 2, title: 'Session Two', chapters: ['03-three'], taskNumbers: [3], model: 'sonnet', prompt: 'Revise chapter three.', notes: '' },
  ],
  totalTasks: 3,
  completedTaskNumbers: [],
  phases: [{ number: 1, name: 'Structural', taskCount: 3, completedCount: 0, taskNumbers: [1, 2, 3] }],
};

const TASKS_MD = ['# Tasks', '- [ ] **1. Fix opening', '- [ ] **2. Tighten middle', '- [ ] **3. Polish ending'].join('\n');

const FINAL_REPLY = `Revised the chapter as requested.\n\nAll tasks in this session are finished.\n\n${REVISION_SESSION_COMPLETE_MARKER}`;
const GATE_REPLY = 'Task 1 revised.\n\nShall I proceed with task 2?';
const APPROVED = 'Approved. Continue with the next task.';

function reply(text: string): StreamEvent[] {
  return [
    { type: 'textDelta', text },
    { type: 'done', inputTokens: 5, outputTokens: 5, thinkingTokens: 0, filesTouched: {} },
  ];
}

let db: ReturnType<typeof makeDb>;
let fs: FakeFileSystem;
let provider: ScriptedProvider;
let events: RevisionQueueEvent[];

function makeService(): RevisionQueueService {
  const service = new RevisionQueueService(
    fs,
    makeFakeRegistry(provider, { models: [makeModelInfo(DEFAULT_SETTINGS.model)] }),
    makeFakeAgents(),
    db,
    makeFakeSettings(),
    makeFakeVersion()
  );
  events = [];
  service.onEvent((e) => events.push(e));
  return service;
}

/** Runs session 1 to its gate on a first service, then "restarts": a fresh service over the same files and database. */
async function interruptAtGate(): Promise<{ conversationId: string; fresh: RevisionQueueService; plan: RevisionPlan }> {
  const first = makeService();
  provider.scriptNext([
    { type: 'textDelta', text: JSON.stringify(WRANGLER_JSON) },
    { type: 'done', inputTokens: 1, outputTokens: 1, thinkingTokens: 0, filesTouched: {} },
  ]);
  const firstPlan = await first.loadPlan('book');
  const session = firstPlan.sessions[0];
  provider.scriptNext(reply(GATE_REPLY));
  void first.runSession(firstPlan.id, session.id); // never answered: the app "closes" here
  await vi.waitFor(() => {
    expect(session.status).toBe('awaiting-approval');
  });
  const conversationId = session.conversationId!;

  const fresh = makeService();
  const plan = await fresh.loadPlan('book'); // cache hit: no Wrangler call
  provider.calls.length = 0;
  return { conversationId, fresh, plan };
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  db = makeDb();
  fs = makeFakeFs(
    { 'source/revision-prompts.md': '## Sessions', 'source/project-tasks.md': TASKS_MD },
    { bookSlug: 'book' }
  );
  provider = makeScriptedProvider();
});

afterEach(() => {
  db.close();
  vi.restoreAllMocks();
});

describe('resumeSession (#192)', () => {
  it('restores a session that was waiting at a gate as interrupted, with its conversation', async () => {
    const { conversationId, plan } = await interruptAtGate();

    expect(plan.sessions[0].status).toBe('interrupted');
    expect(plan.sessions[0].conversationId).toBe(conversationId);
    expect(plan.sessions[1].status).toBe('pending');
  });

  it('resuming after Verity spoke last reopens the gate without a new call or conversation', async () => {
    const { conversationId, fresh, plan } = await interruptAtGate();
    const session = plan.sessions[0];
    provider.scriptNext(reply(FINAL_REPLY));

    const resumed = fresh.resumeSession(plan.id, session.id);
    await vi.waitFor(() => {
      expect(session.status).toBe('awaiting-approval');
    });
    expect(provider.calls.length).toBe(0);
    expect(events.find((e) => e.type === 'session:gate')).toMatchObject({ gateText: 'Shall I proceed with task 2?' });

    fresh.respondToGate(plan.id, session.id, 'approve');
    await resumed;

    expect(session.status).toBe('approved');
    expect(session.conversationId).toBe(conversationId);
    expect(db.getMessages(conversationId).map((m) => m.content)).toEqual([
      'Revise chapter two.',
      GATE_REPLY,
      APPROVED,
      FINAL_REPLY,
    ]);
    // The resumed call carried the whole history, not just the prompt
    expect(provider.calls[0].messages.length).toBe(3);
  });

  it('resuming after the author spoke last calls Verity again in the same conversation', async () => {
    const { conversationId, fresh, plan } = await interruptAtGate();
    db.saveMessage({ conversationId, role: 'user', content: APPROVED, thinking: '' });
    provider.scriptNext(reply(FINAL_REPLY));

    await fresh.resumeSession(plan.id, plan.sessions[0].id);

    expect(plan.sessions[0].status).toBe('approved');
    expect(provider.calls.length).toBe(1);
    expect(provider.calls[0].messages.map((m) => m.content)).toEqual(['Revise chapter two.', GATE_REPLY, APPROVED]);
    expect(db.getMessages(conversationId).at(-1)?.content).toBe(FINAL_REPLY);
  });

  it('a saved final reply completes the session on resume without another call', async () => {
    const { conversationId, fresh, plan } = await interruptAtGate();
    db.saveMessage({ conversationId, role: 'user', content: APPROVED, thinking: '' });
    db.saveMessage({ conversationId, role: 'assistant', content: FINAL_REPLY, thinking: '' });

    await fresh.resumeSession(plan.id, plan.sessions[0].id);

    expect(plan.sessions[0].status).toBe('approved');
    expect(provider.calls.length).toBe(0);
  });

  it('only interrupted sessions can be resumed', async () => {
    const { fresh, plan } = await interruptAtGate();
    await expect(fresh.resumeSession(plan.id, plan.sessions[1].id)).rejects.toThrow(/not resumable/);
    await expect(fresh.resumeSession('nope', 'x')).rejects.toThrow(/Plan not found/);
  });

  it('a running session with no saved conversation stays pending', async () => {
    const { plan } = await interruptAtGate();
    expect(plan.sessions[1].status).toBe('pending');

    const state = JSON.parse(fs.files.get('book/source/revision-queue-state.json')!);
    state.sessions[2] = { status: 'running', conversationId: null };
    fs.files.set('book/source/revision-queue-state.json', JSON.stringify(state));

    const reloaded = await makeService().loadPlan('book');
    expect(reloaded.sessions[1].status).toBe('pending');
  });
});
