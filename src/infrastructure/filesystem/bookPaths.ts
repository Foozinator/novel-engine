import { lstatSync } from 'node:fs';
import path from 'node:path';
import { isSafePathSegment } from '@domain/constants';

/**
 * Absolute path of `relativePath` inside the book `<booksDir>/<slug>`.
 *
 * Throws when the slug isn't a single folder name, or when the joined path
 * leaves the book folder. Joining (not resolving) keeps the long-standing
 * behaviour for in-book paths: a leading `/` still means the book root.
 * A symlink or junction inside the book, on the way to the path or at its end,
 * is refused: a link could lead anywhere on the machine, and a folder that came
 * from somewhere else may hold one. The book folder itself may be a link.
 */
export function resolveBookPath(booksDir: string, slug: string, relativePath = ''): string {
  if (!isSafePathSegment(slug)) {
    throw new Error(`Invalid book slug: ${JSON.stringify(slug)}`);
  }
  const bookRoot = path.join(booksDir, slug);
  const fullPath = path.join(bookRoot, relativePath);
  if (fullPath !== bookRoot && !fullPath.startsWith(bookRoot + path.sep)) {
    throw new Error(`Path is outside book "${slug}": ${relativePath}`);
  }
  assertNoLinks(bookRoot, fullPath, slug, relativePath);
  return fullPath;
}

/** Throws when an existing part of `fullPath`, below `bookRoot`, is a link. A part that doesn't exist yet is fine. */
function assertNoLinks(bookRoot: string, fullPath: string, slug: string, relativePath: string): void {
  const below = path.relative(bookRoot, fullPath);
  if (!below) return;
  let current = bookRoot;
  for (const part of below.split(path.sep)) {
    current = path.join(current, part);
    let isLink: boolean;
    try {
      isLink = lstatSync(current).isSymbolicLink();
    } catch {
      return; // nothing here yet, or not readable: the operation itself will say so
    }
    if (isLink) {
      throw new Error(`"${relativePath}" in book "${slug}" goes through a link. Spur does not follow links inside a book.`);
    }
  }
}

/**
 * Convert a relative path in the platform's own form (from `fs.watch` or
 * `path.join`) to `/` separators. Only `sep` is converted, so on Linux and
 * macOS a `\` inside a file name stays as it is.
 */
export function toPortablePath(nativeRelativePath: string, sep: string = path.sep): string {
  return sep === '/' ? nativeRelativePath : nativeRelativePath.split(sep).join('/');
}

/** Return `value` if it is a single path segment; throw otherwise. */
export function safeSegment(value: string, what: string): string {
  if (!isSafePathSegment(value)) {
    throw new Error(`Invalid ${what}: ${JSON.stringify(value)}`);
  }
  return value;
}
