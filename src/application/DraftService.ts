import type {
  IDraftService,
  IFileSystemService,
  IRunLogService,
  IVersionService,
} from '@domain/interfaces';
import type {
  DiffHunk,
  DraftChapterChange,
  DraftChapterDiff,
  DraftChapterRef,
  DraftRef,
  DraftRestoreResult,
  DraftSummary,
  Run,
  RunEventBody,
  RunLog,
} from '@domain/types';
import { DRAFTS_DIR, PHASE_TYPES, draftDir, isBodyChapterSlug } from '@domain/constants';
import { computeDiff } from './diffHunks';
import { countWords, isChapterFolderName, sha256Text } from './runLog';

/** Planning documents kept with a draft, to compare against. Restore leaves them alone. */
const DRAFT_SOURCE_FILES = ['source/scene-outline.md', 'source/story-bible.md'] as const;
const MANIFEST = 'draft.json';

type Chapter = { slug: string; draft: string; notes: string | null };

export type DraftGuards = {
  /** True while an agent is working on the book. */
  isBusy: (bookSlug: string) => boolean;
  /** False when a path leads outside the book through a link. */
  staysInBook: (bookSlug: string, relativePath: string) => Promise<boolean>;
};

const chapterPath = (slug: string): string => `chapters/${slug}/draft.md`;
const notesPath = (slug: string): string => `chapters/${slug}/notes.md`;

/**
 * DraftService — numbered copies of the manuscript (#87).
 *
 * A draft is `drafts/draft-NN/`: one flat `<chapter>.md` per chapter (so
 * `chapters/*\/draft.md` patterns never match it), `notes/<chapter>.md`,
 * the scene outline and story bible, and `draft.json`. The run log records
 * each draft's chapter hashes; folders are derived from the draft number.
 *
 * Unlike per-file version history, drafts are never pruned.
 */
export class DraftService implements IDraftService {
  constructor(
    private fs: IFileSystemService,
    private runLog: IRunLogService,
    private versions: Pick<IVersionService, 'snapshotFile'>,
    private guards: DraftGuards,
    private clock: () => string = () => new Date().toISOString(),
  ) {}

  async list(bookSlug: string): Promise<DraftSummary[]> {
    const log = await this.runLog.load(bookSlug);
    return [...log.drafts].reverse().map((d) => ({
      draft: d.draft,
      reason: d.reason,
      takenAt: d.at,
      chapters: d.chapters.length,
      words: d.chapters.reduce((sum, c) => sum + c.words, 0),
    }));
  }

  take(bookSlug: string, reason: string): Promise<number | null> {
    return this.record(bookSlug, reason);
  }

  async ensureRunDraft(bookSlug: string, runId: string): Promise<void> {
    await this.runLog.update(bookSlug, async (log) => {
      const run = log.runs.find((r) => r.id === runId);
      return run ? this.runDraftEvents(bookSlug, log, run) : [];
    });
  }

  async ensureDraftForRewriteFrom(bookSlug: string, runId: string): Promise<void> {
    await this.runLog.update(bookSlug, async (log) => {
      const from = log.runs.findIndex((r) => r.id === runId);
      if (from === -1) return [];
      // Only that run: a later one takes its draft when it starts. The first
      // draft is snapshotted as a run starts, not while it is being written.
      const run = log.runs.slice(from).find((r) => PHASE_TYPES[r.type].rewrites && r.type !== 'draft');
      return run ? this.runDraftEvents(bookSlug, log, run) : [];
    });
  }

  async compare(bookSlug: string, from: number, to: DraftRef): Promise<DraftChapterChange[]> {
    const before = await this.side(bookSlug, from);
    const after = await this.side(bookSlug, to);
    const slugs = [...new Set([...before.keys(), ...after.keys()])].sort();
    return slugs.map((slug) => {
      const a = before.get(slug);
      const b = after.get(slug);
      return {
        slug,
        change: a === undefined ? 'added' : b === undefined ? 'removed' : a === b ? 'same' : 'changed',
        fromWords: countWords(a ?? ''),
        toWords: countWords(b ?? ''),
      };
    });
  }

  async chapterDiff(
    bookSlug: string,
    from: number,
    to: DraftRef,
    chapterSlug: string,
  ): Promise<DraftChapterDiff> {
    const before = (await this.side(bookSlug, from)).get(chapterSlug) ?? '';
    const after = (await this.side(bookSlug, to)).get(chapterSlug) ?? '';
    const hunks: DiffHunk[] = computeDiff(before, after, chapterPath(chapterSlug));
    const lines = hunks.flatMap((h) => h.lines);
    return {
      hunks,
      totalAdditions: lines.filter((l) => l.type === 'add').length,
      totalDeletions: lines.filter((l) => l.type === 'remove').length,
    };
  }

