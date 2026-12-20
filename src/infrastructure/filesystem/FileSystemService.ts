import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { IFileSystemService } from '@domain/interfaces';
import type {
  BookMeta,
  BookStatus,
  BookSummary,
  BookTitleConflict,
  FileEntry,
  FileManifestItem,
  ManuscriptAssembly,
  PitchDraft,
  ProjectManifest,
  RecentFile,
  ShelvedPitch,
  ShelvedPitchMeta,
} from '@domain/types';
import {
  CLAUDE_PROJECT_CONFIG_DIR,
  PITCH_ROOM_SLUG,
  bookTitleFromPitch,
  describeBookTitleConflict,
  isTextFilePath,
  slugifyBookTitle,
  DRAFTS_DIR,
} from '@domain/constants';
import { resolveBookPath, safeSegment, toPortablePath } from './bookPaths';

const VALID_COVER_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);

/** Bytes read from an existing file to decide whether it is text (git reads 8000). */
const TEXT_SNIFF_BYTES = 8192;

/**
 * True when the file at `absPath` exists and its first bytes hold a NUL or
 * are not valid UTF-8. Missing files and directories count as not binary.
 */
async function looksBinary(absPath: string): Promise<boolean> {
  let handle: fs.FileHandle;
  try {
    handle = await fs.open(absPath, 'r');
  } catch {
    return false;
  }
  try {
    const sample = Buffer.alloc(TEXT_SNIFF_BYTES);
    const { bytesRead } = await handle.read(sample, 0, TEXT_SNIFF_BYTES, 0);
    const bytes = sample.subarray(0, bytesRead);
    if (bytes.includes(0)) return true;
    try {
      // A full sample may end mid-character; stream mode leaves that tail undecoded.
      new TextDecoder('utf-8', { fatal: true }).decode(bytes, {
        stream: bytesRead === TEXT_SNIFF_BYTES,
      });
      return false;
    } catch {
      return true;
    }
  } catch {
    return false; // EISDIR and the like: let the write itself report it
  } finally {
    await handle.close();
  }
}

const KNOWN_BOOK_META_KEYS: ReadonlySet<keyof BookMeta> = new Set([
  'id',
  'slug',
  'title',
  'author',
  'status',
  'created',
  'coverImage',
]);

/** True when `target` exists and, with links resolved, is `root` or inside it. */
async function isReallyInside(root: string, target: string): Promise<boolean> {
  try {
    const [realRoot, realTarget] = await Promise.all([fs.realpath(root), fs.realpath(target)]);
    return realTarget === realRoot || realTarget.startsWith(realRoot + path.sep);
  } catch {
    return false;
  }
}

/**
 * False when a book path leads outside its book through a link. A path that
 * does not exist yet is judged by its nearest existing folder.
 */
export async function staysInBook(booksDir: string, bookSlug: string, relativePath: string): Promise<boolean> {
  const root = resolveBookPath(booksDir, bookSlug);
  let target: string;
  try {
    target = resolveBookPath(booksDir, bookSlug, relativePath);
  } catch {
    return false; // outside the book, or through a link
  }
  while (target !== root && !(await fs.lstat(target).then(() => true, () => false))) {
    target = path.dirname(target);
  }
  return isReallyInside(root, target);
}

export class FileSystemService implements IFileSystemService {
  /** Tail of the pending about.json writes per file, so read-modify-write cycles run one at a time. */
  private aboutLocks = new Map<string, Promise<unknown>>();

  constructor(
    private booksDir: string,
    private userDataDir: string,
  ) {}

  private withAboutLock<T>(aboutPath: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.aboutLocks.get(aboutPath) ?? Promise.resolve();
    const run = prev.then(fn, fn);
    const tail = run.catch(() => undefined);
    this.aboutLocks.set(aboutPath, tail);
    void tail.then(() => {
      if (this.aboutLocks.get(aboutPath) === tail) this.aboutLocks.delete(aboutPath);
    });
    return run;
  }

  getBooksPath(): string {
    return this.booksDir;
  }

  getAuthorProfilePath(): string {
    return path.join(this.userDataDir, 'author-profile.md');
  }

  // ── Books ─────────────────────────────────────────────────────────

  async listBooks(): Promise<BookSummary[]> {
    const activeSlug = await this.getActiveBookSlug();

    let entries: string[];
    try {
      entries = await fs.readdir(this.booksDir);
    } catch {
      // ENOENT — books directory doesn't exist yet
      return [];
    }

    const summaries: BookSummary[] = [];

    for (const entry of entries) {
      if (entry.startsWith('_') || entry.startsWith('.')) continue;
      if (entry === PITCH_ROOM_SLUG) continue;

      const entryPath = path.join(this.booksDir, entry);
      const stat = await fs.stat(entryPath).catch(() => null);
      if (!stat || !stat.isDirectory()) continue;

      const aboutPath = path.join(entryPath, 'about.json');

      let meta: BookMeta;
      try {
        const raw = await fs.readFile(aboutPath, 'utf-8');
        const parsed = JSON.parse(raw) as Record<string, unknown>;

        meta = this.toBookMeta(entry, parsed);
      } catch (err) {
        const isNotFound = (err as NodeJS.ErrnoException).code === 'ENOENT';
        if (!isNotFound) {
          // about.json exists but is malformed — skip to avoid clobbering user data
          continue;
        }
        // about.json is absent — auto-import this directory as a new book
        meta = await this.importExternalBookDirectory(entry, entryPath, aboutPath);
      }

      const wordCount = await this.countWords(entry);

      summaries.push({
        ...meta,
        wordCount,
        isActive: entry === activeSlug,
      });
    }

    summaries.sort((a, b) => a.title.localeCompare(b.title));
    return summaries;
  }

  async getActiveBookSlug(): Promise<string> {
    const filePath = path.join(this.userDataDir, 'active-book.json');
    try {
      const raw = await fs.readFile(filePath, 'utf-8');
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return String(parsed.book ?? '');
    } catch {
      // ENOENT or malformed JSON — no active book selected
      return '';
    }
  }

  async setActiveBook(slug: string): Promise<void> {
    const filePath = path.join(this.userDataDir, 'active-book.json');
    await fs.writeFile(filePath, JSON.stringify({ book: slug }, null, 2), 'utf-8');
  }

