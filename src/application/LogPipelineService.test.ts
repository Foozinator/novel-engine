import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { RUN_LOG_FILE } from '@domain/constants';
import type { IRunLogService } from '@domain/interfaces';
import type { PipelinePhase } from '@domain/types';
import { cleanupTempDirs } from '../test/tempDir';
import { SLUG, legacyBookAt, legacyWork, text, tree, diffTrees } from '../test/pipelineFixtures';
import { RunLogService } from './RunLogService';
import { LogPipelineService, type PipelineLogReport } from './LogPipelineService';
import { currentRun, parseRunLog } from './runLog';

afterEach(cleanupTempDirs);

async function setup(k: number, variant: 'active' | 'pending' | 'complete' = 'active') {
  const b = await legacyBookAt(k, variant);
  const runLog = new RunLogService(b.fs);
  const reports: PipelineLogReport[] = [];
  const pipeline = new LogPipelineService(b.legacy, runLog, (r) => reports.push(r));
  const events = async () => parseRunLog(await readFile(path.join(b.dir, RUN_LOG_FILE), 'utf-8'), SLUG);
  const statuses = async () => Object.fromEntries((await pipeline.detectPhases(SLUG)).map((p) => [p.id, p.status]));
  return { b, runLog, reports, pipeline, events, statuses };
}