  async restore(bookSlug: string, draft: number): Promise<DraftRestoreResult> {
    if (this.guards.isBusy(bookSlug)) {
      throw new Error('An agent is working on this book. Wait for it to finish, then restore.');
    }

    // Read and check everything before changing anything.
    const target = this.draftOf(await this.runLog.load(bookSlug), draft);
    const texts: { ref: DraftChapterRef; text: string; notes: string | null }[] = [];
    for (const ref of target.chapters) {
      const text = await this.read(bookSlug, `${draftDir(draft)}/${ref.slug}.md`);
      if (text === null || sha256Text(text) !== ref.sha256) {
        throw new Error(
          `Draft ${draft} can't be restored: its copy of "${ref.slug}" is missing or was changed.`,
        );
      }
      texts.push({ ref, text, notes: await this.read(bookSlug, `${draftDir(draft)}/notes/${ref.slug}.md`) });
    }

    const current = await this.chapters(bookSlug);
    const keep = new Set(target.chapters.map((c) => c.slug));
    const extra = current.filter((c) => !keep.has(c.slug));
    for (const slug of [...keep, ...extra.map((c) => c.slug)]) {
      for (const path of [chapterPath(slug), notesPath(slug)]) {
        if (!(await this.guards.staysInBook(bookSlug, path))) {
          throw new Error(`"${slug}" leads outside the book, so nothing was restored.`);
        }
      }
    }

    // Recorded before the first write, so it is listed even if the restore fails part way.
    const savedAs = await this.record(bookSlug, `Before restoring Draft ${draft}`, { anyText: true });
    const result: DraftRestoreResult = { restored: [], removed: [], savedAs };

    const now = new Map(current.map((c) => [c.slug, c]));
    for (const { ref, text, notes } of texts) {
      const path = chapterPath(ref.slug);
      // Notes are the author's: put them back only where there are none.
      if (notes !== null && (await this.read(bookSlug, notesPath(ref.slug))) === null) {
        await this.fs.writeFile(bookSlug, notesPath(ref.slug), notes);
      }
      if (now.get(ref.slug)?.draft === text) continue;
      await this.versions.snapshotFile(bookSlug, path, 'user');
      await this.fs.writeFile(bookSlug, path, text);
      await this.versions.snapshotFile(bookSlug, path, 'revert');
      result.restored.push(ref.slug);
    }

    for (const chapter of extra) {
      await this.versions.snapshotFile(bookSlug, chapterPath(chapter.slug), 'user');
      await this.fs.deleteFile(bookSlug, chapterPath(chapter.slug));
      const left = await this.listOrEmpty(bookSlug, `chapters/${chapter.slug}`);
      if (left.length === 0) await this.fs.deletePath(bookSlug, `chapters/${chapter.slug}`);
      result.removed.push(chapter.slug);
    }
    return result;
  }

  // ── Snapshots ───────────────────────────────────────────────────────────

  private async runDraftEvents(bookSlug: string, log: RunLog, run: Run): Promise<RunEventBody[]> {
    if (!PHASE_TYPES[run.type].rewrites || run.draft !== undefined) return [];
    if (run.state !== 'planned' && run.state !== 'active') return [];

    const def = PHASE_TYPES[run.type];
    const nth = log.runs.filter((r) => r.type === run.type).indexOf(run) + 1;
    const many = log.runs.filter((r) => r.type === run.type).length > 1;
    const result = await this.snapshot(bookSlug, log, `Before ${def.label}${many ? ` ${nth}` : ''}`);
    if (result.draft === null) return [];
    return [...result.events, { e: 'drafted', run: run.id, draft: result.draft }];
  }

  /** Snapshot the manuscript and append the event. */
  private async record(
    bookSlug: string,
    reason: string,
    options: { anyText?: boolean } = {},
  ): Promise<number | null> {
    let taken: number | null = null;
    await this.runLog.update(bookSlug, async (log) => {
      const result = await this.snapshot(bookSlug, log, reason, options);
      taken = result.draft;
      return result.events;
    });
    return taken;
  }

