import { afterEach, describe, expect, it } from 'vitest';
import { cleanupTempDirs } from '../test/tempDir';
import { SLUG, legacyBookAt, text, type FixtureBook } from '../test/pipelineFixtures';
import { RunLogService } from './RunLogService';
import { archiveBeforeRun, recordArchives } from './runArchive';
import { sha256Text } from './runLog';

afterEach(cleanupTempDirs);

const SECOND_READ = 7;

async function setup(k: number) {
  const b: FixtureBook = await legacyBookAt(k, 'active');
  const runLog = new RunLogService(b.fs);
  await runLog.migrate(SLUG, await b.legacy.detectPhases(SLUG));
  const runOf = async (phase: string) => (await runLog.load(SLUG)).runs.find((r) => r.legacyPhase === phase)!.id;
  return { b, runLog, runOf };
}

describe('archiveBeforeRun', () => {
  it('keeps an earlier run’s report that an agent could overwrite, and notes it in the log', async () => {
    const { b, runLog, runOf } = await setup(SECOND_READ);
    await b.fs.deleteFile(SLUG, 'source/reader-report-v1.md'); // the earlier report is only the live file

    const note = await archiveBeforeRun(b.fs, runLog, SLUG, await runOf('second-read'));

    expect(note).toMatch(/kept as version 1/);
    expect(await b.fs.fileExists(SLUG, 'source/reader-report-v1.md')).toBe(true);
    const log = await runLog.load(SLUG);
    expect(log.archived).toHaveLength(1);
    expect(log.archived[0]).toMatchObject({ path: 'source/reader-report.md', to: 'source/reader-report-v1.md' });
    expect(log.archived[0].sha256).toBe(sha256Text(await b.fs.readFile(SLUG, 'source/reader-report.md')));
  });

  it('is quiet the second time: no new version, no second event', async () => {
    const { b, runLog, runOf } = await setup(SECOND_READ);
    const id = await runOf('second-read');

    await archiveBeforeRun(b.fs, runLog, SLUG, id);
    const again = await archiveBeforeRun(b.fs, runLog, SLUG, id);

    expect(again).toMatch(/already kept/);
    expect((await runLog.load(SLUG)).archived).toHaveLength(1);
    expect(await b.fs.fileExists(SLUG, 'source/reader-report-v2.md')).toBe(false);
  });

  it('leaves a file alone that no earlier run recorded, such as one the author or the agent just wrote', async () => {
    const { b, runLog, runOf } = await setup(SECOND_READ);
    await b.fs.writeFile(SLUG, 'source/reader-report.md', text(90, 'written-by-the-agent'));
    const before = (await runLog.load(SLUG)).lastSeq;

    expect(await archiveBeforeRun(b.fs, runLog, SLUG, await runOf('second-read'))).toBeNull();
    expect(await b.fs.fileExists(SLUG, 'source/reader-report-v2.md')).toBe(false);
    expect((await runLog.load(SLUG)).lastSeq).toBe(before);
  });

  it('keeps a report the author edited before this run started', async () => {
    const b = await legacyBookAt(SECOND_READ - 1, 'active'); // at Revision
    const runLog = new RunLogService(b.fs);
    await runLog.migrate(SLUG, await b.legacy.detectPhases(SLUG));
    await b.fs.writeFile(SLUG, 'source/reader-report.md', text(90, 'author-edited'));
    // Complete Revision starts Second Read with the edited file as its baseline
    const revision = (await runLog.load(SLUG)).runs.find((r) => r.legacyPhase === 'revision')!;
    await runLog.update(SLUG, (log) => runLog.doneEvents(SLUG, log, revision.id));
    const secondRead = (await runLog.load(SLUG)).runs.find((r) => r.legacyPhase === 'second-read')!;

    const note = await archiveBeforeRun(b.fs, runLog, SLUG, secondRead.id);

    expect(note).toMatch(/kept as version 1/);
    expect(await b.fs.readFile(SLUG, 'source/reader-report-v1.md')).toContain('author-edited');
  });

  it('does nothing for a run with no output files', async () => {
    const { b, runLog, runOf } = await setup(SECOND_READ);
    expect(await archiveBeforeRun(b.fs, runLog, SLUG, await runOf('first-draft'))).toBeNull();
    expect(await archiveBeforeRun(b.fs, runLog, SLUG, 'r999')).toBeNull();
  });
});

describe('recordArchives', () => {
  it('notes the newest archive of each path once', async () => {
    const { b, runLog } = await setup(SECOND_READ);

    await recordArchives(b.fs, runLog, SLUG, ['source/reader-report.md', 'source/dev-report.md', 'source/none.md']);
    await recordArchives(b.fs, runLog, SLUG, ['source/reader-report.md']);

    const archived = (await runLog.load(SLUG)).archived.map((a) => a.to);
    expect(archived).toEqual(['source/reader-report-v1.md', 'source/dev-report-v1.md']);
  });
});
