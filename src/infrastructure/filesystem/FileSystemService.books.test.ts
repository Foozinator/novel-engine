import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FileSystemService } from './FileSystemService';
import { makeLibrary, seedBook, type Library } from '../../test/bookFixtures';
import { cleanupTempDirs, makeTempDir } from '../../test/tempDir';

let lib: Library;

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  lib = await makeLibrary(await makeTempDir());
});

afterEach(async () => {
  await cleanupTempDirs();
  vi.restoreAllMocks();
});

describe('createBook', () => {
  it('creates the full directory skeleton, about.json, and front-matter chapters', async () => {
    const meta = await lib.service.createBook('My Great Novel', 'Jo Author');

    expect(meta.slug).toBe('my-great-novel');
    expect(meta.status).toBe('scaffolded');

    const root = path.join(lib.booksDir, 'my-great-novel');
    for (const dir of ['source', 'chapters', 'assets', 'dist']) {
      expect((await stat(path.join(root, dir))).isDirectory()).toBe(true);
    }

    const about = JSON.parse(await readFile(path.join(root, 'about.json'), 'utf-8'));
    expect(about).toMatchObject({ title: 'My Great Novel', author: 'Jo Author', status: 'scaffolded' });
    expect(about.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(meta.id).toBe(about.id);

    // Copyright + dedication front matter written; no pipeline-gating source files
    const copyright = await readFile(path.join(root, 'chapters', '00-0-copyright', 'draft.md'), 'utf-8');
    expect(copyright).toContain('Copyright © ');
    expect(copyright).toContain('Jo Author');
    const dedication = await readFile(path.join(root, 'chapters', '00-1-dedication', 'draft.md'), 'utf-8');
    expect(dedication).toContain('# Dedication');
    expect(await lib.service.fileExists('my-great-novel', 'source/scene-outline.md')).toBe(false);
  });

  it('sets the new book as active', async () => {
    await lib.service.createBook('First');
    expect(await lib.service.getActiveBookSlug()).toBe('first');
  });

  it.each([
    ['Spaces  And   Gaps', 'spaces-and-gaps'],
    ['Punct!uation? Ma&rks.', 'punct-uation-ma-rks'],
    ['  --Trimmed--  ', 'trimmed'],
    ['Café Überall', 'caf-berall'], // non-ascii letters are dropped, not transliterated
  ])('slugifies %j → %j', async (title, slug) => {
    const meta = await lib.service.createBook(title);
    expect(meta.slug).toBe(slug);
  });

  it('lets two books share a title: the second folder gets -2, and the first is untouched (#148)', async () => {
    const first = await lib.service.createBook('Twin', 'First Author');
    await lib.service.writeFile('twin', 'chapters/01-one/draft.md', 'existing prose');
    const aboutBefore = await readFile(path.join(lib.booksDir, 'twin', 'about.json'), 'utf-8');

    const second = await lib.service.createBook('Twin', 'Second Author');
    const third = await lib.service.createBook('Twin');

    expect([second.slug, third.slug]).toEqual(['twin-2', 'twin-3']);
    expect(new Set([first.id, second.id, third.id]).size).toBe(3);
    expect(await readFile(path.join(lib.booksDir, 'twin', 'about.json'), 'utf-8')).toBe(aboutBefore);
    expect(await lib.service.readFile('twin', 'chapters/01-one/draft.md')).toBe('existing prose');
  });

  it('skips folders that differ only in case, and archived ones', async () => {
    await seedBook(lib, 'Odd-Folder', { title: 'Something Else' });
    await seedBook(lib, 'ghost', { title: 'Ghost' });
    await lib.service.archiveBook('ghost');

    expect((await lib.service.createBook('Odd Folder')).slug).toBe('odd-folder-2');
    expect((await lib.service.createBook('Ghost')).slug).toBe('ghost-2');
  });

  it('creates the books folder when it does not exist yet', async () => {
    const fresh = new FileSystemService(path.join(lib.userDataDir, 'no-books-yet'), lib.userDataDir);
    const meta = await fresh.createBook('First Book');
    expect(meta.slug).toBe('first-book');
  });
});

describe('findTitleConflict', () => {
  it('is always null: titles may repeat, folders get suffixes (#148)', async () => {
    await seedBook(lib, 'alpha', { title: 'Alpha' });
    expect(await lib.service.findTitleConflict('Alpha')).toBeNull();
  });
});

describe('listBooks', () => {
  it('lists books sorted by title with word counts and the active flag', async () => {
    await seedBook(lib, 'zebra', { title: 'Zebra', chapters: { '01-one': 'one two three' } });
    await seedBook(lib, 'apple', { title: 'Apple' });
    await lib.service.setActiveBook('zebra');

    const books = await lib.service.listBooks();

    expect(books.map((b) => b.title)).toEqual(['Apple', 'Zebra']);
    const zebra = books[1];
    expect(zebra.wordCount).toBe(3);
    expect(zebra.isActive).toBe(true);
    expect(books[0].isActive).toBe(false);
  });

  it('ignores underscore/dot directories and skips books with malformed about.json', async () => {
    await seedBook(lib, 'good', { title: 'Good' });
    await seedBook(lib, 'broken', { rawAbout: '{not json' });
    await seedBook(lib, '_archived/old-book', { title: 'Old' });
    await seedBook(lib, '.hidden', { title: 'Hidden' });

    const books = await lib.service.listBooks();
    expect(books.map((b) => b.slug)).toEqual(['good']);
  });

  it('auto-imports a directory without about.json, humanizing the title', async () => {
    await seedBook(lib, 'my-imported-novel', { omitAbout: true });

    const books = await lib.service.listBooks();
    expect(books.length).toBe(1);
    expect(books[0].title).toBe('My Imported Novel');

    // Stub about.json was written — the import is idempotent
    const about = JSON.parse(
      await readFile(path.join(lib.booksDir, 'my-imported-novel', 'about.json'), 'utf-8')
    );
    expect(about.title).toBe('My Imported Novel');
  });

  it('returns [] when the books directory does not exist', async () => {
    const service = new FileSystemService(path.join(lib.userDataDir, 'nonexistent'), lib.userDataDir);
    expect(await service.listBooks()).toEqual([]);
  });
});

describe('active book', () => {
  it('round-trips through active-book.json and defaults to empty', async () => {
    expect(await lib.service.getActiveBookSlug()).toBe('');

    await lib.service.setActiveBook('some-book');
    expect(await lib.service.getActiveBookSlug()).toBe('some-book');
  });

  it('accepts a nonexistent slug without validation', async () => {
    await lib.service.setActiveBook('ghost-book');
    expect(await lib.service.getActiveBookSlug()).toBe('ghost-book');
  });
});

describe('getBookMeta', () => {
  it('throws a descriptive error for a missing book', async () => {
    await expect(lib.service.getBookMeta('nope')).rejects.toThrow(/Book "nope" not found/);
  });

  it('throws for malformed about.json', async () => {
    await seedBook(lib, 'bad', { rawAbout: 'not json at all' });
    await expect(lib.service.getBookMeta('bad')).rejects.toThrow(/malformed about\.json/);
  });

  it.each(['null', '[]', '"text"', '42'])('treats about.json holding %s as malformed', async (rawAbout) => {
    await seedBook(lib, 'not-an-object', { rawAbout });
    await expect(lib.service.getBookMeta('not-an-object')).rejects.toThrow(/malformed about\.json/);
  });
});

describe('updateBookMeta', () => {
  it('updates fields in place when the title (and slug) is unchanged', async () => {
    await lib.service.createBook('Stable Title');
    const updated = await lib.service.updateBookMeta('stable-title', { status: 'first-draft', author: 'New Author' });

    expect(updated.status).toBe('first-draft');
    expect(updated.author).toBe('New Author');
    expect(updated.slug).toBe('stable-title');
  });

  it('ignores unknown keys', async () => {
    await lib.service.createBook('Guarded');
    await lib.service.updateBookMeta('guarded', { rogue: 'value' } as never);

    const about = JSON.parse(await readFile(path.join(lib.booksDir, 'guarded', 'about.json'), 'utf-8'));
    expect(about).not.toHaveProperty('rogue');
  });

  it('keeps the folder, id and active book when the title changes (#148)', async () => {
    const created = await lib.service.createBook('Old Name'); // becomes active
    const updated = await lib.service.updateBookMeta('old-name', { title: 'New Name' });

    expect(updated.title).toBe('New Name');
    expect(updated.slug).toBe('old-name');
    expect(updated.id).toBe(created.id);
    expect((await stat(path.join(lib.booksDir, 'old-name'))).isDirectory()).toBe(true);
    await expect(stat(path.join(lib.booksDir, 'new-name'))).rejects.toThrow();
    expect(await lib.service.getActiveBookSlug()).toBe('old-name');
  });

  it('ignores an attempt to change the id or slug', async () => {
    const created = await lib.service.createBook('Fixed');
    const updated = await lib.service.updateBookMeta('fixed', { id: 'other', slug: 'other' });

    expect(updated).toMatchObject({ id: created.id, slug: 'fixed' });
    expect((await lib.service.getBookMeta('fixed')).id).toBe(created.id);
  });

  it('allows two books with the same title', async () => {
    await lib.service.createBook('Alpha');
    await lib.service.createBook('Beta');

    const updated = await lib.service.updateBookMeta('beta', { title: 'Alpha' });
    expect(updated.title).toBe('Alpha');
    expect(updated.slug).toBe('beta');
  });

  describe('keeps keys that BookMeta does not model', () => {
    // Shaped like what Spark writes; later agents read these keys.
    const agentKeys = {
      genre: 'Fantasy',
      subgenre: 'Cozy fantasy',
      audience: { age: 'adult', readers: ['cozy', 'found family'] },
      compTitles: [{ title: 'Comp One', author: 'A. Writer', year: 2022 }],
    };
    const known = {
      title: 'Kept',
      author: 'Jo Author',
      status: 'first-draft',
      created: '2026-01-01T00:00:00.000Z',
      coverImage: '',
    };

    beforeEach(async () => {
      // One agent key ahead of the known fields, the rest after them.
      const { genre, ...laterKeys } = agentKeys;
      await seedBook(lib, 'kept', { rawAbout: JSON.stringify({ genre, ...known, ...laterKeys }) });
    });

    async function readAbout(slug: string): Promise<Record<string, unknown>> {
      return JSON.parse(await readFile(path.join(lib.booksDir, slug, 'about.json'), 'utf-8'));
    }

    it.each([
      {
        change: 'a status change',
        run: () => lib.service.updateBookMeta('kept', { status: 'revision-1' }),
        slug: 'kept',
        expected: { status: 'revision-1' },
      },
      {
        change: 'a rename',
        run: () => lib.service.updateBookMeta('kept', { title: 'Kept Renamed' }),
        slug: 'kept',
        expected: { title: 'Kept Renamed' },
      },
      {
        change: 'a cover change',
        run: async () => {
          const art = path.join(lib.userDataDir, 'art.png');
          await writeFile(art, 'fake-image-bytes', 'utf-8');
          await lib.service.saveCoverImage('kept', art);
        },
        slug: 'kept',
        expected: { coverImage: 'cover.png' },
      },
    ])('through $change', async ({ run, slug, expected }) => {
      await run();

      const about = await readAbout(slug);
      expect(about).toEqual({ ...known, ...agentKeys, ...expected });
      // Keys stay where they were, so a diff of about.json shows only the change.
      expect(Object.keys(about)).toEqual(['genre', 'title', 'author', 'status', 'created', 'coverImage', 'subgenre', 'audience', 'compTitles']);
    });

    it('adds known fields missing from the file', async () => {
      await seedBook(lib, 'sparse', { rawAbout: JSON.stringify({ title: 'Sparse', genre: 'Horror' }) });

      await lib.service.updateBookMeta('sparse', { status: 'outlining' });

      expect(await readAbout('sparse')).toEqual({
        title: 'Sparse',
        genre: 'Horror',
        author: '',
        status: 'outlining',
        created: '',
        coverImage: '',
      });
    });
  });
});

describe('ensureBookIds', () => {
  const idOf = async (slug: string, archived = false): Promise<unknown> =>
    JSON.parse(
      await readFile(path.join(lib.booksDir, ...(archived ? ['_archived'] : []), slug, 'about.json'), 'utf-8'),
    ).id;

  it('mints an id for books without one, live and archived, keeping every other key', async () => {
    await seedBook(lib, 'old', { rawAbout: JSON.stringify({ title: 'Old', genre: 'Horror' }) });
    await seedBook(lib, 'gone', { title: 'Gone' });
    await lib.service.archiveBook('gone');

    expect(await lib.service.ensureBookIds(() => false)).toBe(2);

    expect(await idOf('old')).toMatch(/^[0-9a-f-]{36}$/);
    expect(await idOf('gone', true)).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.parse(await readFile(path.join(lib.booksDir, 'old', 'about.json'), 'utf-8'))).toMatchObject({
      title: 'Old',
      genre: 'Horror',
    });
  });

  it('is idempotent', async () => {
    await seedBook(lib, 'old', { title: 'Old' });
    await lib.service.ensureBookIds(() => false);
    const id = await idOf('old');

    expect(await lib.service.ensureBookIds(() => false)).toBe(0);
    expect(await idOf('old')).toBe(id);
  });

  it('gives a copied folder a new id: the one with history keeps it', async () => {
    const same = (created: string) => JSON.stringify({ id: 'dup', title: 'Copy', created });
    await seedBook(lib, 'a-older', { rawAbout: same('2026-01-01T00:00:00.000Z') });
    await seedBook(lib, 'b-newer', { rawAbout: same('2026-02-01T00:00:00.000Z') });

    await lib.service.ensureBookIds((slug) => slug === 'b-newer');

    expect(await idOf('b-newer')).toBe('dup');
    expect(await idOf('a-older')).not.toBe('dup');
  });

  it('with no history anywhere, the older created keeps the id', async () => {
    const same = (created: string) => JSON.stringify({ id: 'dup', title: 'Copy', created });
    await seedBook(lib, 'a-newer', { rawAbout: same('2026-02-01T00:00:00.000Z') });
    await seedBook(lib, 'b-older', { rawAbout: same('2026-01-01T00:00:00.000Z') });

    await lib.service.ensureBookIds(() => false);

    expect(await idOf('b-older')).toBe('dup');
    expect(await idOf('a-newer')).not.toBe('dup');
  });

  it('skips folders with a missing or malformed about.json', async () => {
    await seedBook(lib, 'no-about', { omitAbout: true });
    await seedBook(lib, 'bad-about', { rawAbout: '{not json' });

    expect(await lib.service.ensureBookIds(() => false)).toBe(0);
    expect(await readFile(path.join(lib.booksDir, 'bad-about', 'about.json'), 'utf-8')).toBe('{not json');
  });
});

