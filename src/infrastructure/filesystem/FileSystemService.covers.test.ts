import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeLibrary, type Library } from '../../test/bookFixtures';
import { cleanupTempDirs, makeTempDir } from '../../test/tempDir';

let lib: Library;

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  lib = await makeLibrary(await makeTempDir());
  await lib.service.createBook('Covered');
});

afterEach(async () => {
  await cleanupTempDirs();
  vi.restoreAllMocks();
});

async function makeSourceImage(name: string): Promise<string> {
  const sourcePath = path.join(lib.userDataDir, name);
  await writeFile(sourcePath, 'fake-image-bytes', 'utf-8');
  return sourcePath;
}

describe('saveCoverImage', () => {
  it('copies the image to cover.{ext} in the book root and records it in about.json', async () => {
    const filename = await lib.service.saveCoverImage('covered', await makeSourceImage('art.png'));

    expect(filename).toBe('cover.png');
    expect((await lib.service.getBookMeta('covered')).coverImage).toBe('cover.png');
    expect(await lib.service.getCoverImageAbsolutePath('covered')).toBe(
      path.join(lib.booksDir, 'covered', 'cover.png')
    );
  });

  it('replacing a cover with a different extension removes the old file', async () => {
    await lib.service.saveCoverImage('covered', await makeSourceImage('a.png'));
    await lib.service.saveCoverImage('covered', await makeSourceImage('b.jpg'));

    expect((await lib.service.getBookMeta('covered')).coverImage).toBe('cover.jpg');
    expect(await lib.service.fileExists('covered', 'cover.png')).toBe(false);
    expect(await lib.service.fileExists('covered', 'cover.jpg')).toBe(true);
  });

  it('rejects unsupported image extensions', async () => {
    await expect(
      lib.service.saveCoverImage('covered', await makeSourceImage('doc.pdf'))
    ).rejects.toThrow(/Unsupported image type "\.pdf"/);
  });
});

describe('getCoverImageAbsolutePath', () => {
  it('returns null when no cover is set', async () => {
    expect(await lib.service.getCoverImageAbsolutePath('covered')).toBeNull();
  });

  it('returns null when about.json points at a missing file', async () => {
    await lib.service.updateBookMeta('covered', { coverImage: 'cover.png' });
    expect(await lib.service.getCoverImageAbsolutePath('covered')).toBeNull();
  });
});

describe('cover paths from about.json', () => {
  it.each(['../../keep.jpg', 'linked/keep.jpg'])('replacing the cover leaves %s alone', async (coverImage) => {
    const outside = path.join(lib.userDataDir, 'keep.jpg');
    await writeFile(outside, 'keep');
    // 'junction' works on Windows without extra rights; other platforms ignore it.
    await symlink(lib.userDataDir, path.join(lib.booksDir, 'covered', 'linked'), 'junction');
    await lib.service.updateBookMeta('covered', { coverImage });

    await lib.service.saveCoverImage('covered', await makeSourceImage('new.png'));

    expect(await readFile(outside, 'utf-8')).toBe('keep');
  });

  it('never deletes a file that is not an image', async () => {
    await lib.service.writeFile('covered', 'source/pitch.md', 'pitch');
    await lib.service.updateBookMeta('covered', { coverImage: 'source/pitch.md' });

    await lib.service.saveCoverImage('covered', await makeSourceImage('new.png'));

    expect(await lib.service.readFile('covered', 'source/pitch.md')).toBe('pitch');
  });

  it('does not hand out a cover that links out of the book', async () => {
    const elsewhere = path.join(lib.userDataDir, 'elsewhere');
    await mkdir(elsewhere);
    await writeFile(path.join(elsewhere, 'cover.png'), 'x');
    await symlink(elsewhere, path.join(lib.booksDir, 'covered', 'art'), 'junction');
    await lib.service.updateBookMeta('covered', { coverImage: 'art/cover.png' });

    expect(await lib.service.getCoverImageAbsolutePath('covered')).toBeNull();
  });

  it.skipIf(process.platform === 'win32')('replaces a cover link instead of writing through it', async () => {
    const outside = path.join(lib.userDataDir, 'keep.txt');
    await writeFile(outside, 'keep');
    await symlink(outside, path.join(lib.booksDir, 'covered', 'cover.png'));

    await lib.service.saveCoverImage('covered', await makeSourceImage('new.png'));

    expect(await readFile(outside, 'utf-8')).toBe('keep');
  });
});
