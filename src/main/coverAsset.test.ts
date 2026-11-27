import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanupTempDirs, makeTempDir } from '../test/tempDir';
import { resolveCoverPath } from './coverAsset';

afterEach(cleanupTempDirs);

async function booksWith(about: unknown): Promise<string> {
  const booksDir = await makeTempDir();
  fs.mkdirSync(path.join(booksDir, 'my-book'));
  if (about !== undefined) {
    fs.writeFileSync(path.join(booksDir, 'my-book', 'about.json'), typeof about === 'string' ? about : JSON.stringify(about));
  }
  return booksDir;
}

describe('resolveCoverPath', () => {
  it('returns the cover inside the book', async () => {
    const booksDir = await booksWith({ coverImage: 'cover.png' });
    expect(resolveCoverPath(booksDir, 'my-book')).toBe(path.join(booksDir, 'my-book', 'cover.png'));
  });

  it('returns null when there is no cover, no about.json, or the file is malformed', async () => {
    expect(resolveCoverPath(await booksWith({}), 'my-book')).toBeNull();
    expect(resolveCoverPath(await booksWith(undefined), 'my-book')).toBeNull();
    expect(resolveCoverPath(await booksWith('{not json'), 'my-book')).toBeNull();
  });

  it('refuses a cover that points outside the book, and a slug that escapes the books folder', async () => {
    expect(resolveCoverPath(await booksWith({ coverImage: '../../etc/passwd' }), 'my-book')).toBeNull();
    expect(resolveCoverPath(await booksWith({ coverImage: 'cover.png' }), '../..')).toBeNull();
  });

  it('treats an absolute cover path as relative to the book, so it stays inside it', async () => {
    const booksDir = await booksWith({ coverImage: '/etc/passwd' });
    expect(resolveCoverPath(booksDir, 'my-book')).toBe(path.join(booksDir, 'my-book', 'etc', 'passwd'));
  });
});
