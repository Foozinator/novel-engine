import path from 'node:path';
import { lstat, mkdir, readdir, readFile, realpath, rename } from 'node:fs/promises';
import { realpath as realpathCallback } from 'node:fs';
import { promisify } from 'node:util';
import { randomBytes } from 'node:crypto';

/** `realpath.native` returns the on-disk spelling (long names, real case) on Windows. */
const canonicalPath = promisify(realpathCallback.native);

/** Top-level entries the pipeline needs where they are. */
const PROTECTED_TOP_LEVEL = new Set([
  'source',
  'chapters',
  'assets',
  'dist',
  'about.json',
  'pipeline-state.json',
  'pipeline-log.jsonl',
  'drafts',
]);

/** The app owns these: nothing inside them moves either. */
const APP_OWNED_TREES = new Set(['drafts']);

const MAX_PATH_LENGTH = 1000;
const MAX_COUNT_FILES = 200;
const MAX_COUNT_BYTES = 20 * 1024 * 1024;

/** A refusal whose message is meant for the agent. */
export class BookToolError extends Error {}

type Located = {
  /** Absolute path under the real book root, in on-disk spelling where it exists. */
  abs: string;
  /** Path segments below the book root. */
  parts: string[];
  stat: Awaited<ReturnType<typeof lstat>> | null;
};

function checkSegments(parts: string[], input: string): void {
  for (const part of parts) {
    if (
      part.startsWith('.') ||
      /[. ]$/.test(part) ||
      /[:\0]/.test(part) ||
      part.toLowerCase() === 'head'
    ) {
      throw new BookToolError(`"${input}" uses a reserved name.`);
    }
  }
}

function isBelow(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

// One operation at a time, so two parallel calls can't both pass the
// "destination is free" check and then replace one another.
let queue: Promise<unknown> = Promise.resolve();

function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(work, work);
  queue = result.catch(() => undefined);
  return result;
}

/**
 * The file operations agents can't do with Read/Write/Edit: move, trash and
 * word count. Bound to one book folder when constructed; the agent can only
 * name paths inside it.
 *
 * Links are refused, not followed. Nothing is overwritten and nothing is
 * erased: trash moves the entry to `<trashRoot>/<slug>/<stamp>/<path>`,
 * outside every agent file scope.
 */
export class BookFileTools {
  constructor(
    private bookRoot: string,
    private trashRoot: string,
  ) {}

  /** Moves or renames a file or folder. Returns the new absolute path. */
  move(from: string, to: string): Promise<string> {
    return inTurn(async () => {
      const source = await this.locate(from);
      if (!source.stat) throw new BookToolError(`"${from}" does not exist.`);
      const dest = await this.locate(to);
      this.refuseProtected(source, from);
      this.refuseProtected(dest, to);
      if (dest.stat) throw new BookToolError(`"${to}" already exists. Nothing is overwritten.`);
      if (isBelow(source.abs, dest.abs)) throw new BookToolError('A folder cannot be moved into itself.');

      if (source.stat.isDirectory()) {
        await this.refuseLinksInside(source.abs, from);
      } else if (!source.stat.isFile()) {
        throw new BookToolError(`"${from}" is not a regular file or folder.`);
      } else if (path.extname(source.abs).toLowerCase() !== path.extname(dest.abs).toLowerCase()) {
        throw new BookToolError('A move cannot change the file extension.');
      }

      await mkdir(path.dirname(dest.abs), { recursive: true });
      await rename(source.abs, dest.abs);
      return path.join(this.bookRoot, ...dest.parts);
    });
  }

