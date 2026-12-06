import type { IDatabaseService, IFileSystemService } from '@domain/interfaces';

/**
 * Gives every book an id in about.json, then rebuilds the `books` table from
 * the live and archived books and backfills `book_id` on history rows (#148).
 * Idempotent. Returns the folders that history rows point at but no book has;
 * those rows are kept, not deleted.
 */
export async function syncBooks(fs: IFileSystemService, db: IDatabaseService): Promise<string[]> {
  await fs.ensureBookIds((slug) => db.hasBookHistory(slug));
  const [live, archived] = await Promise.all([fs.listBooks(), fs.listArchivedBooks()]);
  return db.syncBooks(
    [...live, ...archived]
      .filter((b) => b.id)
      .map((b) => ({ id: b.id, folder: b.slug, title: b.title })),
  );
}
