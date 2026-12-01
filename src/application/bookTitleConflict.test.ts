/**
 * #79 refused a title that matched an existing book. #148 reversed that: the
 * folder is chosen once and a taken folder gets -2, -3, so titles may repeat.
 * Creating or importing a book with an existing title must leave the existing
 * book untouched.
 *
 * Runs the real FileSystemService, ManuscriptImportService, SeriesImportService
 * and SeriesService against a temp data folder and compares the whole folder
 * before and after each refused call.
 */
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DetectedChapter } from '@domain/types';
import { PITCH_ROOM_SLUG } from '@domain/constants';
import { SeriesService } from '@infra/series/SeriesService';
import { ManuscriptImportService } from './ManuscriptImportService';
import { SeriesImportService } from './SeriesImportService';
import { makeLibrary, seedBook, type Library } from '../test/bookFixtures';
import { cleanupTempDirs, makeTempDir } from '../test/tempDir';

let lib: Library;
let manuscriptImport: ManuscriptImportService;
let seriesImport: SeriesImportService;

const CHAPTERS: DetectedChapter[] = [
  { index: 0, title: 'Opening', startLine: 0, endLine: 2, wordCount: 3, content: '# Opening\n\nNew draft text.' },
];

/** Every file and folder under `root`, keyed by relative path; file values are their bytes. */
async function snapshot(root: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const walk = async (dir: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(root, full);
      if (entry.isDirectory()) {
        out.set(`${rel}/`, '');
        await walk(full);
      } else {
        out.set(rel, (await readFile(full)).toString('base64'));
      }
    }
  };
  await walk(root);
  return out;
}

async function expectRefusedWithoutChanges(attempt: () => Promise<unknown>, message: RegExp): Promise<void> {
  const before = await snapshot(lib.userDataDir);
  await expect(attempt()).rejects.toThrow(message);
  expect(await snapshot(lib.userDataDir)).toEqual(before);
}

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  lib = await makeLibrary(await makeTempDir());
  manuscriptImport = new ManuscriptImportService(lib.service, '/unused/pandoc');
  seriesImport = new SeriesImportService(manuscriptImport, new SeriesService(lib.userDataDir), lib.service);

  // A live book well past scaffolding, with a cover and prose of its own
  await seedBook(lib, 'twin', {
    title: 'Twin',
    author: 'First Author',
    status: 'revision-1',
    chapters: { '01-opening': 'The original opening.', '02-middle': 'The original middle.' },
    files: { 'source/pitch.md': '# Twin\n\nThe first story.', 'cover.jpg': 'not really a jpeg' },
  });
  // An archived book
  await seedBook(lib, 'ghost', { title: 'Ghost', chapters: { '01-one': 'Archived prose.' } });
  await lib.service.archiveBook('ghost');
  await lib.service.setActiveBook('twin');
});

afterEach(async () => {
  await cleanupTempDirs();
  vi.restoreAllMocks();
});

describe.each([
  ['the same title', 'Twin', 'twin-2'],
  ['a title differing only in case and punctuation', 'TWIN!', 'twin-2'],
  ["an archived book's title", 'Ghost', 'ghost-2'],
])('%s', (_label, title, expectedSlug) => {
  const existing = (): string => (expectedSlug.startsWith('ghost') ? path.join(lib.booksDir, '_archived', 'ghost') : path.join(lib.booksDir, 'twin'));

  it('new book: createBook gets its own folder and leaves the existing book alone', async () => {
    const before = await snapshot(existing());
    const meta = await lib.service.createBook(title, 'Someone');
    expect(meta.slug).toBe(expectedSlug);
    expect(await snapshot(existing())).toEqual(before);
  });

  it('manuscript import: commit gets its own folder and leaves the existing book alone', async () => {
    const before = await snapshot(existing());
    const result = await manuscriptImport.commit({ title, author: 'Someone', chapters: CHAPTERS });
    expect(result.bookSlug).toBe(expectedSlug);
    expect(await snapshot(existing())).toEqual(before);
  });

  it('pitch promotion: promotePitchToBook gets its own folder', async () => {
    const draftDir = path.join(lib.booksDir, PITCH_ROOM_SLUG, 'drafts', 'conv-1', 'source');
    await mkdir(draftDir, { recursive: true });
    await writeFile(path.join(draftDir, 'pitch.md'), `# ${title}\n\nA new idea.`, 'utf-8');
    const before = await snapshot(existing());

    const promoted = await lib.service.promotePitchToBook('conv-1');

    expect(promoted.slug).toBe(expectedSlug);
    expect(await snapshot(existing())).toEqual(before);
  });
});

describe('series import with repeated volume titles', () => {
  it('refuses the batch and names the repeated volume', async () => {
    await expectRefusedWithoutChanges(
      () =>
        seriesImport.commit({
          seriesName: 'The Saga',
          existingSeriesSlug: null,
          author: 'Someone',
          volumes: [
            { volumeNumber: 1, title: 'Book One', chapters: CHAPTERS },
            { volumeNumber: 2, title: 'Book one.', chapters: CHAPTERS },
          ],
        }),
      /Volume 2: Volume 1 has the same title/,
    );
  });
});

describe('choosing another title', () => {
  it('pitch promotion and restore accept a replacement title and leave the existing book alone', async () => {
    const twinBefore = await snapshot(path.join(lib.booksDir, 'twin'));

    const draftDir = path.join(lib.booksDir, PITCH_ROOM_SLUG, 'drafts', 'conv-1', 'source');
    await mkdir(draftDir, { recursive: true });
    await writeFile(path.join(draftDir, 'pitch.md'), '# Twin\n\nA new idea.', 'utf-8');
    const promoted = await lib.service.promotePitchToBook('conv-1', 'Twin, Second Draft');
    expect(promoted).toMatchObject({ slug: 'twin-second-draft', title: 'Twin, Second Draft' });
    expect(await lib.service.readFile('twin-second-draft', 'source/pitch.md')).toBe('# Twin\n\nA new idea.');

    await mkdir(path.join(lib.booksDir, '_pitches'), { recursive: true });
    await writeFile(path.join(lib.booksDir, '_pitches', 'ghost.md'), '---\ntitle: Ghost\n---\n# Ghost\n', 'utf-8');
    const restored = await lib.service.restorePitch('ghost', '  Ghost Returns  ');
    expect(restored).toMatchObject({ slug: 'ghost-returns', title: 'Ghost Returns' });

    expect(await snapshot(path.join(lib.booksDir, 'twin'))).toEqual(twinBefore);
  });
});
