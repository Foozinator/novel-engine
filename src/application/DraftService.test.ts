import { mkdir, readdir, readFile, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PHASE_TYPES, RUN_LOG_FILE } from '@domain/constants';
import type { PhaseType, Run } from '@domain/types';
import { staysInBook } from '@infra/filesystem';
import { cleanupTempDirs, makeTempDir } from '../test/tempDir';
import { SLUG, legacyBookAt, type FixtureBook } from '../test/pipelineFixtures';
import { DraftService } from './DraftService';
import { LogPipelineService } from './LogPipelineService';
import { RunLogService } from './RunLogService';
import { parseRunLog } from './runLog';

afterEach(cleanupTempDirs);

const ONE = 'chapters/01-one/draft.md';
const TWO = 'chapters/02-two/draft.md';
const PENDING_PLAN = 5; // revision-plan-1 ready: confirming it starts Revision
const AT_REVISION = 6;

async function setup(k = PENDING_PLAN, variant: 'active' | 'pending' = 'pending') {
  const b = await legacyBookAt(k, variant);
  const runLog = new RunLogService(b.fs);
  const versions = { snapshotFile: vi.fn(async () => null) };
  const busy = { value: false };
  const drafts = new DraftService(b.fs, runLog, versions, {
    isBusy: () => busy.value,
    staysInBook: (slug, p) => staysInBook(path.dirname(b.dir), slug, p),
  });
  const reports: unknown[] = [];
  const pipeline = new LogPipelineService(b.legacy, runLog, (r) => reports.push(r), drafts);
  pipeline.openBook(SLUG);
  await pipeline.detectPhases(SLUG);
  const log = async () => parseRunLog(await readFile(path.join(b.dir, RUN_LOG_FILE), 'utf-8'), SLUG);
  const runOf = async (type: PhaseType): Promise<Run> => {
    const run = (await log()).runs.find((r) => r.type === type);
    if (!run) throw new Error(`no ${type} run`);
    return run;
  };
  const read = (p: string) => b.fs.readFile(SLUG, p);
  return { b, runLog, drafts, pipeline, versions, busy, reports, log, runOf, read };
}

const write = (b: FixtureBook, p: string, c: string) => b.fs.writeFile(SLUG, p, c);

describe('drafts taken by the pipeline', () => {
  it('takes no draft when migrating a book', async () => {
    const { drafts, b } = await setup(AT_REVISION, 'active');

    expect(await drafts.list(SLUG)).toEqual([]);
    expect(await b.fs.listDirectory(SLUG, 'drafts')).toEqual([]);
  });

  it('snapshots the manuscript when Revision starts, and records it on the run', async () => {
    const { drafts, pipeline, runOf, read } = await setup();
    const before = await read(ONE);

    await pipeline.confirmPhaseAdvancement(SLUG, 'revision-plan-1');

    expect(await drafts.list(SLUG)).toMatchObject([{ draft: 1, reason: `Before ${PHASE_TYPES.revision.label}`, chapters: 2 }]);
    expect((await runOf('revision')).draft).toBe(1);
    expect(await read('drafts/draft-01/01-one.md')).toBe(before);
    expect(await read('drafts/draft-01/source/scene-outline.md')).toBe(await read('source/scene-outline.md'));
    expect(JSON.parse(await read('drafts/draft-01/draft.json'))).toMatchObject({ draft: 1 });
    expect((await runOf('revision')).state).toBe('active');
  });

  it('takes one draft per run, not one per change', async () => {
    const { drafts, pipeline, runOf, b } = await setup();
    await pipeline.confirmPhaseAdvancement(SLUG, 'revision-plan-1');
    const run = await runOf('revision');

    await write(b, ONE, 'Revised by the first session.');
    await drafts.ensureDraftForRewriteFrom(SLUG, run.id);
    await drafts.ensureRunDraft(SLUG, run.id);

    expect(await drafts.list(SLUG)).toHaveLength(1);
  });

  it('snapshots before a queue session that runs ahead of the Revision step', async () => {
    const { drafts, runOf } = await setup();
    const plan = await runOf('revision-plan');

    await drafts.ensureDraftForRewriteFrom(SLUG, plan.id);

    expect(await drafts.list(SLUG)).toHaveLength(1);
    expect((await runOf('revision')).draft).toBe(1);
  });

  it('takes a draft for a run already under way when an agent is about to work on it', async () => {
    const { drafts, runOf } = await setup(AT_REVISION, 'active');
    const run = await runOf('revision');

    await drafts.ensureDraftForRewriteFrom(SLUG, run.id);

    expect(await drafts.list(SLUG)).toHaveLength(1);
  });

  it('does nothing for a run that does not rewrite chapters', async () => {
    const { drafts, runOf } = await setup();

    await drafts.ensureRunDraft(SLUG, (await runOf('revision-plan')).id);

    expect(await drafts.list(SLUG)).toEqual([]);
  });
});