  async createBook(title: string, author?: string): Promise<BookMeta> {
    // The folder is chosen once, here, and never follows the title (#148).
    // Two books may share a title: a taken folder gets -2, -3, ...
    await fs.mkdir(this.booksDir, { recursive: true });
    const base = this.slugify(title) || 'untitled';
    const taken = await this.takenFolderNames();
    let slug = base;
    for (let n = 2; taken.has(slug.toLowerCase()); n++) slug = `${base}-${n}`;
    const bookRoot = resolveBookPath(this.booksDir, slug);

    // Claim the folder with a non-recursive mkdir, so a folder that appeared
    // after the check above fails with EEXIST instead of being reused.
    try {
      await fs.mkdir(bookRoot);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'EEXIST') {
        throw new Error(`Cannot create book: folder "${slug}" appeared while creating it. Try again.`);
      }
      throw err;
    }

    // Create directory tree
    await fs.mkdir(path.join(bookRoot, 'source'), { recursive: true });
    await fs.mkdir(path.join(bookRoot, 'chapters'), { recursive: true });
    await fs.mkdir(path.join(bookRoot, 'assets'), { recursive: true });
    await fs.mkdir(path.join(bookRoot, 'dist'), { recursive: true });

    const meta: BookMeta = {
      id: randomUUID(),
      slug,
      title,
      author: author ?? '',
      status: 'scaffolded',
      created: new Date().toISOString(),
      coverImage: '',
    };

    // Write about.json
    await fs.writeFile(
      path.join(bookRoot, 'about.json'),
      JSON.stringify(
        { id: meta.id, title: meta.title, author: meta.author, status: meta.status, created: meta.created, coverImage: meta.coverImage },
        null,
        2,
      ),
      'utf-8',
    );

    // NOTE: Do NOT create starter source files that serve as pipeline phase
    // completion gates. `scene-outline.md` in particular gates the "scaffold"
    // phase — creating it here would mark scaffold as immediately "complete"
    // before the user has actually done any work with Verity.

    await fs.mkdir(path.join(bookRoot, 'chapters', '00-0-copyright'), { recursive: true });
    await fs.writeFile(
      path.join(bookRoot, 'chapters', '00-0-copyright', 'draft.md'),
      this.generateCopyrightContent(meta.title, meta.author),
      'utf-8',
    );

    await fs.mkdir(path.join(bookRoot, 'chapters', '00-1-dedication'), { recursive: true });
    await fs.writeFile(
      path.join(bookRoot, 'chapters', '00-1-dedication', 'draft.md'),
      '# Dedication\n\n',
      'utf-8',
    );

    // Set as active book
    await this.setActiveBook(slug);

