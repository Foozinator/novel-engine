import { readFileSync } from 'node:fs';
import { resolveBookPath } from '@infra/filesystem';

/**
 * Absolute path of a book's cover image, or `null` when there is none.
 *
 * Shared by the desktop `novel-asset://cover/<slug>` handler and the server's
 * `/asset/cover/<slug>` route (#73), so both apply the same containment check:
 * the slug and the `coverImage` in about.json must resolve inside the book.
 * A bad slug, a missing or malformed about.json, or a cover outside the book
 * all return `null`.
 */
export function resolveCoverPath(booksDir: string, bookSlug: string): string | null {
  try {
    const aboutPath = resolveBookPath(booksDir, bookSlug, 'about.json');
    const about = JSON.parse(readFileSync(aboutPath, 'utf-8')) as { coverImage?: string };
    if (!about.coverImage) return null;
    // Throws if coverImage points outside the book.
    return resolveBookPath(booksDir, bookSlug, about.coverImage);
  } catch {
    return null;
  }
}
