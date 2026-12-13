import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PHASE_TYPES, PHASE_TYPE_ALIAS, phaseTypeOutputs } from '@domain/constants';
import { staysInBook } from '@infra/filesystem';
import { cleanupTempDirs } from '../test/tempDir';
import { SLUG, legacyBookAt, text } from '../test/pipelineFixtures';
import { DraftService } from './DraftService';
import { LogPipelineService } from './LogPipelineService';
import { RunLogService } from './RunLogService';
import { archiveBeforeRun } from './runArchive';
import { currentRun } from './runLog';

afterEach(cleanupTempDirs);

describe('#87 done when: four revisions and three copy edits', () => {
  it('completes them without reverting, with every report and draft retrievable', async () => {
    const b = await legacyBookAt(5, 'pending'); // the revision plan is ready
    const runLog = new RunLogService(b.fs);
    const drafts = new DraftService(b.fs, runLog, { snapshotFile: async () => null }, {
      isBusy: () => false,
      staysInBook: (slug, p) => staysInBook(path.dirname(b.dir), slug, p),
    });
    const pipeline = new LogPipelineService(b.legacy, runLog, () => undefined, drafts);
    pipeline.openBook(SLUG);
    await pipeline.detectPhases(SLUG);
    for (let i = 0; i < 3; i++) await pipeline.addPass(SLUG, 'revision');
    for (let i = 0; i < 2; i++) await pipeline.addPass(SLUG, 'copy-edit');

    const reports = new Map<string, string>();
    for (let step = 0; step < 60; step++) {
      const run = currentRun(await runLog.load(SLUG));
      if (!run) break;
      const phase = run.legacyPhase ?? PHASE_TYPE_ALIAS[run.type];
      if (!phase) throw new Error(`no phase for ${run.type}`);
      await archiveBeforeRun(b.fs, runLog, SLUG, run.id);

      const outputs = phaseTypeOutputs(run.type, SLUG);
      for (const file of outputs) {
        await b.fs.writeFile(SLUG, file, text(PHASE_TYPES[run.type].minWords + 20, `${run.id}:${file}`));
      }
      if (PHASE_TYPES[run.type].rewrites) {
        await b.fs.writeFile(SLUG, 'chapters/01-one/draft.md', text(720, `${run.id}/chapter`));
        await pipeline.markPhaseComplete(SLUG, phase);
      } else {
        if (run.type !== 'revision-plan' || run.legacyPhase !== 'revision-plan-1') reports.set(run.id, run.type);
        await pipeline.confirmPhaseAdvancement(SLUG, phase);
      }
    }

    const log = await runLog.load(SLUG);
    expect(currentRun(log)).toBeNull();
    expect(log.issues).toEqual([]);
    const done = (type: string) => log.runs.filter((r) => r.type === type && r.state === 'done').length;
    expect(done('revision')).toBe(4);
    expect(done('copy-edit')).toBe(3);

    // Every finished run's output can still be read, with the content that run wrote.
    for (const summary of await runLog.listRuns(SLUG)) {
      for (const output of summary.outputs) {
        expect(output.where, `${summary.label} ${output.path}`).not.toBeNull();
        if (!reports.has(summary.id)) continue;
        const content = await readFile(path.join(b.dir, output.where as string), 'utf-8');
        expect(content, `${summary.label} ${output.path}`).toContain(`${summary.id}:`);
      }
    }

    // Every rewriting run has its draft, and every draft still reads back.
    const rewriting = log.runs.filter((r) => PHASE_TYPES[r.type].rewrites && r.state === 'done' && r.type !== 'draft');
    expect(rewriting.every((r) => r.draft !== undefined)).toBe(true);
    for (const d of await drafts.list(SLUG)) {
      await expect(drafts.compare(SLUG, d.draft, 'current')).resolves.toBeDefined();
    }
  });
});
