import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StreamEvent } from '@domain/types';
import { DEFAULT_SETTINGS, REVISION_SESSION_COMPLETE_MARKER } from '@domain/constants';
import { RevisionQueueService } from './RevisionQueueService';
import { RunLogService } from './RunLogService';
import { makeDb } from '../test/db';
import { cleanupTempDirs } from '../test/tempDir';
import { SLUG, legacyBookAt, type FixtureBook } from '../test/pipelineFixtures';
import {
  makeFakeAgents,
  makeFakeRegistry,
  makeFakeSettings,
  makeFakeVersion,
  makeModelInfo,
  makeScriptedProvider,
  type ScriptedProvider,
} from '../test/fakes';

const PARSED = {
  sessions: [{ index: 1, title: 'One', chapters: ['01-one'], taskNumbers: [1], model: 'opus', prompt: 'Revise.', notes: '' }],
  totalTasks: 1,
  completedTaskNumbers: [],
  phases: [{ number: 1, name: 'Structural', taskCount: 1, completedCount: 0, taskNumbers: [1] }],
};
const reply = (): StreamEvent[] => [
  { type: 'textDelta', text: JSON.stringify(PARSED) },
  { type: 'done', inputTokens: 1, outputTokens: 1, thinkingTokens: 0, filesTouched: {} },
];

const REVISION_PLAN_1 = 5;
const REVISION_PLAN_2 = 10;
const STATE = 'source/revision-queue-state.json';

let db: ReturnType<typeof makeDb>;
let provider: ScriptedProvider;

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  db = makeDb();
  provider = makeScriptedProvider();
});

afterEach(async () => {
  db.close();
  vi.restoreAllMocks();
  await cleanupTempDirs();
});

async function queueFor(
  b: FixtureBook,
  migrate = true,
  drafts?: { ensureDraftForRewriteFrom: (bookSlug: string, runId: string) => Promise<void> },
): Promise<{ queue: RevisionQueueService; runLog: RunLogService }> {
  const runLog = new RunLogService(b.fs);
  if (migrate) await runLog.migrate(SLUG, await b.legacy.detectPhases(SLUG));
  const queue = new RevisionQueueService(
    b.fs,
    makeFakeRegistry(provider, { models: [makeModelInfo(DEFAULT_SETTINGS.model)] }),
    makeFakeAgents(),
    db,
    makeFakeSettings(),
    makeFakeVersion(),
    runLog,
    drafts,
  );
  return { queue, runLog };
}

/** Load the plan, then skip its first session so the queue writes its state file. */
async function load(queue: RevisionQueueService) {
  const plan = await queue.loadPlan(SLUG);
  await queue.skipSession(plan.id, plan.sessions[0].id);
  return plan;
}

const readState = async (b: FixtureBook) => JSON.parse(await b.fs.readFile(SLUG, STATE)) as Record<string, unknown>;

describe('RevisionQueueService — the queue belongs to a plan run (#87)', () => {
  it('records the revision plan run in the queue state', async () => {
    const b = await legacyBookAt(REVISION_PLAN_1, 'pending');
    const { queue, runLog } = await queueFor(b);
    provider.scriptNext(reply());

    await load(queue);

    const log = await runLog.load(SLUG);
    const planRun = log.runs.find((r) => r.legacyPhase === 'revision-plan-1');
    expect(await readState(b)).toMatchObject({ planRunId: planRun?.id, revisionCycle: 1 });
  });

  it('asks for a draft before a session changes the manuscript', async () => {
    const b = await legacyBookAt(REVISION_PLAN_1, 'pending');
    const drafts = { ensureDraftForRewriteFrom: vi.fn(async () => undefined) };
    const { queue, runLog } = await queueFor(b, true, drafts);
    provider.scriptNext(reply());
    const plan = await queue.loadPlan(SLUG);
    expect(drafts.ensureDraftForRewriteFrom).not.toHaveBeenCalled();

    provider.scriptNext([
      { type: 'textDelta', text: `Done.\n\n${REVISION_SESSION_COMPLETE_MARKER}` },
      { type: 'done', inputTokens: 1, outputTokens: 1, thinkingTokens: 0, filesTouched: {} },
    ]);
    await queue.runSession(plan.id, plan.sessions[0].id);

    const planRun = (await runLog.load(SLUG)).runs.find((r) => r.legacyPhase === 'revision-plan-1');
    expect(drafts.ensureDraftForRewriteFrom).toHaveBeenCalledWith(SLUG, planRun?.id);
  });

  it('records the fix plan run as the second cycle', async () => {
    const b = await legacyBookAt(REVISION_PLAN_2, 'pending');
    const { queue, runLog } = await queueFor(b);
    provider.scriptNext(reply());

    await load(queue);

    const planRun = (await runLog.load(SLUG)).runs.find((r) => r.legacyPhase === 'revision-plan-2');
    expect(await readState(b)).toMatchObject({ planRunId: planRun?.id, revisionCycle: 2 });
  });

  it('refuses the earlier plan while Fix Planning has written nothing new', async () => {
    const b = await legacyBookAt(REVISION_PLAN_2, 'active'); // copy edit done, plan on disk is the first one
    const { queue } = await queueFor(b);

    await expect(queue.loadPlan(SLUG)).rejects.toThrow(/No mechanical fixes plan yet.*Run Forge/);
    expect(provider.calls).toHaveLength(0);
  });

  it('refuses the earlier plan once the copy edit has its report, before Fix Planning starts', async () => {
    const b = await legacyBookAt(REVISION_PLAN_2 - 1, 'pending'); // Sable's report waiting for confirmation
    const { queue } = await queueFor(b);

    await expect(queue.loadPlan(SLUG)).rejects.toThrow(/No mechanical fixes plan yet/);
  });

  it('a new migration (new run ids) keeps the progress on the same plan', async () => {
    const b = await legacyBookAt(REVISION_PLAN_1, 'pending');
    const { queue } = await queueFor(b);
    provider.scriptNext(reply());
    await load(queue);
    const state = await readState(b);
    await b.fs.writeFile(SLUG, STATE, JSON.stringify({ ...state, planRunId: 'r-from-an-earlier-epoch' }));

    const { queue: fresh } = await queueFor(b, false);
    const plan = await fresh.loadPlan(SLUG);

    expect(provider.calls).toHaveLength(1); // no second Wrangler parse
    expect(plan.sessions[0].status).toBe('skipped'); // the author's progress is kept
  });

  it('state from another plan run with different content is cleared', async () => {
    const b = await legacyBookAt(REVISION_PLAN_1, 'pending');
    const { queue } = await queueFor(b);
    provider.scriptNext(reply());
    await load(queue);
    const state = await readState(b);
    await b.fs.writeFile(
      SLUG,
      STATE,
      JSON.stringify({ ...state, planRunId: 'r-other', planHash: 'something-else', sessions: { 1: { status: 'approved', conversationId: null } } }),
    );

    const { queue: fresh } = await queueFor(b, false);
    provider.scriptNext(reply());
    const plan = await fresh.loadPlan(SLUG);

    expect(provider.calls).toHaveLength(2); // parsed again
    expect(plan.sessions[0].status).toBe('pending');
  });

  it('a book with no run log still works from its files', async () => {
    const b = await legacyBookAt(REVISION_PLAN_1, 'pending');
    const { queue } = await queueFor(b, false);
    provider.scriptNext(reply());

    await load(queue);

    const state = await readState(b);
    expect(state.revisionCycle).toBe(1);
    expect(state).not.toHaveProperty('planRunId');
  });
});