  /**
   * Write `drafts/draft-NN/` unless the newest draft on disk already holds
   * the same files. Returns the draft number and the event to append.
   * Without `anyText`, a book with no body-chapter text gets no draft.
   */
  private async snapshot(
    bookSlug: string,
    log: RunLog,
    reason: string,
    options: { anyText?: boolean } = {},
  ): Promise<{ draft: number | null; events: RunEventBody[] }> {
    const chapters = await this.chapters(bookSlug);
    const hasText = chapters.some(
      (c) => (options.anyText || isBodyChapterSlug(c.slug)) && c.draft.trim() !== '',
    );
    if (!hasText) return { draft: null, events: [] };

    const files = new Map<string, string>();
    for (const c of chapters) {
      files.set(`${c.slug}.md`, c.draft);
      if (c.notes !== null) files.set(`notes/${c.slug}.md`, c.notes);
    }
    for (const path of DRAFT_SOURCE_FILES) {
      const content = await this.read(bookSlug, path);
      if (content !== null) files.set(path, content);
    }

    const newest = log.drafts[log.drafts.length - 1];
    if (newest && (await this.holds(bookSlug, newest.draft, files))) {
      return { draft: newest.draft, events: [] };
    }

    const n = Math.max(newest?.draft ?? 0, await this.highestFolder(bookSlug)) + 1;
    const refs: DraftChapterRef[] = chapters.map((c) => ({
      slug: c.slug,
      sha256: sha256Text(c.draft),
      words: countWords(c.draft),
    }));
    if (!(await this.guards.staysInBook(bookSlug, draftDir(n)))) {
      throw new Error('The drafts folder leads outside the book, so no draft was saved.');
    }
    for (const [path, content] of files) {
      await this.fs.writeFile(bookSlug, `${draftDir(n)}/${path}`, content);
    }
    await this.fs.writeFile(
      bookSlug,
      `${draftDir(n)}/${MANIFEST}`,
      JSON.stringify({ draft: n, reason, takenAt: this.clock(), chapters: refs }, null, 2),
    );
    return { draft: n, events: [{ e: 'snapshot', draft: n, reason, chapters: refs }] };
  }

  /** True when the draft's folder holds exactly these files. Compared on disk, not from the log. */
  private async holds(bookSlug: string, draft: number, files: Map<string, string>): Promise<boolean> {
    const found: string[] = [];
    const walk = async (sub: string): Promise<void> => {
      const dir = sub ? `${draftDir(draft)}/${sub}` : draftDir(draft);
      for (const entry of await this.listOrEmpty(bookSlug, dir)) {
        const path = sub ? `${sub}/${entry.name}` : entry.name;
        if (entry.isDirectory) await walk(path);
        else if (path !== MANIFEST) found.push(path);
      }
    };
    await walk('');

    if (found.length !== files.size) return false;
    for (const path of found) {
      if ((await this.read(bookSlug, `${draftDir(draft)}/${path}`)) !== files.get(path)) return false;
    }
    return true;
  }

  /** The highest draft number with a folder, so an earlier log's drafts are never overwritten. */
  private async highestFolder(bookSlug: string): Promise<number> {
    const numbers = (await this.listOrEmpty(bookSlug, DRAFTS_DIR))
      .map((e) => /^draft-(\d{1,9})$/.exec(e.name))
      .map((m) => (m ? Number(m[1]) : 0));
    return Math.max(0, ...numbers);
  }

  // ── Reading ─────────────────────────────────────────────────────────────

  private draftOf(log: RunLog, draft: number): RunLog['drafts'][number] {
    const found = log.drafts.find((d) => d.draft === draft);
    if (!found) throw new Error(`There is no Draft ${draft}.`);
    return found;
  }

  /** Chapter text by slug, for a draft or for the manuscript as it is now. */
  private async side(bookSlug: string, ref: DraftRef): Promise<Map<string, string>> {
    if (ref === 'current') {
      return new Map((await this.chapters(bookSlug)).map((c) => [c.slug, c.draft]));
    }
    const target = this.draftOf(await this.runLog.load(bookSlug), ref);
    const out = new Map<string, string>();
    for (const chapter of target.chapters) {
      const text = await this.read(bookSlug, `${draftDir(ref)}/${chapter.slug}.md`);
      if (text === null) throw new Error(`Draft ${ref} has no copy of "${chapter.slug}" any more.`);
      out.set(chapter.slug, text);
    }
    return out;
  }

  /** Every chapter folder with a draft.md, front matter included. */
  private async chapters(bookSlug: string): Promise<Chapter[]> {
    const out: Chapter[] = [];
    for (const dir of await this.listOrEmpty(bookSlug, 'chapters')) {
      if (!dir.isDirectory || !isChapterFolderName(dir.name)) continue;
      const draft = await this.read(bookSlug, chapterPath(dir.name));
      if (draft === null) continue;
      out.push({ slug: dir.name, draft, notes: await this.read(bookSlug, notesPath(dir.name)) });
    }
    return out.sort((a, b) => a.slug.localeCompare(b.slug));
  }

  private async listOrEmpty(bookSlug: string, path: string) {
    try {
      return await this.fs.listDirectory(bookSlug, path);
    } catch {
      return [];
    }
  }

  private async read(bookSlug: string, path: string): Promise<string | null> {
    try {
      return await this.fs.readFile(bookSlug, path);
    } catch {
      return null;
    }
  }
}