describe('LogPipelineService', () => {
  it('leaves a book that was never opened to the wrapped pipeline and writes nothing', async () => {
    const { b, pipeline, reports } = await setup(4, 'pending');
    const before = await tree(b.dir);

    const phases = await pipeline.detectPhases(SLUG);

    expect(phases).toEqual(await b.legacy.detectPhases(SLUG));
    expect(diffTrees(before, await tree(b.dir))).toEqual({ added: [], removed: [], changed: [] });
    expect(reports).toEqual([]);
  });

  it('migrates an opened book on its next detection, once, and shows the same rows', async () => {
    const { b, pipeline, reports, events } = await setup(4, 'pending');
    const expected = await b.legacy.detectPhases(SLUG);
    pipeline.openBook(SLUG);

    const phases = await pipeline.detectPhases(SLUG);
    await pipeline.detectPhases(SLUG);

    expect(phases).toEqual(expected);
    expect(reports).toEqual([{ kind: 'migrated', bookSlug: SLUG, notice: null }]);
    expect((await events()).runs).toHaveLength(15);
  });

  it('Advance records the run done, starts the next and notes the new state file', async () => {
    const { runLog, pipeline, reports, events, statuses } = await setup(4, 'pending');
    pipeline.openBook(SLUG);
    await pipeline.detectPhases(SLUG);

    await pipeline.confirmPhaseAdvancement(SLUG, 'first-assessment');

    const log = await events();
    const tail = log.runs.filter((r) => r.legacyPhase === 'first-assessment' || r.legacyPhase === 'revision-plan-1');
    expect(tail.map((r) => r.state)).toEqual(['done', 'active']);
    expect(tail[0].outputs.map((o) => o.path)).toEqual(['source/dev-report.md']);
    expect(log.legacySha).toBe(await runLog.legacyStateHash(SLUG));

    const now = await statuses();
    expect(now['first-assessment']).toBe('complete');
    expect(now['revision-plan-1']).toBe('active');
    expect(reports.filter((r) => r.kind !== 'migrated')).toEqual([]);
  });

  it('refuses to confirm a run that has no new output', async () => {
    const { pipeline, events } = await setup(4, 'active');
    pipeline.openBook(SLUG);
    await pipeline.detectPhases(SLUG);
    const before = (await events()).lastSeq;

    await expect(pipeline.confirmPhaseAdvancement(SLUG, 'first-assessment')).rejects.toThrow(/no new output/);
    expect((await events()).lastSeq).toBe(before);
  });

  it('Revert reopens the run and every later finished one', async () => {
    const { b, pipeline, events, statuses } = await setup(9); // at Copy Edit
    pipeline.openBook(SLUG);
    await pipeline.detectPhases(SLUG);

    await pipeline.revertPhase(SLUG, 'first-assessment');

    const log = await events();
    expect(log.runs.filter((r) => r.state === 'active').map((r) => r.legacyPhase)).toEqual([
      'first-assessment',
      'revision-plan-1',
      'revision',
      'second-read',
      'second-assessment',
      'copy-edit',
    ]);
    expect(currentRun(log)?.legacyPhase).toBe('first-assessment');
    // The wrapped pipeline agrees about where the book is
    expect(await statuses()).toEqual(
      Object.fromEntries((await b.legacy.detectPhases(SLUG)).map((p) => [p.id, p.status])),
    );
  });

  it('counts a new report of the same length as new work (#87)', async () => {
    const { b, pipeline, statuses } = await setup(7); // Second Read; report == newest archive
    pipeline.openBook(SLUG);
    expect((await statuses())['second-read']).toBe('active');

    await b.fs.writeFile(SLUG, 'source/reader-report.md', text(70, 'same-length'));

    expect((await statuses())['second-read']).toBe('pending-completion');
  });

  it('Done on a run with no output records a skip and writes no placeholder file', async () => {
    const { b, pipeline, events, statuses } = await setup(3, 'active'); // First Read, no report yet
    pipeline.openBook(SLUG);
    await pipeline.detectPhases(SLUG);
    const before = await tree(b.dir);

    await pipeline.markPhaseComplete(SLUG, 'first-read');

    const log = await events();
    const run = log.runs.find((r) => r.legacyPhase === 'first-read');
    expect(run).toMatchObject({ state: 'skipped' });
    expect(run?.skipReason).toMatch(/without new output/);
    const diff = diffTrees(before, await tree(b.dir));
    expect(diff.added.filter((f) => f.startsWith('source/'))).toEqual([]);
    expect(await b.fs.fileExists(SLUG, 'source/reader-report.md')).toBe(false);

    const now = await statuses();
    expect(now['first-read']).toBe('complete');
    expect(now['first-assessment']).toBe('active');
  });

  it('Done on a run with output records it done', async () => {
    const { pipeline, events } = await setup(4, 'pending');
    pipeline.openBook(SLUG);
    await pipeline.detectPhases(SLUG);

    await pipeline.markPhaseComplete(SLUG, 'first-assessment');

    const run = (await events()).runs.find((r) => r.legacyPhase === 'first-assessment');
    expect(run?.state).toBe('done');
  });

  it('Done on a step that is not the current one is refused', async () => {
    const { pipeline } = await setup(3, 'active');
    pipeline.openBook(SLUG);
    await pipeline.detectPhases(SLUG);

    await expect(pipeline.markPhaseComplete(SLUG, 'second-read')).rejects.toThrow(/not the current step/);
  });

  it('Complete Revision archives through the wrapped pipeline and records the run done', async () => {
    const { b, pipeline, events, statuses } = await setup(6); // at Revision
    pipeline.openBook(SLUG);
    await pipeline.detectPhases(SLUG);

    await pipeline.completeRevision(SLUG);

    expect((await events()).runs.find((r) => r.legacyPhase === 'revision')?.state).toBe('done');
    expect(await b.fs.fileExists(SLUG, 'source/reader-report-v1.md')).toBe(true);
    const now = await statuses();
    expect(now['revision']).toBe('complete');
    expect(now['second-read']).toBe('active');
  });

  it('a wrapped error propagates and nothing is recorded', async () => {
    const { b, pipeline, events } = await setup(6);
    pipeline.openBook(SLUG);
    await pipeline.detectPhases(SLUG);
    await b.fs.deleteFile(SLUG, 'source/reader-report.md');
    const before = (await events()).lastSeq;

    await expect(pipeline.completeRevision(SLUG)).rejects.toThrow(/reader-report\.md does not exist/);
    expect((await events()).lastSeq).toBe(before);
  });

  it('when pipeline-state.json changed under the log, the next call migrates again as a new epoch', async () => {
    const { b, pipeline, reports, events, statuses } = await setup(4, 'pending');
    pipeline.openBook(SLUG);
    await pipeline.detectPhases(SLUG);

    // An older build confirms First Assessment
    await b.legacy.confirmPhaseAdvancement(SLUG, 'first-assessment');

    const now = await statuses();
    const log = await events();
    expect(reports.map((r) => r.kind)).toEqual(['migrated', 'remigrated']);
    expect(now['first-assessment']).toBe('complete');
    expect(currentRun(log)?.legacyPhase).toBe('revision-plan-1');
    // Run IDs continue after the first epoch
    expect(log.runs[0].id).toBe('r16');
  });

  it('a skip survives a new migration after an older build touched the state file', async () => {
    const { b, pipeline, reports, events, statuses } = await setup(3, 'active'); // First Read, no report
    pipeline.openBook(SLUG);
    await pipeline.detectPhases(SLUG);
    await pipeline.markPhaseComplete(SLUG, 'first-read');

    // An older build confirms the next phase by hand
    await b.legacy.confirmPhaseAdvancement(SLUG, 'first-assessment');

    const now = await statuses();
    const log = await events();
    expect(reports.map((r) => r.kind)).toEqual(['migrated', 'remigrated']);
    expect(now['first-read']).toBe('complete');
    expect(log.runs.find((r) => r.legacyPhase === 'first-read')).toMatchObject({
      state: 'skipped',
      skipReason: expect.stringContaining('without new output'),
    });
    expect(log.runs.find((r) => r.legacyPhase === 'first-read')?.outputs).toEqual([]);
  });

  it('an unreadable pipeline-state.json confirms nothing and is left alone', async () => {
    const { b, pipeline, reports, statuses } = await setup(4, 'pending');
    const file = path.join(b.dir, 'pipeline-state.json');
    await writeFile(file, '{ not json');
    pipeline.openBook(SLUG);

    const now = await statuses();

    // Pitch has its file but nobody confirmed it: the author works through the steps again
    expect(now['pitch']).toBe('pending-completion');
    expect(now['scaffold']).toBe('locked');
    expect(await readFile(file, 'utf-8')).toBe('{ not json');
    expect(reports).toEqual([{ kind: 'migrated', bookSlug: SLUG, notice: expect.stringContaining('could not be read') }]);

    // Confirming starts a fresh file
    await pipeline.confirmPhaseAdvancement(SLUG, 'pitch');
    expect(JSON.parse(await readFile(file, 'utf-8'))).toEqual({ confirmedPhases: ['pitch'] });
    expect((await statuses())['scaffold']).not.toBe('locked');
  });

  it('falls back to the wrapped pipeline when the log fails; each error is reported once until it clears', async () => {
    const { b } = await setup(2);
    const reports: PipelineLogReport[] = [];
    let failing = true;
    const real = new RunLogService(b.fs);
    const flaky: IRunLogService = new Proxy(real, {
      get(target, key, receiver) {
        if (key === 'load') {
          return async (slug: string) => {
            if (failing) throw new Error('disk on fire');
            return target.load(slug);
          };
        }
        const value = Reflect.get(target, key, receiver) as unknown;
        return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
      },
    });
    const pipeline = new LogPipelineService(b.legacy, flaky, (r) => reports.push(r));
    pipeline.openBook(SLUG);

    const phases: PipelinePhase[] = await pipeline.detectPhases(SLUG);
    await pipeline.detectPhases(SLUG);
    expect(phases).toEqual(await b.legacy.detectPhases(SLUG));
    expect(reports).toEqual([{ kind: 'error', bookSlug: SLUG, during: 'detect', message: 'disk on fire' }]);

    failing = false;
    await pipeline.detectPhases(SLUG);
    failing = true;
    await pipeline.detectPhases(SLUG);
    expect(reports.filter((r) => r.kind === 'error')).toHaveLength(2);
  });

  it('an appended event about a run the log doesn’t know is reported and ignored', async () => {
    const { b, pipeline, reports } = await setup(4, 'pending');
    pipeline.openBook(SLUG);
    await pipeline.detectPhases(SLUG); // 21 lines: migrated, 15 planned, 4 done, 1 started
    const file = path.join(b.dir, RUN_LOG_FILE);
    await writeFile(file, (await readFile(file, 'utf-8')) + '{"v":1,"seq":999,"at":"x","e":"done","run":"r42","outputs":[]}\n');

    await pipeline.detectPhases(SLUG);
    expect(reports.filter((r) => r.kind === 'issues')).toEqual([
      { kind: 'issues', bookSlug: SLUG, issues: [{ line: 22, reason: 'unknown run r42' }] },
    ]);
  });

  it('a new revision cycle is detected by hashes: work after Complete Revision is ready, the old report is not', async () => {
    const { b, pipeline, statuses } = await setup(6);
    pipeline.openBook(SLUG);
    await pipeline.detectPhases(SLUG);
    await legacyWork(b, 'revision', 2);
    await pipeline.completeRevision(SLUG);
    expect((await statuses())['second-read']).toBe('active');

    await legacyWork(b, 'second-read', 2);

    expect((await statuses())['second-read']).toBe('pending-completion');
  });
});
