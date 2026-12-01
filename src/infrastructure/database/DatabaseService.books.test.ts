import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseService } from './DatabaseService';
import { makeDb } from '../../test/db';

let db: DatabaseService;

const raw = (): Database.Database => (db as unknown as { db: Database.Database }).db;
const count = (sql: string): number => (raw().prepare(sql).get() as { n: number }).n;

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  db = makeDb();
});

afterEach(() => {
  db.close();
  vi.restoreAllMocks();
});

function conv(id: string, bookSlug: string): void {
  raw()
    .prepare(`INSERT INTO conversations (id, book_slug, agent_name) VALUES (?, ?, 'Spark')`)
    .run(id, bookSlug);
}

describe('syncBooks', () => {
  it('backfills book_id and reports orphan folders without deleting their rows', () => {
    conv('c1', 'moby');
    conv('c2', 'lost-folder');
    db.recordWordCountSnapshot('moby', 10, 1);

    const orphans = db.syncBooks([{ id: 'id-moby', folder: 'moby', title: 'Moby' }]);

    expect(orphans).toEqual(['lost-folder']);
    expect(count(`SELECT COUNT(*) AS n FROM conversations`)).toBe(2);
    expect(count(`SELECT COUNT(*) AS n FROM conversations WHERE book_id = 'id-moby'`)).toBe(1);
    expect(count(`SELECT COUNT(*) AS n FROM word_count_snapshots WHERE book_id = 'id-moby'`)).toBe(1);
  });

  it('is idempotent, and a title change leaves history in place', () => {
    conv('c1', 'moby');
    db.syncBooks([{ id: 'id-moby', folder: 'moby', title: 'Moby' }]);

    expect(db.syncBooks([{ id: 'id-moby', folder: 'moby', title: 'Moby Dick' }])).toEqual([]);

    expect(db.listConversations('moby')).toHaveLength(1);
    expect(raw().prepare(`SELECT title FROM books WHERE id = 'id-moby'`).get()).toEqual({ title: 'Moby Dick' });
    expect(db.hasBookHistory('moby')).toBe(true);
    expect(db.hasBookHistory('nope')).toBe(false);
  });

  it('keeps the pseudo-books, and their rows get book_id', () => {
    conv('c1', '__pitch-room__');
    expect(db.syncBooks([])).toEqual([]);
    expect(count(`SELECT COUNT(*) AS n FROM books`)).toBe(2);
    expect(raw().prepare(`SELECT book_id FROM conversations WHERE id = 'c1'`).get()).toEqual({
      book_id: 'pseudo-pitch-room',
    });
  });

  it('keeps book_id on rows whose folder vanished from disk (#148 review)', () => {
    conv('c1', 'foo');
    db.syncBooks([{ id: 'id-foo', folder: 'foo', title: 'Foo' }]);

    expect(db.syncBooks([{ id: 'id-foo', folder: 'foo-v2', title: 'Foo' }])).toEqual([]);

    expect(raw().prepare(`SELECT book_id FROM conversations WHERE id = 'c1'`).get()).toEqual({ book_id: 'id-foo' });
  });

  it('warns when a book cannot be registered', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    db.syncBooks([
      { id: 'id-1', folder: 'foo', title: 'Foo' },
      { id: 'id-1', folder: 'foo-copy', title: 'Foo' },
    ]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"foo-copy"'));
  });
});