    return meta;
  }

  /**
   * Always null. A book's folder is chosen once and a taken folder gets a
   * numeric suffix, so a title can no longer collide with another book (#148).
   * Kept so callers that warn before creating still work.
   */
  async findTitleConflict(_title: string): Promise<BookTitleConflict | null> {
    return null;
  }

  /** Lower-cased folder names in use, live and archived, reserved ones included. */
  private async takenFolderNames(): Promise<Set<string>> {
    const taken = new Set<string>();
    for (const dir of [this.booksDir, path.join(this.booksDir, '_archived')]) {
      try {
        for (const entry of await fs.readdir(dir)) taken.add(entry.toLowerCase());
      } catch {
        // ENOENT: no books, or no archive, yet
      }
    }
    return taken;
  }

  /** Title in `<bookDir>/about.json`, or null when it is missing or unreadable. */
  private async readTitle(bookDir: string): Promise<string | null> {
    try {
      const raw = await fs.readFile(path.join(bookDir, 'about.json'), 'utf-8');
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return typeof parsed.title === 'string' ? parsed.title : null;
    } catch {
      return null;
    }
  }

  /**
   * Reads a book's about.json as a plain object, keeping every key. Throws if
   * the file is missing, isn't valid JSON, or isn't a JSON object.
   */
  private async readAboutJson(slug: string): Promise<Record<string, unknown>> {
    const aboutPath = resolveBookPath(this.booksDir, slug, 'about.json');
    let raw: string;
    try {
      raw = await fs.readFile(aboutPath, 'utf-8');
    } catch {
      throw new Error(`Book "${slug}" not found: about.json does not exist at ${aboutPath}`);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error(`Book "${slug}" has malformed about.json at ${aboutPath}`);
    }
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`Book "${slug}" has malformed about.json at ${aboutPath}`);
    }
    return parsed as Record<string, unknown>;
  }

  private toBookMeta(slug: string, about: Record<string, unknown>): BookMeta {
    return {
      id: typeof about.id === 'string' ? about.id : '',
      slug,
      title: String(about.title ?? ''),
      author: String(about.author ?? ''),
      status: String(about.status ?? 'scaffolded') as BookStatus,
      created: String(about.created ?? ''),
      coverImage: String(about.coverImage ?? ''),
    };
  }

  async getBookMeta(slug: string): Promise<BookMeta> {
    return this.toBookMeta(slug, await this.readAboutJson(slug));
  }

  async updateBookMeta(slug: string, partial: Partial<BookMeta>): Promise<BookMeta> {
    const aboutPath = resolveBookPath(this.booksDir, slug, 'about.json');
    return this.withAboutLock(aboutPath, () => this.updateBookMetaLocked(slug, partial));
  }

  private async updateBookMetaLocked(slug: string, partial: Partial<BookMeta>): Promise<BookMeta> {
    // Keep the whole parsed file: agents add keys BookMeta doesn't model
    // (genre, subgenre, audience, comp titles) and later agents read them.
    const about = await this.readAboutJson(slug);
    const existing = this.toBookMeta(slug, about);

    // The folder and the id never follow the title (#148), so slug and id are
    // not editable here.
    for (const key of Object.keys(partial) as (keyof BookMeta)[]) {
      if (key === 'slug' || key === 'id') continue;
      if (KNOWN_BOOK_META_KEYS.has(key) && partial[key] !== undefined) {
        (existing as Record<string, unknown>)[key] = partial[key];
      }
    }

    const aboutPath = resolveBookPath(this.booksDir, slug, 'about.json');
    await this.writeAboutAtomic(aboutPath, {
      ...about,
      title: existing.title,
      author: existing.author,
      status: existing.status,
      created: existing.created,
      coverImage: existing.coverImage,
    });

    return existing;
  }

  /** Write about.json through a temp file and rename, so a crash never leaves it half-written. */
  private async writeAboutAtomic(aboutPath: string, about: Record<string, unknown>): Promise<void> {
    const tmp = `${aboutPath}.${randomUUID()}.tmp`;
    try {
      await fs.writeFile(tmp, JSON.stringify(about, null, 2), 'utf-8');
      await fs.rename(tmp, aboutPath);
    } catch (err) {
      await fs.rm(tmp, { force: true }).catch(() => undefined);
      throw err;
    }
  }

  async ensureBookId(slug: string): Promise<string> {
    const aboutPath = resolveBookPath(this.booksDir, slug, 'about.json');
    return this.withAboutLock(aboutPath, async () => {
      const about = await this.readAboutJson(slug);
      if (typeof about.id === 'string' && about.id) return about.id;
      const id = randomUUID();
      await this.writeAboutAtomic(aboutPath, { ...about, id });
      return id;
    });
  }

  // ── Project Manifest ─────────────────────────────────────────────

  async getProjectManifest(slug: string): Promise<ProjectManifest> {
    const meta = await this.getBookMeta(slug);
    const files: FileManifestItem[] = [];

    // Check each known source file
    const sourceFiles = [
      'source/pitch.md',
      'source/voice-profile.md',
      'source/scene-outline.md',
      'source/story-bible.md',
      'source/reader-report.md',
      'source/dev-report.md',
      'source/audit-report.md',
      'source/revision-prompts.md',
      'source/style-sheet.md',
      'source/project-tasks.md',
      'source/metadata.md',
      'about.json',
    ];

    for (const filePath of sourceFiles) {
      try {
        const exists = await this.fileExists(slug, filePath);
        if (exists) {
          const content = await this.readFile(slug, filePath);
          const wordCount = content.split(/\s+/).filter(Boolean).length;
          files.push({ path: filePath, wordCount });
        }
      } catch {
        // Skip files that can't be read
      }
    }

    // Check author-profile.md (lives in userData root, not book dir)
    // Use the absolute path so the CLI agent can Read it from the book's cwd
    try {
      const authorProfilePath = path.join(this.userDataDir, 'author-profile.md');
      const content = await fs.readFile(authorProfilePath, 'utf-8');
      if (content.trim()) {
        const wordCount = content.split(/\s+/).filter(Boolean).length;
        files.push({ path: authorProfilePath, wordCount });
      }
    } catch {
      // No author profile yet — that's fine
    }

    // List chapter directories and their files
    let chapterCount = 0;
    let totalWordCount = 0;

    try {
      const chaptersDir = resolveBookPath(this.booksDir, slug, 'chapters');
      const entries = await fs.readdir(chaptersDir, { withFileTypes: true });

      for (const entry of entries) {
        if (!entry.isDirectory()) continue;

        // Skip front-matter chapters — these are publishing artifacts
        // (auto-generated copyright page, author-written dedication).
        // They are concatenated by BuildService/Pandoc, not read by agents.
        if (/^00-\d+-/.test(entry.name)) continue;

        chapterCount++;

        for (const fileName of ['draft.md', 'notes.md']) {
          const relativePath = `chapters/${entry.name}/${fileName}`;
          try {
            const exists = await this.fileExists(slug, relativePath);
            if (exists) {
              const content = await this.readFile(slug, relativePath);
              const wc = content.split(/\s+/).filter(Boolean).length;
              files.push({ path: relativePath, wordCount: wc });
              if (fileName === 'draft.md') totalWordCount += wc;
            }
          } catch {
            // Skip unreadable files
          }
        }
      }
    } catch {
      // No chapters directory yet — that's fine for a new book
    }

    // totalWordCount is manuscript prose only (chapter drafts).
    // Source documents (pitch, story-bible, reports, etc.) are listed
    // in the manifest for agents to read, but are NOT part of the
    // manuscript word count — they're planning/analysis artifacts.
    return { meta, files, chapterCount, totalWordCount };
  }

  // ── File Operations ───────────────────────────────────────────────

  getAbsolutePath(bookSlug: string, relativePath: string): string {
    return resolveBookPath(this.booksDir, bookSlug, relativePath);
  }

  async readFile(bookSlug: string, relativePath: string): Promise<string> {
    const filePath = resolveBookPath(this.booksDir, bookSlug, relativePath);
    try {
      return await fs.readFile(filePath, 'utf-8');
    } catch {
      throw new Error(`File not found: ${relativePath} in book "${bookSlug}"`);
    }
  }

  async writeFile(bookSlug: string, relativePath: string, content: string): Promise<void> {
    const filePath = resolveBookPath(this.booksDir, bookSlug, relativePath);
    // Text written over an image or other binary file destroys it (#83).
    // Known text types skip the check; new files are always allowed.
    if (!isTextFilePath(relativePath) && (await looksBinary(filePath))) {
      throw new Error(
        `Not a text file: ${relativePath} in book "${bookSlug}" was left unchanged`,
      );
    }
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, content, 'utf-8');
  }

  async appendFile(bookSlug: string, relativePath: string, content: string): Promise<void> {
    const filePath = resolveBookPath(this.booksDir, bookSlug, relativePath);
    if (!isTextFilePath(relativePath) && (await looksBinary(filePath))) {
      throw new Error(
        `Not a text file: ${relativePath} in book "${bookSlug}" was left unchanged`,
      );
    }
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.appendFile(filePath, content, 'utf-8');
  }

  async deleteFile(bookSlug: string, relativePath: string): Promise<void> {
    const filePath = resolveBookPath(this.booksDir, bookSlug, relativePath);
    try {
      await fs.unlink(filePath);
    } catch (err: unknown) {
      // Ignore "file not found" — treat as already deleted
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err;
      }
    }
  }

  async deletePath(bookSlug: string, relativePath: string): Promise<void> {
    const fullPath = resolveBookPath(this.booksDir, bookSlug, relativePath);
    try {
      const stat = await fs.stat(fullPath);
      if (stat.isDirectory()) {
        await fs.rm(fullPath, { recursive: true, force: true });
      } else {
        await fs.unlink(fullPath);
      }
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err;
      }
    }
  }

  async renameFile(bookSlug: string, oldPath: string, newPath: string): Promise<void> {
    const sourcePath = resolveBookPath(this.booksDir, bookSlug, oldPath);
    const destPath = resolveBookPath(this.booksDir, bookSlug, newPath);

    // Verify source exists
    try {
      await fs.access(sourcePath);
    } catch {
      throw new Error(`Cannot rename: source file "${oldPath}" does not exist in book "${bookSlug}"`);
    }

    // Create parent directories of the destination if needed
    await fs.mkdir(path.dirname(destPath), { recursive: true });
    await fs.rename(sourcePath, destPath);
  }

  async fileExists(bookSlug: string, relativePath: string): Promise<boolean> {
    const filePath = resolveBookPath(this.booksDir, bookSlug, relativePath);
    try {
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  async listDirectory(bookSlug: string, relativePath?: string): Promise<FileEntry[]> {
    const bookRoot = resolveBookPath(this.booksDir, bookSlug);
    resolveBookPath(this.booksDir, bookSlug, relativePath ?? ''); // throws if the subfolder leaves the book
    return this.buildFileTree(bookRoot, relativePath ?? '', 0, 3);
  }

  // ── Word Count ────────────────────────────────────────────────────

  async countWords(bookSlug: string): Promise<number> {
    const chaptersDir = resolveBookPath(this.booksDir, bookSlug, 'chapters');
    let entries: string[];
    try {
      entries = await fs.readdir(chaptersDir);
    } catch {
      return 0;
    }

    let total = 0;
    for (const entry of entries) {
      // Skip front-matter chapters (00-0-copyright, 00-1-dedication, etc.)
      // to match the manuscript word count reported by agents via getProjectManifest()
      if (/^00-\d+-/.test(entry)) continue;

      const draftPath = path.join(chaptersDir, entry, 'draft.md');
      const content = await this.safeRead(draftPath);
      total += this.countWordsInText(content);
    }

    return total;
  }

  async countWordsPerChapter(bookSlug: string): Promise<{ slug: string; wordCount: number }[]> {
    const chaptersDir = resolveBookPath(this.booksDir, bookSlug, 'chapters');
    let entries: string[];
    try {
      entries = await fs.readdir(chaptersDir);
    } catch {
      return [];
    }

    // Sort: front matter (00, 01) → body (02-99) → back matter (z0, z1, …)
    entries.sort((a, b) => this.chapterSortKey(a) - this.chapterSortKey(b));

    const results: { slug: string; wordCount: number }[] = [];
    for (const entry of entries) {
      const stat = await fs.stat(path.join(chaptersDir, entry)).catch(() => null);
      if (!stat || !stat.isDirectory()) continue;

      // Front-matter chapters (00-0-copyright, 00-1-dedication) are included
      // in the list so BuildService can assemble them, but report 0 words
      // so manuscript word counts match what agents report via getProjectManifest().
      const isFrontMatter = /^00-\d+-/.test(entry);

      const draftPath = path.join(chaptersDir, entry, 'draft.md');
      const content = await this.safeRead(draftPath);
      results.push({
        slug: entry,
        wordCount: isFrontMatter ? 0 : this.countWordsInText(content),
      });
    }

    return results;
  }

  async getRecentFiles(bookSlug: string, limit = 10): Promise<RecentFile[]> {
    const bookDir = resolveBookPath(this.booksDir, bookSlug);
    const files: RecentFile[] = [];

    const collectFiles = async (dir: string, rel: string): Promise<void> => {
      let entries: string[];
      try {
        entries = await fs.readdir(dir);
      } catch {
        return;
      }
      for (const entry of entries) {
        if (entry.startsWith('.')) continue;
        const fullPath = path.join(dir, entry);
        const relPath = rel ? `${rel}/${entry}` : entry;
        const stat = await fs.stat(fullPath).catch(() => null);
        if (!stat) continue;
        if (stat.isDirectory()) {
          // Draft snapshots are copies, not the author's recent work.
          if (entry === 'dist' || entry === 'node_modules' || relPath === DRAFTS_DIR) continue;
          await collectFiles(fullPath, relPath);
        } else if (entry.endsWith('.md') || entry.endsWith('.json')) {
          const content = await this.safeRead(fullPath);
          files.push({
            path: relPath,
            modifiedAt: stat.mtime.toISOString(),
            wordCount: this.countWordsInText(content),
          });
        }
      }
    };

    await collectFiles(bookDir, '');
    files.sort((a, b) => new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime());
    return files.slice(0, limit);
  }

  async assembleManuscript(bookSlug: string): Promise<ManuscriptAssembly> {
    const chaptersDir = resolveBookPath(this.booksDir, bookSlug, 'chapters');
    let entries: string[];
    try {
      entries = await fs.readdir(chaptersDir);
    } catch {
      return { content: '', chapterCount: 0, wordCount: 0, chapters: [] };
    }

    // Sort numerically by chapter prefix (e.g., "01-opening", "02-conflict")
    const chapterDirs = entries
      .filter((e) => /^\d+-.+/.test(e))
      .sort((a, b) => this.chapterSortKey(a) - this.chapterSortKey(b));

    const chapters: ManuscriptAssembly['chapters'] = [];
    const parts: string[] = [];

    for (const dir of chapterDirs) {
      const stat = await fs.stat(path.join(chaptersDir, dir)).catch(() => null);
      if (!stat?.isDirectory()) continue;

      const draftPath = path.join(chaptersDir, dir, 'draft.md');
      const draft = await this.safeRead(draftPath);
      if (!draft.trim()) continue; // skip chapters without content

      const titleFromSlug = dir.replace(/^\d+-/, '').replace(/-/g, ' ');
      const title = titleFromSlug.charAt(0).toUpperCase() + titleFromSlug.slice(1);
      const wc = this.countWordsInText(draft);

      chapters.push({ slug: dir, title, wordCount: wc });
      parts.push(`# ${title}\n\n${draft.trim()}`);
    }

    const content = parts.join('\n\n---\n\n');
    const wordCount = chapters.reduce((sum, c) => sum + c.wordCount, 0);

    return { content, chapterCount: chapters.length, wordCount, chapters };
  }

  // ── Cover Image ───────────────────────────────────────────────────

  async saveCoverImage(bookSlug: string, sourcePath: string): Promise<string> {
    const ext = path.extname(sourcePath).toLowerCase();
    if (!VALID_COVER_EXTENSIONS.has(ext)) {
      throw new Error(`Unsupported image type "${ext}". Supported: ${[...VALID_COVER_EXTENSIONS].join(', ')}`);
    }

    const bookRoot = resolveBookPath(this.booksDir, bookSlug);

    // Delete any existing cover with a different extension, if it is an image
    // in this book.
    const meta = await this.getBookMeta(bookSlug);
    if (meta.coverImage) {
      const existingExt = path.extname(meta.coverImage).toLowerCase();
      if (existingExt !== ext && VALID_COVER_EXTENSIONS.has(existingExt)) {
        const existingPath = path.join(bookRoot, meta.coverImage);
        if (await isReallyInside(bookRoot, path.dirname(existingPath))) {
          await fs.unlink(existingPath).catch(() => {
            // Previous cover already gone — not an error
          });
        }
      }
    }

    const destFilename = `cover${ext}`;
    const destPath = path.join(bookRoot, destFilename);
    // copyFile writes through a link, so replace a link instead of following it.
    const destStat = await fs.lstat(destPath).catch(() => null);
    if (destStat?.isSymbolicLink()) await fs.unlink(destPath);
    await fs.copyFile(sourcePath, destPath);

    await this.updateBookMeta(bookSlug, { coverImage: destFilename });

    return destFilename;
  }

  // ── Book Archiving ──────────────────────────────────────────────

  async archiveBook(slug: string): Promise<void> {
    const bookDir = resolveBookPath(this.booksDir, slug);
    const archivedDir = path.join(this.booksDir, '_archived');
    const destDir = path.join(archivedDir, slug);

    // Verify the book exists
    try {
      await fs.access(bookDir);
    } catch {
      throw new Error(`Book "${slug}" not found — cannot archive`);
    }

    // Ensure _archived directory exists
    await fs.mkdir(archivedDir, { recursive: true });

    // Check destination doesn't already exist
    try {
      await fs.access(destDir);
      throw new Error(`An archived book with slug "${slug}" already exists`);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('An archived book')) throw err;
      // Doesn't exist — safe to move
    }

    await fs.rename(bookDir, destDir);

    // If the archived book was the active book, clear active selection
    const activeSlug = await this.getActiveBookSlug();
    if (activeSlug === slug) {
      await this.setActiveBook('');
    }
  }

  async unarchiveBook(slug: string): Promise<BookMeta> {
    const archivedDir = path.join(this.booksDir, '_archived', slug);
    const destDir = resolveBookPath(this.booksDir, slug);

    // Verify the archived book exists
    try {
      await fs.access(archivedDir);
    } catch {
      throw new Error(`Archived book "${slug}" not found — cannot unarchive`);
    }

    // Check destination doesn't already exist (name collision with an active book)
    try {
      await fs.access(destDir);
      throw new Error(`A book with slug "${slug}" already exists — cannot unarchive`);
    } catch (err) {
      if (err instanceof Error && err.message.includes('already exists')) throw err;
      // Doesn't exist — safe to move
    }

    await fs.rename(archivedDir, destDir);

    // Drop any Claude CLI project config the folder picked up while archived.
    await fs.rm(path.join(destDir, CLAUDE_PROJECT_CONFIG_DIR), { recursive: true, force: true });

    // Read and return the meta
    return this.getBookMeta(slug);
  }

  async listArchivedBooks(): Promise<BookSummary[]> {
    const archivedDir = path.join(this.booksDir, '_archived');
    let entries: string[];
    try {
      entries = await fs.readdir(archivedDir);
    } catch {
      return [];
    }

    const summaries: BookSummary[] = [];

    for (const entry of entries) {
      if (entry.startsWith('.')) continue;

      const entryPath = path.join(archivedDir, entry);
      const stat = await fs.stat(entryPath).catch(() => null);
      if (!stat || !stat.isDirectory()) continue;

      const aboutPath = path.join(entryPath, 'about.json');
      try {
        const raw = await fs.readFile(aboutPath, 'utf-8');
        const parsed = JSON.parse(raw) as Record<string, unknown>;

        const meta = this.toBookMeta(entry, parsed);

        summaries.push({
          ...meta,
          wordCount: 0, // Don't scan chapters for archived books — keep it lightweight
          isActive: false,
        });
      } catch {
        // Skip unreadable entries
      }
    }

    summaries.sort((a, b) => a.title.localeCompare(b.title));
    return summaries;
  }

  // ── Book ids (#148) ───────────────────────────────────────────────

  /**
   * Gives every book folder, live and archived, an `id` in about.json. A book
   * without one gets a new UUID. When several folders share an id (a
   * hand-copied folder), the one `hasHistory` reports true for keeps it; else
   * the one with the older `created`, then the first folder name. The others
   * get new ids. Folders with a missing or malformed about.json are skipped.
   * Idempotent. Returns the number of about.json files written.
   */
  async ensureBookIds(hasHistory: (slug: string) => boolean): Promise<number> {
    type Entry = { slug: string; aboutPath: string; about: Record<string, unknown> };
    const entries: Entry[] = [];
    for (const dir of [this.booksDir, path.join(this.booksDir, '_archived')]) {
      let names: string[];
      try {
        names = await fs.readdir(dir);
      } catch {
        continue;
      }
      for (const name of names) {
        if (name.startsWith('.') || (dir === this.booksDir && name.startsWith('_'))) continue;
        const aboutPath = path.join(dir, name, 'about.json');
        try {
          const parsed: unknown = JSON.parse(await fs.readFile(aboutPath, 'utf-8'));
          if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
          entries.push({ slug: name, aboutPath, about: parsed as Record<string, unknown> });
        } catch {
          // Missing or malformed: listBooks handles those cases
        }
      }
    }

    const byId = new Map<string, Entry[]>();
    const needNew: Entry[] = [];
    for (const e of entries) {
      const id = typeof e.about.id === 'string' ? e.about.id : '';
      if (!id) needNew.push(e);
      else byId.set(id, [...(byId.get(id) ?? []), e]);
    }
    for (const group of byId.values()) {
      if (group.length < 2) continue;
      const rank = (e: Entry): [number, string, string] => [
        hasHistory(e.slug) ? 0 : 1,
        String(e.about.created ?? '') || '\uffff',
        e.slug,
      ];
      group.sort((x, y) => {
        const a = rank(x);
        const b = rank(y);
        return a[0] - b[0] || a[1].localeCompare(b[1]) || a[2].localeCompare(b[2]);
      });
      needNew.push(...group.slice(1));
    }

    let written = 0;
    for (const e of needNew) {
      // Re-read under the lock: skip a file that changed since the scan.
      await this.withAboutLock(e.aboutPath, async () => {
        const fresh = JSON.parse(await fs.readFile(e.aboutPath, 'utf-8')) as Record<string, unknown>;
        if (fresh.id !== e.about.id) return;
        await this.writeAboutAtomic(e.aboutPath, { ...fresh, id: randomUUID() });
        written++;
      }).catch((err: unknown) => {
        console.warn(`[FileSystemService] ensureBookIds: could not update "${e.slug}":`, err);
      });
    }
    return written;
  }

  async getCoverImageAbsolutePath(bookSlug: string): Promise<string | null> {
    const meta = await this.getBookMeta(bookSlug);
    if (!meta.coverImage) return null;

    let absPath: string;
    try {
      absPath = resolveBookPath(this.booksDir, bookSlug, meta.coverImage);
    } catch {
      return null; // coverImage points outside the book
    }
    try {
      await fs.access(absPath);
      if (!(await isReallyInside(resolveBookPath(this.booksDir, bookSlug), absPath))) return null;
      return absPath;
    } catch {
      return null;
    }
  }

  // ── Shelved Pitches ──────────────────────────────────────────────

  async listShelvedPitches(): Promise<ShelvedPitchMeta[]> {
    const pitchesDir = path.join(this.booksDir, '_pitches');
    let entries: string[];
    try {
      entries = await fs.readdir(pitchesDir);
    } catch {
      return []; // Directory doesn't exist yet — no pitches
    }

    const pitches: ShelvedPitchMeta[] = [];
    for (const entry of entries) {
      if (!entry.endsWith('.md')) continue;
      const slug = entry.replace(/\.md$/, '');
      try {
        const filePath = path.join(pitchesDir, entry);
        const raw = await fs.readFile(filePath, 'utf-8');
        const meta = this.parsePitchFrontMatter(slug, raw);
        pitches.push(meta);
      } catch {
        // Skip unreadable files
      }
    }

    // Sort by shelvedAt descending (newest first)
    pitches.sort((a, b) => b.shelvedAt.localeCompare(a.shelvedAt));
    return pitches;
  }

  async readShelvedPitch(slug: string): Promise<ShelvedPitch> {
    const filePath = path.join(this.booksDir, '_pitches', `${safeSegment(slug, 'pitch slug')}.md`);
    let raw: string;
    try {
      raw = await fs.readFile(filePath, 'utf-8');
    } catch {
      throw new Error(`Shelved pitch "${slug}" not found`);
    }

    const meta = this.parsePitchFrontMatter(slug, raw);
    const content = this.stripFrontMatter(raw);
    return { ...meta, content };
  }

  async deleteShelvedPitch(slug: string): Promise<void> {
    const filePath = path.join(this.booksDir, '_pitches', `${safeSegment(slug, 'pitch slug')}.md`);
    try {
      await fs.unlink(filePath);
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err;
      }
    }
  }

  async shelvePitch(bookSlug: string, logline?: string): Promise<ShelvedPitchMeta> {
    // Read the book's pitch
    const pitchContent = await this.readFile(bookSlug, 'source/pitch.md');
    if (!pitchContent.trim()) {
      throw new Error(`Book "${bookSlug}" has no pitch to shelve`);
    }

    const meta = await this.getBookMeta(bookSlug);
    // Books may share a title, so a taken name gets a suffix. Shelving the same
    // book again replaces its own earlier pitch.
    const slug = await this.freePitchSlug(this.slugify(meta.title), bookSlug);
    const now = new Date().toISOString();

    // Extract logline from first non-heading paragraph if not provided
    const resolvedLogline = logline || this.extractLogline(pitchContent);

    // Build the shelved pitch file with front matter
    const frontMatter = [
      '---',
      `title: ${meta.title}`,
      `shelvedAt: ${now}`,
      `shelvedFrom: ${bookSlug}`,
      `logline: ${resolvedLogline}`,
      '---',
      '',
    ].join('\n');

    const fileContent = frontMatter + pitchContent;

    // Ensure _pitches directory exists
    const pitchesDir = path.join(this.booksDir, '_pitches');
    await fs.mkdir(pitchesDir, { recursive: true });

    // Write the pitch file (overwrites if same slug exists)
    await fs.writeFile(path.join(pitchesDir, `${slug}.md`), fileContent, 'utf-8');

    return {
      slug,
      title: meta.title,
      logline: resolvedLogline,
      shelvedAt: now,
      shelvedFrom: bookSlug,
    };
  }

  /**
   * A shelved-pitch name not yet used in `_pitches/`: `base`, then `base-2`, ...
   * A file shelved from `sameBook` counts as free, so re-shelving updates it.
   */
  private async freePitchSlug(base: string, sameBook?: string): Promise<string> {
    const root = base || 'untitled';
    const pitchesDir = path.join(this.booksDir, '_pitches');
    for (let n = 1; ; n++) {
      const slug = n === 1 ? root : `${root}-${n}`;
      let existing: string;
      try {
        existing = await fs.readFile(path.join(pitchesDir, `${slug}.md`), 'utf-8');
      } catch {
        return slug; // ENOENT
      }
      if (sameBook && existing.split(/\r?\n/).includes(`shelvedFrom: ${sameBook}`)) {
        return slug;
      }
    }
  }

  async restorePitch(pitchSlug: string, title?: string): Promise<BookMeta> {
    const pitch = await this.readShelvedPitch(pitchSlug);

    // Create a new book with the pitch title, or the title the user chose
    // after a conflict. createBook refuses an existing book.
    const bookMeta = await this.createBook(title?.trim() || pitch.title);

    // Write the pitch content to the new book's source/pitch.md
    await this.writeFile(bookMeta.slug, 'source/pitch.md', pitch.content);

    // Remove from shelf
    await this.deleteShelvedPitch(pitchSlug);

    return bookMeta;
  }

  // ── Pitch Room Drafts ────────────────────────────────────────────

  getPitchDraftPath(conversationId: string): string {
    const draftDir = path.join(this.booksDir, PITCH_ROOM_SLUG, 'drafts', safeSegment(conversationId, 'draft ID'));
    // Synchronous path resolution — directory creation happens lazily when the CLI runs
    return draftDir;
  }

  async listPitchDrafts(): Promise<PitchDraft[]> {
    const draftsDir = path.join(this.booksDir, PITCH_ROOM_SLUG, 'drafts');
    let entries: string[];
    try {
      entries = await fs.readdir(draftsDir);
    } catch {
      return [];
    }

    const drafts: PitchDraft[] = [];
    for (const entry of entries) {
      const entryPath = path.join(draftsDir, entry);
      const stat = await fs.stat(entryPath).catch(() => null);
      if (!stat || !stat.isDirectory()) continue;

      const draft = await this.buildPitchDraft(entry, entryPath, stat);
      drafts.push(draft);
    }

    // Sort by updatedAt descending (newest first)
    drafts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return drafts;
  }

  async getPitchDraft(conversationId: string): Promise<PitchDraft | null> {
    const draftDir = path.join(this.booksDir, PITCH_ROOM_SLUG, 'drafts', safeSegment(conversationId, 'draft ID'));
    const stat = await fs.stat(draftDir).catch(() => null);
    if (!stat || !stat.isDirectory()) return null;

    return this.buildPitchDraft(conversationId, draftDir, stat);
  }

  async readPitchDraftContent(conversationId: string): Promise<string> {
    const resolved = await this.resolvePitchFile(conversationId);
    if (!resolved) {
      throw new Error(`No pitch.md found for draft conversation "${conversationId}"`);
    }
    return fs.readFile(resolved, 'utf-8');
  }

  async deletePitchDraft(conversationId: string): Promise<void> {
    const draftDir = path.join(this.booksDir, PITCH_ROOM_SLUG, 'drafts', safeSegment(conversationId, 'draft ID'));
    try {
      await fs.rm(draftDir, { recursive: true, force: true });
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err;
      }
    }
  }

  async promotePitchToBook(conversationId: string, titleOverride?: string): Promise<BookMeta> {
    const pitchContent = await this.readPitchDraftContent(conversationId);

    // Title from the first heading, unless the user chose another title
    // after a conflict. createBook refuses an existing book.
    const title = titleOverride?.trim() || bookTitleFromPitch(pitchContent);

    // Create a real book
    const bookMeta = await this.createBook(title);

    // Copy pitch content to the new book
    await this.writeFile(bookMeta.slug, 'source/pitch.md', pitchContent);

    // Delete the draft folder
    await this.deletePitchDraft(conversationId);

    return bookMeta;
  }

  async shelvePitchDraft(conversationId: string, logline?: string): Promise<ShelvedPitchMeta> {
    const pitchContent = await this.readPitchDraftContent(conversationId);

    // Extract title from first heading
    const titleMatch = pitchContent.match(/^#\s+(.+)$/m);
    const title = titleMatch?.[1]?.trim() || 'Untitled Pitch';
    const slug = await this.freePitchSlug(this.slugify(title));
    const now = new Date().toISOString();

    // Extract logline from first non-heading paragraph if not provided
    const resolvedLogline = logline || this.extractLogline(pitchContent);

    // Build the shelved pitch file with front matter
    const frontMatter = [
      '---',
      `title: ${title}`,
      `shelvedAt: ${now}`,
      `shelvedFrom: `,
      `logline: ${resolvedLogline}`,
      '---',
      '',
    ].join('\n');

    const fileContent = frontMatter + pitchContent;

    // Ensure _pitches directory exists
    const pitchesDir = path.join(this.booksDir, '_pitches');
    await fs.mkdir(pitchesDir, { recursive: true });

    // Write the pitch file
    await fs.writeFile(path.join(pitchesDir, `${slug}.md`), fileContent, 'utf-8');

    // Delete the draft folder
    await this.deletePitchDraft(conversationId);

    return {
      slug,
      title,
      logline: resolvedLogline,
      shelvedAt: now,
      shelvedFrom: '',
    };
  }

  private async buildPitchDraft(
    conversationId: string,
    draftDir: string,
    stat: { mtime: Date; birthtime: Date },
  ): Promise<PitchDraft> {
    let hasPitch = false;
    let title = 'Untitled Draft';

    const resolved = await this.resolvePitchFile(conversationId);
    if (resolved) {
      try {
        const content = await fs.readFile(resolved, 'utf-8');
        hasPitch = content.trim().length > 0;
        if (hasPitch) {
          const titleMatch = content.match(/^#\s+(.+)$/m);
          if (titleMatch?.[1]) {
            title = titleMatch[1].trim();
          }
        }
      } catch {
        // File resolved but couldn't be read — treat as no pitch
      }
    }

    return {
      conversationId,
      title,
      hasPitch,
      createdAt: stat.birthtime.toISOString(),
      updatedAt: stat.mtime.toISOString(),
    };
  }

  /**
   * Resolve the pitch file for a draft conversation.
   *
   * Checks the canonical path first (`source/pitch.md`), then falls back to
   * scanning the draft directory for any `.md` file. Agents sometimes write
   * the pitch with a custom filename or to the root instead of `source/`.
   *
   * Returns the absolute path to the pitch file, or null if none found.
   */
  private async resolvePitchFile(conversationId: string): Promise<string | null> {
    const draftDir = path.join(this.booksDir, PITCH_ROOM_SLUG, 'drafts', safeSegment(conversationId, 'draft ID'));

    // 1. Check canonical path
    const canonicalPath = path.join(draftDir, 'source', 'pitch.md');
    try {
      await fs.access(canonicalPath);
      return canonicalPath;
    } catch {
      // Not at canonical path — try fallbacks
    }

    // 2. Check source/ directory for any .md file
    try {
      const sourceDir = path.join(draftDir, 'source');
      const sourceEntries = await fs.readdir(sourceDir);
      const mdFile = sourceEntries.find((f) => f.endsWith('.md'));
      if (mdFile) {
        return path.join(sourceDir, mdFile);
      }
    } catch {
      // source/ doesn't exist — try root
    }

    // 3. Check draft root for any .md file (agent wrote to root instead of source/)
    try {
      const rootEntries = await fs.readdir(draftDir);
      const mdFile = rootEntries.find((f) => f.endsWith('.md'));
      if (mdFile) {
        return path.join(draftDir, mdFile);
      }
    } catch {
      // Draft directory doesn't exist
    }

    return null;
  }

  // ── Private Helpers ───────────────────────────────────────────────

  /**
   * Sort key for chapter folder names that correctly orders:
   *   00-0-copyright, 00-1-dedication → front matter (sub-indexed under 00)
   *   02-chapter … 99-chapter         → body (2–99)
   *   z0-notes, z1-afterword …     → back matter (10000+)
   *
   * Without this, `parseInt('z0-...', 10)` returns NaN → 0, wrongly
   * placing back matter before the copyright page.
   */
  private chapterSortKey(name: string): number {
    if (name.toLowerCase().startsWith('z')) {
      const n = parseInt(name.slice(1), 10);
      return 10000 + (isNaN(n) ? 0 : n);
    }
    const fmMatch = name.match(/^00-(\d+)-/);
    if (fmMatch) {
      return parseInt(fmMatch[1], 10) * 0.01;
    }
    const n = parseInt(name, 10);
    return isNaN(n) ? 5000 : n;
  }

  /**
   * Generate the auto-populated content for the 00-0-copyright chapter.
   * This is written at book-creation time and regenerated during build
   * if the draft is empty.
   */
  generateCopyrightContent(title: string, author: string): string {
    const year = new Date().getFullYear();
    const authorName = author.trim() || 'the Author';
    return [
      '# Copyright',
      '',
      `*${title}*`,
      '',
      `Copyright © ${year} ${authorName}`,
      '',
      'All rights reserved. No part of this publication may be reproduced, distributed, or transmitted in any form or by any means, including photocopying, recording, or other electronic or mechanical methods, without the prior written permission of the author, except in the case of brief quotations embodied in critical reviews and certain other noncommercial uses permitted by copyright law.',
      '',
      'This is a work of fiction. Names, characters, places, and incidents either are the product of the author\'s imagination or are used fictitiously. Any resemblance to actual persons, living or dead, events, or locales is entirely coincidental.',
    ].join('\n');
  }

  private async safeRead(absolutePath: string): Promise<string> {
    try {
      return await fs.readFile(absolutePath, 'utf-8');
    } catch {
      return '';
    }
  }

  /**
   * Auto-import a directory that exists in booksDir but has no about.json.
   *
   * Creates a minimal about.json from the directory name and ensures the
   * required subdirectories (source/, chapters/, dist/, assets/) exist.
   * This is idempotent: subsequent calls to listBooks() will read the
   * newly-created about.json normally.
   */
  private async importExternalBookDirectory(
    slug: string,
    dirPath: string,
    aboutPath: string,
  ): Promise<BookMeta> {
    // Humanize the slug into a presentable title: "my-great-novel" → "My Great Novel"
    const title = slug
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());

    const meta: BookMeta = {
      id: randomUUID(),
      slug,
      title,
      author: '',
      status: 'scaffolded',
      created: new Date().toISOString(),
      coverImage: '',
    };

    // Write the stub about.json (best-effort — non-fatal if the dir is read-only)
    await fs
      .writeFile(
        aboutPath,
        JSON.stringify(
          {
            id: meta.id,
            title: meta.title,
            author: meta.author,
            status: meta.status,
            created: meta.created,
            coverImage: meta.coverImage,
          },
          null,
          2,
        ),
        'utf-8',
      )
      .catch((err: unknown) => {
        console.warn(`[FileSystemService] Could not write stub about.json for "${slug}":`, err);
      });

    // Ensure the standard subdirectories exist (best-effort)
    await Promise.all([
      fs.mkdir(path.join(dirPath, 'source'), { recursive: true }),
      fs.mkdir(path.join(dirPath, 'chapters'), { recursive: true }),
      fs.mkdir(path.join(dirPath, 'dist'), { recursive: true }),
      fs.mkdir(path.join(dirPath, 'assets'), { recursive: true }),
    ]).catch((err: unknown) => {
      console.warn(`[FileSystemService] Could not create subdirectories for "${slug}":`, err);
    });

    return meta;
  }

  private slugify(title: string): string {
    return slugifyBookTitle(title);
  }

  private countWordsInText(text: string): number {
    return text.split(/\s+/).filter(Boolean).length;
  }

  private parsePitchFrontMatter(slug: string, raw: string): ShelvedPitchMeta {
    const fmMatch = raw.match(/^---\n([\s\S]*?)\n---/);
    if (!fmMatch) {
      // No front matter — extract title from first heading
      const titleMatch = raw.match(/^#\s+(.+)$/m);
      return {
        slug,
        title: titleMatch?.[1]?.trim() || slug,
        logline: '',
        shelvedAt: '',
        shelvedFrom: '',
      };
    }

    const fm = fmMatch[1];
    const getValue = (key: string): string => {
      const match = fm.match(new RegExp(`^${key}:\\s*(.+)$`, 'm'));
      return match?.[1]?.trim() || '';
    };

    return {
      slug,
      title: getValue('title') || slug,
      logline: getValue('logline'),
      shelvedAt: getValue('shelvedAt'),
      shelvedFrom: getValue('shelvedFrom'),
    };
  }

  private stripFrontMatter(raw: string): string {
    return raw.replace(/^---\n[\s\S]*?\n---\n*/, '');
  }

  private extractLogline(pitchContent: string): string {
    // Find the first non-empty, non-heading line
    const lines = pitchContent.split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith('#')) continue;
      if (trimmed.startsWith('---')) continue;
      // Return first 200 chars of the first content line
      return trimmed.length > 200 ? trimmed.slice(0, 197) + '...' : trimmed;
    }
    return '';
  }

  private async buildFileTree(
    basePath: string,
    relativePath: string,
    depth: number,
    maxDepth: number,
  ): Promise<FileEntry[]> {
    if (depth >= maxDepth) return [];

    const dirPath = relativePath ? path.join(basePath, relativePath) : basePath;
    let entries: string[];
    try {
      entries = await fs.readdir(dirPath);
    } catch {
      return [];
    }

    const SKIP_DIRS = new Set(['.git', 'node_modules']);
    const dirs: FileEntry[] = [];
    const files: FileEntry[] = [];

    for (const name of entries) {
      // Entry paths use `/` on every platform (version history keys on them).
      const entryRelPath = relativePath ? toPortablePath(path.join(relativePath, name)) : name;
      const fullPath = path.join(basePath, entryRelPath);
      const stat = await fs.lstat(fullPath).catch(() => null);
      if (!stat || stat.isSymbolicLink()) continue; // links are not listed: nothing opens them

      if (stat.isDirectory()) {
        if (SKIP_DIRS.has(name)) continue;
        const children = await this.buildFileTree(basePath, entryRelPath, depth + 1, maxDepth);
        dirs.push({ name, path: entryRelPath, isDirectory: true, children });
      } else {
        files.push({ name, path: entryRelPath, isDirectory: false, size: stat.size });
      }
    }

    // Sort directories first (alphabetically), then files (alphabetically)
    dirs.sort((a, b) => a.name.localeCompare(b.name));
    files.sort((a, b) => a.name.localeCompare(b.name));

    return [...dirs, ...files];
  }
}