  /** Moves a file or folder to the trash folder. */
  trash(target: string): Promise<void> {
    return inTurn(async () => {
      const source = await this.locate(target);
      if (!source.stat) throw new BookToolError(`"${target}" does not exist.`);
      this.refuseProtected(source, target);

      const stamp = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomBytes(3).toString('hex')}`;
      const dest = path.join(this.trashRoot, path.basename(this.bookRoot), stamp, ...source.parts);
      await mkdir(path.dirname(dest), { recursive: true });
      try {
        await rename(source.abs, dest);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'EXDEV') {
          throw new BookToolError('The trash folder is on another drive, so nothing was moved.');
        }
        throw err;
      }
    });
  }

  /** Word counts, split on whitespace like `wc -w`. */
  async wordCount(targets: string[]): Promise<{ path: string; words: number }[]> {
    if (targets.length === 0 || targets.length > MAX_COUNT_FILES) {
      throw new BookToolError(`Give between 1 and ${MAX_COUNT_FILES} paths.`);
    }
    const counts: { path: string; words: number }[] = [];
    for (const target of targets) {
      const file = await this.locate(target);
      if (!file.stat?.isFile()) throw new BookToolError(`"${target}" is not a file.`);
      if (file.stat.size > MAX_COUNT_BYTES) throw new BookToolError(`"${target}" is too large to count.`);
      const text = await readFile(file.abs, 'utf-8');
      counts.push({ path: target, words: text.match(/\S+/g)?.length ?? 0 });
    }
    return counts;
  }

  private async locate(input: string): Promise<Located> {
    if (!input || input.length > MAX_PATH_LENGTH || input.includes('\0')) {
      throw new BookToolError('A path inside the book is required.');
    }

    if ((await lstat(this.bookRoot)).isSymbolicLink()) {
      throw new BookToolError('The book folder is a link, so file tools are unavailable.');
    }
    const root = await canonicalPath(this.bookRoot);

    let relative = input;
    if (path.isAbsolute(input)) {
      const base = [this.bookRoot, root].find((candidate) => isBelow(candidate, input));
      if (!base) throw new BookToolError(`"${input}" is outside this book.`);
      relative = path.relative(base, input);
    }

    const wanted = relative.split(path.sep === '\\' ? /[\\/]/ : '/').filter((p) => p !== '' && p !== '.');
    if (wanted.includes('..')) throw new BookToolError(`"${input}" is outside this book.`);
    if (wanted.length === 0) throw new BookToolError('The book folder itself cannot be used here.');
    checkSegments(wanted, input);

    let existing = root;
    let stat: Located['stat'] = null;
    let found = 0;
    for (const part of wanted) {
      if (stat && !stat.isDirectory()) throw new BookToolError(`"${input}" runs through a file.`);
      const next = path.join(existing, part);
      try {
        stat = await lstat(next);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
        stat = null;
        break;
      }
      if (stat.isSymbolicLink()) throw new BookToolError(`"${input}" goes through a link.`);
      existing = next;
      found++;
    }

    // Check the on-disk spelling too: on Windows GIT~1 is `.git`, and case varies.
    const real = found === 0 ? root : await canonicalPath(existing);
    if (found > 0 && !isBelow(root, real)) throw new BookToolError(`"${input}" is outside this book.`);
    const parts = [...path.relative(root, real).split(path.sep).filter(Boolean), ...wanted.slice(found)];
    checkSegments(parts, input);

    return { abs: path.join(root, ...parts), parts, stat: found === wanted.length ? stat : null };
  }

  private refuseProtected(entry: Located, input: string): void {
    const top = entry.parts[0]?.toLowerCase();
    if (!top) return;
    if ((entry.parts.length === 1 && PROTECTED_TOP_LEVEL.has(top)) || APP_OWNED_TREES.has(top)) {
      throw new BookToolError(`"${input}" is protected.`);
    }
  }

  /** A relative link would point somewhere else after the move. */
  private async refuseLinksInside(dir: string, input: string): Promise<void> {
    const real = await realpath(dir);
    for (const entry of await readdir(real, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) throw new BookToolError(`"${input}" contains a link.`);
      if (entry.isDirectory()) await this.refuseLinksInside(path.join(real, entry.name), input);
    }
  }
}
