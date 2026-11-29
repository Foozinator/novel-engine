import { randomUUID } from 'node:crypto';
import type { IChapterJobService, IChapterJobSteps, IChatService, IFileSystemService } from '@domain/interfaces';
import type { AuditSeverity, ChapterJobStatus, ChapterJobStep } from '@domain/types';
import {
  AUTO_DRAFT_PROMPT,
  MAX_AUDIT_FIX_RETRIES,
  MOTIF_AUDIT_CADENCE,
  VERITY_AUDIT_FIX_THRESHOLD,
} from '@domain/constants';

/**
 * "Draft next chapter" as one server-side job (#73).
 *
 * The desktop auto-draft loop lives in the page and stops when the page does.
 * This job does one pass of that loop in the application layer, so it finishes
 * when the browser closes and a page that comes back reads its status:
 *
 *   draft (Verity) → audit → fix when moderate or heavy → motif audit every third chapter
 *
 * One job per book. The agent calls go through `IChapterJobSteps`, which does
 * what the matching IPC channels do (stream events, notifications, snapshots),
 * so every connected page sees them like calls made by hand.
 */

const SEVERITY_ORDER: AuditSeverity[] = ['clean', 'minor', 'moderate', 'heavy'];

/** A failure worth retrying: the call timed out, was aborted, or the network dropped. */
const TRANSIENT_MARKERS = ['timed out', 'aborted', 'network', 'fetch'];

const IDLE_POLL_MS = 250;
const IDLE_MAX_WAIT_MS = 30_000;
const RETRY_DELAY_MS = 600;

/**
 * Chapters of the story itself. The chapter list also holds the front matter
 * (`00-0-copyright`, `00-1-dedication`) and back matter (`z0-…`), which are not
 * drafted and must not count toward "every third chapter".
 */
export function bodyChapterCount(slugs: string[]): number {
  return slugs.filter((slug) => !/^00-\d+-/.test(slug) && !/^z\d/i.test(slug)).length;
}

export function shouldFixSeverity(severity: AuditSeverity): boolean {
  return SEVERITY_ORDER.indexOf(severity) >= SEVERITY_ORDER.indexOf(VERITY_AUDIT_FIX_THRESHOLD);
}

function idleStatus(bookSlug: string): ChapterJobStatus {
  return {
    bookSlug,
    state: 'idle',
    step: null,
    stageLabel: null,
    conversationId: null,
    chapterSlug: null,
    outcome: null,
    auditSeverity: null,
    fixed: false,
    motifAuditRan: false,
    warnings: [],
    error: null,
    startedAt: null,
    finishedAt: null,
  };
}

const REPLY_SNIPPET_CHARS = 300;

/** The start of an agent reply on one line. */
function replySnippet(reply: string): string {
  const oneLine = reply.replace(/\s+/g, ' ').trim();
  return oneLine.length > REPLY_SNIPPET_CHARS ? `${oneLine.slice(0, REPLY_SNIPPET_CHARS).trimEnd()}…` : oneLine;
}

const errorMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export class ChapterDraftJobService implements IChapterJobService {
  private readonly jobs = new Map<string, { status: ChapterJobStatus; stopRequested: boolean }>();
  private readonly listeners = new Set<(status: ChapterJobStatus) => void>();

  constructor(
    private readonly chat: IChatService,
    private readonly fs: IFileSystemService,
    private readonly steps: IChapterJobSteps,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
    private readonly now: () => Date = () => new Date(),
  ) {}

  async start(bookSlug: string): Promise<ChapterJobStatus> {
    // Both checks and the set below run without an await between them, so two
    // starts for one book cannot both pass.
    if (this.jobs.get(bookSlug)?.status.state === 'running') {
      throw new Error('A chapter job is already running for this book.');
    }
    if (!this.chat.isCliIdle(bookSlug)) {
      throw new Error('An agent is already working on this book. Wait for it to finish, then try again.');
    }

    const job = {
      status: { ...idleStatus(bookSlug), state: 'running' as const, startedAt: this.now().toISOString(), stageLabel: 'Starting…' },
      stopRequested: false,
    };
    this.jobs.set(bookSlug, job);
    this.emit(job.status);

    void this.run(bookSlug).catch((err) => {
      // run() reports its own failures; this only catches a bug in the reporting itself.
      console.error('[chapter-job] Unexpected error:', err);
    });
    return { ...job.status };
  }

  stop(bookSlug: string): void {
    const job = this.jobs.get(bookSlug);
    if (!job || job.status.state !== 'running') return;
    job.stopRequested = true;
    if (job.status.conversationId) {
      try {
        this.chat.abortStream(job.status.conversationId);
      } catch (err) {
        console.warn('[chapter-job] abortStream failed:', err);
      }
    }
  }

  getStatus(bookSlug: string): ChapterJobStatus {
    const job = this.jobs.get(bookSlug);
    return job ? { ...job.status, warnings: [...job.status.warnings] } : idleStatus(bookSlug);
  }

  onChange(listener: (status: ChapterJobStatus) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // ── The job ──────────────────────────────────────────────────────

  private async run(bookSlug: string): Promise<void> {
    const job = this.jobs.get(bookSlug);
    if (!job) return;
    const stopped = (): boolean => job.stopRequested;
    const patch = (update: Partial<ChapterJobStatus>): void => {
      job.status = { ...job.status, ...update };
      this.emit(job.status);
    };
    const step = (s: ChapterJobStep, label: string): void => patch({ step: s, stageLabel: label });
    const warn = (message: string): void => patch({ warnings: [...job.status.warnings, message] });

    try {
      const conversationId = await this.findOrCreateConversation(bookSlug);
      patch({ conversationId });
      // `stop()` can only abort a stream once the conversation is known. A stop that came earlier set the flag; honour it.
      if (stopped()) return this.finish(job, 'stopped');

      const slugsBefore = new Set(await this.chapterSlugs(bookSlug));
      const assistantBefore = (await this.chat.getMessages(conversationId)).filter((m) => m.role === 'assistant').length;
      if (stopped()) return this.finish(job, 'stopped');

      // ── Draft ───────────────────────────────────────────────────
      step('drafting', 'Drafting the next chapter…');
      try {
        await this.steps.sendChat({
          agentName: 'Verity',
          message: AUTO_DRAFT_PROMPT,
          conversationId,
          bookSlug,
          callId: randomUUID(),
        });
      } catch (err) {
        // Detected below: no assistant message was saved.
        console.warn('[chapter-job] Draft call rejected:', errorMessage(err));
      }
      if (stopped()) return this.finish(job, 'stopped');

      const messagesAfter = await this.chat.getMessages(conversationId);
      const assistantMessages = messagesAfter.filter((m) => m.role === 'assistant');
      const slugsAfterList = await this.chapterSlugs(bookSlug);
      const newSlug = slugsAfterList.find((s) => !slugsBefore.has(s));

      if (!newSlug) {
        if (assistantMessages.length <= assistantBefore) {
          return this.fail(job, 'The agent did not respond. Check the CLI activity panel for the error, then try again.');
        }
        const reply = assistantMessages[assistantMessages.length - 1]?.content ?? '';
        if (reply.includes('DRAFT_COMPLETE')) {
          return this.finish(job, 'done', { outcome: 'book-complete' });
        }
        // Say what she said: on a tablet nobody is looking at the chat.
        return this.fail(
          job,
          `Verity did not write a new chapter. She replied: "${replySnippet(reply)}" Open the chat to read it and answer her, then try again.`,
        );
      }
      patch({ chapterSlug: newSlug });

      // ── Audit, then fix ─────────────────────────────────────────
      await this.auditAndFix(bookSlug, newSlug, conversationId, patch, step, warn, stopped);
      if (stopped()) return this.finish(job, 'stopped');

      // ── Motif audit every third chapter ─────────────────────────
      if (bodyChapterCount(slugsAfterList) % MOTIF_AUDIT_CADENCE === 0) {
        try {
          await this.waitForIdle(bookSlug);
          step('motif-audit', 'Running the motif audit…');
          await this.steps.runMotifAudit({ bookSlug, callId: randomUUID() });
          patch({ motifAuditRan: true });
        } catch (err) {
          warn(`Motif audit failed: ${errorMessage(err)}`);
        }
      }

      return this.finish(job, stopped() ? 'stopped' : 'done', stopped() ? {} : { outcome: 'drafted' });
    } catch (err) {
      return this.fail(job, errorMessage(err));
    }
  }

  private async auditAndFix(
    bookSlug: string,
    chapterSlug: string,
    conversationId: string,
    patch: (u: Partial<ChapterJobStatus>) => void,
    step: (s: ChapterJobStep, label: string) => void,
    warn: (m: string) => void,
    stopped: () => boolean,
  ): Promise<void> {
    for (let attempt = 1; attempt <= MAX_AUDIT_FIX_RETRIES && !stopped(); attempt++) {
      const retry = attempt > 1 ? ` (retry ${attempt}/${MAX_AUDIT_FIX_RETRIES})` : '';
      try {
        await this.waitForIdle(bookSlug);
        step('auditing', `Auditing ${chapterSlug}${retry}…`);
        const audit = await this.steps.auditChapter({ bookSlug, chapterSlug, conversationId, callId: randomUUID() });
        if (audit) patch({ auditSeverity: audit.summary.severity });

        if (audit && shouldFixSeverity(audit.summary.severity) && !stopped()) {
          await this.waitForIdle(bookSlug);
          step('fixing', `Fixing ${audit.summary.total} violations in ${chapterSlug}${retry}…`);
          await this.steps.fixChapter({ bookSlug, chapterSlug, conversationId, auditResult: audit, callId: randomUUID() });
          patch({ fixed: true });
        }
        return;
      } catch (err) {
        const message = errorMessage(err);
        const transient = TRANSIENT_MARKERS.some((m) => message.includes(m));
        if (transient && attempt < MAX_AUDIT_FIX_RETRIES) {
          console.warn(`[chapter-job] Audit/fix failed (attempt ${attempt}/${MAX_AUDIT_FIX_RETRIES}), retrying: ${message}`);
          await this.sleep(RETRY_DELAY_MS);
          continue;
        }
        warn(`Audit/fix of ${chapterSlug} skipped: ${message}`);
        return;
      }
    }
  }

  // ── Helpers ──────────────────────────────────────────────────────

  private async findOrCreateConversation(bookSlug: string): Promise<string> {
    const conversations = await this.chat.getConversations(bookSlug);
    const existing = conversations.find(
      (c) => c.agentName === 'Verity' && c.pipelinePhase === 'first-draft' && c.purpose === 'pipeline',
    );
    if (existing) return existing.id;
    const created = await this.chat.createConversation({
      bookSlug,
      agentName: 'Verity',
      pipelinePhase: 'first-draft',
      purpose: 'pipeline',
    });
    return created.id;
  }

  private async chapterSlugs(bookSlug: string): Promise<string[]> {
    try {
      return (await this.fs.countWordsPerChapter(bookSlug)).map((c) => c.slug);
    } catch (err) {
      throw new Error(`The chapter list could not be read: ${errorMessage(err)}`);
    }
  }

  private async waitForIdle(bookSlug: string): Promise<void> {
    for (let waited = 0; waited < IDLE_MAX_WAIT_MS; waited += IDLE_POLL_MS) {
      if (this.chat.isCliIdle(bookSlug)) return;
      await this.sleep(IDLE_POLL_MS);
    }
    console.warn('[chapter-job] Timed out waiting for the CLI to go idle for', bookSlug);
  }

  private finish(
    job: { status: ChapterJobStatus },
    state: 'done' | 'stopped',
    extra: Partial<ChapterJobStatus> = {},
  ): void {
    job.status = { ...job.status, ...extra, state, step: null, stageLabel: null, finishedAt: this.now().toISOString() };
    this.emit(job.status);
  }

  private fail(job: { status: ChapterJobStatus }, error: string): void {
    job.status = { ...job.status, state: 'failed', error, step: null, stageLabel: null, finishedAt: this.now().toISOString() };
    this.emit(job.status);
  }

  private emit(status: ChapterJobStatus): void {
    for (const listener of this.listeners) {
      try {
        listener({ ...status, warnings: [...status.warnings] });
      } catch (err) {
        console.warn('[chapter-job] Listener failed:', err);
      }
    }
  }
}