describe('DraftService', () => {
  it('reuses the newest draft when nothing changed, and numbers the next one after it', async () => {
    const { drafts, b } = await setup();

    expect(await drafts.take(SLUG, 'first')).toBe(1);
    expect(await drafts.take(SLUG, 'again')).toBe(1);
    await write(b, 'chapters/01-one/notes.md', 'A note.');
    expect(await drafts.take(SLUG, 'with notes')).toBe(2);

    expect((await drafts.list(SLUG)).map((d) => d.draft)).toEqual([2, 1]);
  });

  it('takes a new draft when the newest one on disk was edited', async () => {
    const { drafts, b } = await setup();
    await drafts.take(SLUG, 'first');
    await write(b, 'drafts/draft-01/01-one.md', 'Edited copy.');

    expect(await drafts.take(SLUG, 'again')).toBe(2);
  });

  it('never writes over a draft folder the log does not know', async () => {
    const { drafts, b, read } = await setup();
    await write(b, 'drafts/draft-07/01-one.md', 'From an earlier log.');

    expect(await drafts.take(SLUG, 'first')).toBe(8);
    expect(await read('drafts/draft-07/01-one.md')).toBe('From an earlier log.');
  });

  it('takes no draft of a book with no chapter text', async () => {
    const { drafts, b } = await setup();
    await b.fs.deletePath(SLUG, 'chapters');

    expect(await drafts.take(SLUG, 'empty')).toBeNull();
    expect(await drafts.list(SLUG)).toEqual([]);
  });

  it('compares a draft with the manuscript and with a later draft', async () => {
    const { drafts, b } = await setup();
    await drafts.take(SLUG, 'first');
    await write(b, ONE, 'one two three');
    await b.fs.deletePath(SLUG, 'chapters/02-two');
    await write(b, 'chapters/03-three/draft.md', 'new chapter');

    const changes = await drafts.compare(SLUG, 1, 'current');

    expect(changes.map((c) => [c.slug, c.change])).toEqual([
      ['01-one', 'changed'],
      ['02-two', 'removed'],
      ['03-three', 'added'],
    ]);
    const diff = await drafts.chapterDiff(SLUG, 1, 'current', '01-one');
    expect(diff.totalAdditions).toBe(1);
    expect(diff.totalDeletions).toBe(1);
    await drafts.take(SLUG, 'second');
    expect(await drafts.compare(SLUG, 1, 2)).toEqual(changes);
  });

  it('restores a draft, keeping the text it replaces as a new draft', async () => {
    const { drafts, b, read, versions } = await setup();
    const one = await read(ONE);
    const two = await read(TWO);
    await drafts.take(SLUG, 'first');
    await write(b, ONE, 'Rewritten.');
    await write(b, 'chapters/01-one/notes.md', 'Newer note.');
    await b.fs.deletePath(SLUG, 'chapters/02-two');
    await write(b, 'chapters/03-three/draft.md', 'A chapter added later.');

    const result = await drafts.restore(SLUG, 1);

    expect(result).toEqual({ restored: ['01-one', '02-two'], removed: ['03-three'], savedAs: 2 });
    expect(await read(ONE)).toBe(one);
    expect(await read(TWO)).toBe(two);
    expect(await read('chapters/01-one/notes.md')).toBe('Newer note.');
    expect(await b.fs.fileExists(SLUG, 'chapters/03-three')).toBe(false);
    expect(await read('drafts/draft-02/01-one.md')).toBe('Rewritten.');
    expect(await read('drafts/draft-02/03-three.md')).toBe('A chapter added later.');
    expect(versions.snapshotFile).toHaveBeenCalledWith(SLUG, ONE, 'user');
  });

  it('keeps the folder of a removed chapter that holds other files', async () => {
    const { drafts, b, read } = await setup();
    await drafts.take(SLUG, 'first');
    await write(b, 'chapters/03-three/draft.md', 'Later.');
    await write(b, 'chapters/03-three/notes.md', 'Keep me.');

    await drafts.restore(SLUG, 1);

    expect(await b.fs.fileExists(SLUG, 'chapters/03-three/draft.md')).toBe(false);
    expect(await read('chapters/03-three/notes.md')).toBe('Keep me.');
  });

  it('refuses a draft whose copy was changed, and changes nothing', async () => {
    const { drafts, b, read } = await setup();
    await drafts.take(SLUG, 'first');
    await write(b, ONE, 'Current text.');
    await write(b, 'drafts/draft-01/01-one.md', 'Tampered.');

    await expect(drafts.restore(SLUG, 1)).rejects.toThrow(/missing or was changed/);

    expect(await read(ONE)).toBe('Current text.');
    expect(await drafts.list(SLUG)).toHaveLength(1);
  });

  it('refuses while an agent is working', async () => {
    const { drafts, busy } = await setup();
    await drafts.take(SLUG, 'first');
    busy.value = true;

    await expect(drafts.restore(SLUG, 1)).rejects.toThrow(/agent is working/);
  });

  it('refuses a chapter folder that links outside the book', async () => {
    const { drafts, b } = await setup();
    await drafts.take(SLUG, 'first');
    const outside = await makeTempDir();
    await writeFile(path.join(outside, 'draft.md'), 'Not part of the book.');
    await b.fs.deletePath(SLUG, 'chapters/01-one');
    await mkdir(path.join(b.dir, 'chapters'), { recursive: true });
    await symlink(outside, path.join(b.dir, 'chapters', '01-one'), 'junction');

    await expect(drafts.restore(SLUG, 1)).rejects.toThrow(/outside the book/);
    expect(await readFile(path.join(outside, 'draft.md'), 'utf-8')).toBe('Not part of the book.');
  });

  it('writes no draft through a drafts folder that links elsewhere', async () => {
    const { drafts, b } = await setup();
    const outside = await makeTempDir();
    await symlink(outside, path.join(b.dir, 'drafts'), 'junction');

    await expect(drafts.take(SLUG, 'first')).rejects.toThrow(/outside the book/);
    expect(await readdir(outside)).toEqual([]);
  });

  it('refuses a draft number the log does not have', async () => {
    const { drafts } = await setup();

    await expect(drafts.restore(SLUG, 4)).rejects.toThrow('There is no Draft 4.');
  });
});

describe('the run log’s draft events', () => {
  it('forgets a run’s draft when it is reopened, so the next start takes another', async () => {
    const { drafts, pipeline, runLog, runOf, b } = await setup();
    await pipeline.confirmPhaseAdvancement(SLUG, 'revision-plan-1');
    await write(b, ONE, 'Revised.');
    await pipeline.completeRevision(SLUG);
    const run = await runOf('revision');

    await runLog.update(SLUG, async () => [{ e: 'reopened', run: run.id }]);
    expect((await runOf('revision')).draft).toBeUndefined();
    await drafts.ensureRunDraft(SLUG, run.id);

    expect((await runOf('revision')).draft).toBe(2);
  });

  it('drops a drafted event that names a draft the log does not have', async () => {
    const { runLog, runOf } = await setup();
    const run = await runOf('revision');

    await expect(runLog.update(SLUG, async () => [{ e: 'drafted', run: run.id, draft: 3 }])).rejects.toThrow(
      /unknown draft 3/,
    );
  });
});