describe('ensureBookId', () => {
  it('returns the saved id, or mints and saves one', async () => {
    await seedBook(lib, 'has', { rawAbout: JSON.stringify({ id: 'x-1', title: 'Has' }) });
    await seedBook(lib, 'lacks', { title: 'Lacks' });

    expect(await lib.service.ensureBookId('has')).toBe('x-1');
    const minted = await lib.service.ensureBookId('lacks');
    expect(minted).toMatch(/^[0-9a-f-]{36}$/);
    expect(await lib.service.ensureBookId('lacks')).toBe(minted);
  });
});

describe('about.json writes', () => {
  it('concurrent updateBookMeta, ensureBookId and ensureBookIds lose nothing and leave no temp files', async () => {
    await seedBook(lib, 'busy', { rawAbout: JSON.stringify({ title: 'Busy', genre: 'Horror' }) });

    await Promise.all([
      lib.service.updateBookMeta('busy', { title: 'Busier' }),
      lib.service.ensureBookId('busy'),
      lib.service.ensureBookIds(() => false),
      lib.service.updateBookMeta('busy', { author: 'Jo' }),
    ]);

    const about = JSON.parse(await readFile(path.join(lib.booksDir, 'busy', 'about.json'), 'utf-8'));
    expect(about).toMatchObject({ title: 'Busier', author: 'Jo', genre: 'Horror' });
    expect(about.id).toMatch(/^[0-9a-f-]{36}$/);
    const { readdir } = await import('node:fs/promises');
    expect((await readdir(path.join(lib.booksDir, 'busy'))).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });
});
