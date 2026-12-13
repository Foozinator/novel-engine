import { afterEach, describe, expect, it } from 'vitest';
import { cleanupTempDirs } from '../test/tempDir';
import { SLUG, legacyBookAt } from '../test/pipelineFixtures';
import { RunLogService } from './RunLogService';

afterEach(cleanupTempDirs);

const COPY_EDIT = 9;

async function setup(k: number) {
  const b = await legacyBookAt(k, 'active');
  const runLog = new RunLogService(b.fs);
  return { b, runLog, migrate: async () => runLog.migrate(SLUG, await b.legacy.detectPhases(SLUG)) };
}

describe('RunLogService.listRuns', () => {
  it('is empty for a book with no log', async () => {
    const { runLog } = await setup(COPY_EDIT);
    expect(await runLog.listRuns(SLUG)).toEqual([]);
  });

  it('lists each run with output files, numbered by type, and says where every output lives', async () => {
    const { runLog, migrate } = await setup(COPY_EDIT);
    await migrate();

    const runs = await runLog.listRuns(SLUG);
    const by = (label: string) => runs.find((r) => r.label === label);

    // Runs with no files (drafts, revisions) and runs not reached yet are left out
    expect(runs.map((r) => r.label)).toEqual([
      'Story Pitch',
      'Story Scaffold',
      'Read 1',
      'Structural Assessment 1',
      'Revision Plan',
      'Read 2',
      'Structural Assessment 2',
      'Copy Edit',
    ]);
    // The first read's report was archived when the revision was completed
    expect(by('Read 1')).toMatchObject({ agent: 'Ghostlight', state: 'done' });
    expect(by('Read 1')?.outputs).toEqual([
      { path: 'source/reader-report.md', words: expect.any(Number), where: 'source/reader-report-v1.md' },
    ]);
    expect(by('Read 2')?.outputs[0].where).toBe('source/reader-report.md');
    // The plan has two files
    expect(by('Revision Plan')?.outputs.map((o) => o.path)).toEqual(['source/project-tasks.md', 'source/revision-prompts.md']);
    // Complete Revision copied it, and the live files still hold that plan
    expect(by('Revision Plan')?.outputs.every((o) => o.where === o.path)).toBe(true);
    // The run in progress lists what is on disk now
    expect(by('Copy Edit')).toMatchObject({ state: 'active' });
  });

  it('says an output is gone when no file holds its content', async () => {
    const { b, runLog, migrate } = await setup(COPY_EDIT);
    await migrate();
    await b.fs.deleteFile(SLUG, 'source/reader-report-v1.md');

    const read1 = (await runLog.listRuns(SLUG)).find((r) => r.label === 'Read 1');
    expect(read1?.outputs[0].where).toBeNull();
  });

  it('shows the newest report as edited, not gone, when the author changes it', async () => {
    const { b, runLog, migrate } = await setup(COPY_EDIT);
    await migrate();
    await b.fs.writeFile(SLUG, 'source/reader-report.md', 'edited by hand');

    const runs = await runLog.listRuns(SLUG);
    expect(runs.find((r) => r.label === 'Read 2')?.outputs[0]).toMatchObject({ where: 'source/reader-report.md', edited: true, words: 3 });
    // The earlier run keeps pointing at its own archive
    expect(runs.find((r) => r.label === 'Read 1')?.outputs[0].where).toBe('source/reader-report-v1.md');
  });

  it('a skipped run is listed without outputs', async () => {
    const { b, runLog, migrate } = await setup(3); // First Read, no report
    await migrate();
    await runLog.update(SLUG, async (log) => {
      const run = log.runs.find((r) => r.legacyPhase === 'first-read')!;
      return runLog.skipEvents(SLUG, log, run.id, 'skipped for the test');
    });
    void b;

    const read = (await runLog.listRuns(SLUG)).find((r) => r.type === 'read' && r.state === 'skipped');
    expect(read).toMatchObject({ label: 'Read 1', outputs: [] });
  });
});
