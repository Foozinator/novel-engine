import path from 'node:path';
import os from 'node:os';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync, existsSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BookFileTools } from './bookFileTools';

let base: string;
let book: string;
let trash: string;
let tools: BookFileTools;

function put(relative: string, text = 'one two three'): void {
  mkdirSync(path.dirname(path.join(base, relative)), { recursive: true });
  writeFileSync(path.join(base, relative), text);
}
const read = (relative: string): string => readFileSync(path.join(base, relative), 'utf-8');
// Junctions need no privilege on Windows.
const linkDir = (target: string, link: string): void => symlinkSync(target, link, 'junction');

beforeEach(() => {
  base = mkdtempSync(path.join(os.tmpdir(), 'ne-book-tools-'));
  book = path.join(base, 'books', 'b');
  trash = path.join(base, 'trash');
  put('books/b/about.json', '{}');
  put('books/b/source/project-tasks.md', 'TASKS');
  put('books/b/source/session-handoffs/s1.md', 'HANDOFF');
  put('books/b/chapters/01-a/draft.md');
  put('books/other/secret.md', 'OTHER');
  put('novel-engine.db', 'DB');
  tools = new BookFileTools(book, trash);
});
afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

describe('move', () => {
  it("does Forge's archival: a file and a folder", async () => {
    await tools.move('source/project-tasks.md', 'source/project-tasks-v1.md');
    await tools.move('source/session-handoffs/', 'source/session-handoffs-v1/');
    expect(read('books/b/source/project-tasks-v1.md')).toBe('TASKS');
    expect(read('books/b/source/session-handoffs-v1/s1.md')).toBe('HANDOFF');
    expect(existsSync(path.join(book, 'source/project-tasks.md'))).toBe(false);
    expect(existsSync(path.join(book, 'source/session-handoffs'))).toBe(false);
  });

  it('takes absolute paths inside the book, creates parents, and returns the new path', async () => {
    const dest = path.join(book, 'source', 'archive', 'deep', 'tasks.md');
    expect(await tools.move(path.join(book, 'source', 'project-tasks.md'), dest)).toBe(dest);
    expect(read('books/b/source/archive/deep/tasks.md')).toBe('TASKS');
  });

  it.each([
    '', '.', './', '..', '../other/x.md', 'source/../../other/x.md', '.git/config.md', 'source/.git/x.md',
    '.claude/settings.md', 'HEAD', 'sub/head/x.md', 'source/x.md.', 'source /x.md', 'source/x:y.md', 'a\0b.md',
  ])('refuses the destination %j', async (to) => {
    await expect(tools.move('source/project-tasks.md', to)).rejects.toThrow();
    expect(read('books/b/source/project-tasks.md')).toBe('TASKS');
  });

  it('refuses paths outside the book given absolutely', async () => {
    await expect(tools.move(path.join(base, 'novel-engine.db'), 'x.db')).rejects.toThrow('outside');
    await expect(tools.move('source/project-tasks.md', path.join(base, 'x.md'))).rejects.toThrow('outside');
    await expect(tools.move('source/project-tasks.md', `${book}-sibling/x.md`)).rejects.toThrow('outside');
  });

  it.each(['source', 'chapters', 'about.json'])('keeps %s in place', async (name) => {
    await expect(tools.move(name, `moved${path.extname(name)}`)).rejects.toThrow('protected');
  });

  it('keeps the run log and the draft snapshots where they are', async () => {
    put('books/b/pipeline-log.jsonl', '{}\n');
    put('books/b/drafts/Draft-1/chapters/01.md', 'ONE');
    await expect(tools.move('pipeline-log.jsonl', 'old.jsonl')).rejects.toThrow('protected');
    await expect(tools.trash('pipeline-log.jsonl')).rejects.toThrow('protected');
    await expect(tools.move('drafts/Draft-1', 'source/Draft-1')).rejects.toThrow('protected');
    await expect(tools.trash('drafts/Draft-1/chapters/01.md')).rejects.toThrow('protected');
    await expect(tools.move('source/project-tasks.md', 'drafts/x.md')).rejects.toThrow('protected');
    expect(read('books/b/drafts/Draft-1/chapters/01.md')).toBe('ONE');
  });

  it('never overwrites', async () => {
    put('books/b/source/taken.md', 'TAKEN');
    await expect(tools.move('source/project-tasks.md', 'source/taken.md')).rejects.toThrow('already exists');
    expect(read('books/b/source/taken.md')).toBe('TAKEN');
  });

  it('lets only one of two parallel moves take a destination', async () => {
    put('books/b/source/second.md', 'SECOND');
    const results = await Promise.allSettled([
      tools.move('source/project-tasks.md', 'source/same.md'),
      tools.move('source/second.md', 'source/same.md'),
    ]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    expect(read('books/b/source/second.md')).toBe('SECOND');
  });

  it('never changes an extension', async () => {
    await expect(tools.move('source/project-tasks.md', 'claude.exe')).rejects.toThrow('extension');
  });

  it('refuses a folder moved into itself', async () => {
    await expect(tools.move('chapters/01-a', 'chapters/01-a/inner')).rejects.toThrow('into itself');
  });

  it('refuses links as source, as parent, as destination and inside a moved folder', async () => {
    linkDir(path.join(base, 'books', 'other'), path.join(book, 'source', 'link'));
    await expect(tools.move('source/link/secret.md', 'stolen.md')).rejects.toThrow('link');
    await expect(tools.move('source/project-tasks.md', 'source/link/planted.md')).rejects.toThrow('link');
    await expect(tools.move('source/link', 'source/link-2')).rejects.toThrow('link');
    linkDir(path.join(base, 'books', 'other'), path.join(book, 'chapters', '01-a', 'link'));
    await expect(tools.move('chapters/01-a', 'chapters/02-a')).rejects.toThrow('link');
    expect(read('books/other/secret.md')).toBe('OTHER');
  });

  it('refuses a book folder that is itself a link', async () => {
    const linked = path.join(base, 'books', 'linked');
    linkDir(path.join(base, 'books', 'other'), linked);
    await expect(new BookFileTools(linked, trash).move('secret.md', 'moved.md')).rejects.toThrow('link');
  });
});

describe('trash', () => {
  it('moves to the trash folder instead of erasing', async () => {
    await tools.trash('chapters/01-a');
    expect(existsSync(path.join(book, 'chapters/01-a'))).toBe(false);
    const [stamp] = readdirSync(path.join(trash, 'b'));
    expect(readFileSync(path.join(trash, 'b', stamp, 'chapters/01-a/draft.md'), 'utf-8')).toBe('one two three');
  });

  it.each(['', '.', '..', '/', 'chapters', 'source/', 'about.json', '../other', '../../novel-engine.db'])('refuses %j', async (target) => {
    await expect(tools.trash(target)).rejects.toThrow();
    expect(read('books/other/secret.md')).toBe('OTHER');
    expect(read('books/b/about.json')).toBe('{}');
    expect(existsSync(trash)).toBe(false);
  });

  it('refuses a link, and leaves its target alone', async () => {
    linkDir(path.join(base, 'books', 'other'), path.join(book, 'link'));
    await expect(tools.trash('link')).rejects.toThrow('link');
    expect(read('books/other/secret.md')).toBe('OTHER');
  });
});

describe('wordCount', () => {
  it('counts like wc -w', async () => {
    put('books/b/source/n.md', '  one\ttwo\n\nthree — four\r\n');
    expect(await tools.wordCount(['source/n.md'])).toEqual([{ path: 'source/n.md', words: 5 }]);
  });

  it.each(['../other/secret.md', 'chapters', 'missing.md'])('refuses %j', async (target) => {
    await expect(tools.wordCount([target])).rejects.toThrow();
  });
});
