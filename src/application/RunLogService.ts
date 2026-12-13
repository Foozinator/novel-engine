import type { IFileSystemService, IRunLogService } from '@domain/interfaces';
import type {
  BookStatus,
  PassKind,
  PhaseStatus,
  PhaseType,
  PipelinePhase,
  PipelinePhaseId,
  Run,
  RunBaseline,
  RunEventBody,
  RunLog,
  RunLogMigration,
  RunOutput,
  RunReport,
  RunSummary,
} from '@domain/types';
import {
  LEGACY_PHASE_SLOTS,
  PHASE_TYPES,
  PIPELINE_STATE_FILE,
  RUN_LOG_FILE,
  phaseTypeOutputs,
} from '@domain/constants';
import { archivePath, archiveVersions } from './archives';
import { addPassEvents, planView, runContextText } from './runPlan';
import {
  countWords,
  currentRun,
  parseRunLog,
  passId,
  projectStatuses,
  runId,
  sha256Text,
  stampEvents,
} from './runLog';

const FIRST_DRAFT_IN_PROGRESS: ReadonlySet<BookStatus> = new Set(['scaffolded', 'outlining', 'first-draft']);
const COPY_EDIT_OR_LATER: ReadonlySet<BookStatus> = new Set(['copy-edit', 'final', 'published']);

type LegacyStatuses = Partial<Record<PipelinePhaseId, PhaseStatus>>;

/**
 * RunLogService — reads and appends a book's run log (#87).
 *
 * Writes go through `update`, one book at a time: read, fold, plan, check
 * that the new events fold cleanly, then append. A torn last line is left
 * in place (reads skip it) and the next append starts on a new line.
 *
 * The migration writes the log and nothing else, so an older build still
 * opens the book where it was. Deleting the log undoes it; the next open
 * migrates again.
 */
export class RunLogService implements IRunLogService {
  /** Tail of each book's write queue. */
  private queues = new Map<string, Promise<unknown>>();

  constructor(
    private fs: IFileSystemService,
    private clock: () => string = () => new Date().toISOString(),
  ) {}

  async load(bookSlug: string): Promise<RunLog> {
    return parseRunLog((await this.read(bookSlug, RUN_LOG_FILE)) ?? '', bookSlug);
  }

  update(bookSlug: string, plan: (log: RunLog) => Promise<RunEventBody[]>): Promise<RunLog> {
    return this.exclusive(bookSlug, async () => {
      const raw = (await this.read(bookSlug, RUN_LOG_FILE)) ?? '';
      const log = parseRunLog(raw, bookSlug);
      const bodies = await plan(log);
      if (bodies.length === 0) return log;

      const lead = raw.length > 0 && !raw.endsWith('\n') ? '\n' : '';
      const lines = stampEvents(bodies, log.lastSeq, this.clock()).map((ev) => JSON.stringify(ev));
      const text = `${lead}${lines.join('\n')}\n`;

      const next = parseRunLog(raw + text, bookSlug);
      const firstNewLine = raw.split('\n').length + (lead ? 1 : 0);
      const refused = next.issues.filter((issue) => issue.line >= firstNewLine);
      if (refused.length > 0) {
        throw new Error(
          `Run log of "${bookSlug}" refused new events: ${refused.map((r) => r.reason).join('; ')}`,
        );
      }

      await this.fs.appendFile(bookSlug, RUN_LOG_FILE, text);
      return next;
    });
  }

  async migrate(
    bookSlug: string,
    legacy: PipelinePhase[],
    skipped: Partial<Record<PipelinePhaseId, string>> = {},
  ): Promise<RunLogMigration> {
    let outcome: RunLogMigration['outcome'] = 'up-to-date';
    let notice: string | null = null;

    const log = await this.update(bookSlug, async (current) => {
      const raw = await this.read(bookSlug, PIPELINE_STATE_FILE);
      const sha = raw === null ? null : sha256Text(raw);
      if (current.migrated && current.legacySha === sha) return [];

      let confirmedPhases: string[] | null = null;
      let readable = true;
      if (raw !== null) {
        try {
          const parsed = JSON.parse(raw) as { confirmedPhases?: unknown } | null;
          confirmedPhases = Array.isArray(parsed?.confirmedPhases)
            ? parsed.confirmedPhases.filter((p): p is string => typeof p === 'string')
            : [];
        } catch {
          readable = false;
          notice = `${PIPELINE_STATE_FILE} could not be read. The pipeline position was rebuilt from the book's files; check it.`;
        }
      }

      outcome = current.migrated ? 'remigrated' : 'migrated';
      const statuses: LegacyStatuses = Object.fromEntries(legacy.map((p) => [p.id, p.status]));
      const bodies = await this.migrationEvents(bookSlug, current, statuses, skipped);
      return [
        {
          e: 'migrated',
          from: { file: PIPELINE_STATE_FILE, sha256: sha, confirmedPhases, readable },
          legacy: statuses,
          batch: bodies.length,
        },
        ...bodies,
      ];
    });

    return { outcome, log, notice };
  }

  async legacyStateHash(bookSlug: string): Promise<string | null> {
    const raw = await this.read(bookSlug, PIPELINE_STATE_FILE);
    return raw === null ? null : sha256Text(raw);
  }

  async isReady(bookSlug: string, run: Run): Promise<boolean> {
    if (run.state !== 'active') return false;
    const def = PHASE_TYPES[run.type];
    if (def.gate === 'action') return run.baseline === null || (await this.statusReached(bookSlug, run.type));

    const paths = phaseTypeOutputs(run.type, bookSlug);
    if (paths.length === 0) return false;
    // No recorded baseline: whatever is there counts as this run's work.
    let changed = run.baseline === null || run.baseline === undefined;
    for (const path of paths) {
      const content = await this.read(bookSlug, path);
      if (content === null || countWords(content) < def.minWords) return false;
      if (run.baseline && run.baseline[path] !== sha256Text(content)) changed = true;
    }
    return changed;
  }

  /**
   * Draft and Mechanical Fixes still finish when the book's status moves
   * on (the app takes over status in a later step of #87). Other action
   * runs wait for the author.
   */
  private async statusReached(bookSlug: string, type: PhaseType): Promise<boolean> {
    try {
      if (type === 'draft') {
        const words = (await this.fs.countWordsPerChapter(bookSlug)).reduce((sum, ch) => sum + ch.wordCount, 0);
        if (words <= 1000) return false;
        return !FIRST_DRAFT_IN_PROGRESS.has((await this.fs.getBookMeta(bookSlug)).status);
      }
      if (type === 'mechanical-fixes') {
        if ((await this.read(bookSlug, 'source/audit-report.md')) === null) return false;
        return COPY_EDIT_OR_LATER.has((await this.fs.getBookMeta(bookSlug)).status);
      }
    } catch {
      // Unreadable book: not ready.
    }
    return false;
  }

  async projectLegacy(bookSlug: string, log: RunLog): Promise<LegacyStatuses> {
    const current = currentRun(log);
    return projectStatuses(log, current ? await this.isReady(bookSlug, current) : false);
  }

  async listRuns(bookSlug: string): Promise<RunSummary[]> {
    const log = await this.load(bookSlug);
    if (!log.migrated) return [];

    const live = new Map<string, string | null>();
    const liveContent = async (path: string): Promise<string | null> => {
      if (!live.has(path)) live.set(path, await this.read(bookSlug, path));
      return live.get(path) ?? null;
    };

    const counted = log.runs.filter((r) => r.state !== 'declined' && r.state !== 'proposed');
    const total = (type: PhaseType) => counted.filter((r) => r.type === type).length;
    const seen = new Map<PhaseType, number>();

    const summaries: RunSummary[] = [];
    for (const run of counted) {
      const n = (seen.get(run.type) ?? 0) + 1;
      seen.set(run.type, n);

      const def = PHASE_TYPES[run.type];
      const paths = phaseTypeOutputs(run.type, bookSlug);
      if (paths.length === 0 || run.state === 'planned') continue;

      const outputs: RunReport[] = [];
      if (run.state === 'active') {
        for (const path of paths) {
          const content = await liveContent(path);
          if (content !== null) outputs.push({ path, words: countWords(content), where: path });
        }
      } else {
        const later = counted.slice(counted.indexOf(run) + 1);
        for (const out of run.outputs) {
          const where = await this.locate(bookSlug, log, out, liveContent);
          // Content not found anywhere: if no later run has written the file,
          // the live one is this run's report, changed since.
          const rewritten = later.some(
            (r) => (r.state === 'done' || r.state === 'active') && phaseTypeOutputs(r.type, bookSlug).includes(out.path),
          );
          const current = where === null && !rewritten ? await liveContent(out.path) : null;
          outputs.push(
            current !== null
              ? { path: out.path, words: countWords(current), where: out.path, edited: true }
              : { path: out.path, words: out.words, where },
          );
        }
      }
      summaries.push({
        id: run.id,
        type: run.type,
        label: total(run.type) > 1 ? `${def.label} ${n}` : def.label,
        agent: def.agent,
        state: run.state,
        outputs,
      });
    }
    return summaries;
  }

  /** Where a recorded output is now: the live file, a recorded archive, or any archive with the same content. */
  private async locate(
    bookSlug: string,
    log: RunLog,
    out: RunOutput,
    liveContent: (path: string) => Promise<string | null>,
  ): Promise<string | null> {
    const current = await liveContent(out.path);
    if (current !== null && sha256Text(current) === out.sha256) return out.path;

    for (const note of log.archived) {
      if (note.path === out.path && note.sha256 === out.sha256 && (await this.read(bookSlug, note.to)) !== null) {
        return note.to;
      }
    }
    for (const version of (await archiveVersions(this.fs, bookSlug, out.path)).reverse()) {
      const to = archivePath(out.path, version);
      const content = await this.read(bookSlug, to);
      if (content !== null && sha256Text(content) === out.sha256) return to;
    }
    return null;
  }

  async doneEvents(bookSlug: string, log: RunLog, id: string): Promise<RunEventBody[]> {
    const run = log.runs.find((r) => r.id === id);
    if (!run || (run.state !== 'planned' && run.state !== 'active')) return [];

    const bodies: RunEventBody[] = [
      { e: 'done', run: id, outputs: await this.outputRefs(bookSlug, run.type) },
    ];
    // The next run starts now: today's outputs are its baseline.
    const next = log.runs.find((r) => r.id !== id && (r.state === 'planned' || r.state === 'active'));
    if (next?.state === 'planned') {
      bodies.push({ e: 'started', run: next.id, baseline: await this.baselineOf(bookSlug, next.type) });
    }
    return bodies;
  }

  async skipEvents(bookSlug: string, log: RunLog, id: string, reason: string): Promise<RunEventBody[]> {
    const run = log.runs.find((r) => r.id === id);
    if (!run || (run.state !== 'planned' && run.state !== 'active')) return [];

    const bodies: RunEventBody[] = [{ e: 'skipped', run: id, reason }];
    const next = log.runs.find((r) => r.id !== id && (r.state === 'planned' || r.state === 'active'));
    if (next?.state === 'planned') {
      bodies.push({ e: 'started', run: next.id, baseline: await this.baselineOf(bookSlug, next.type) });
    }
    return bodies;
  }

  async runContext(bookSlug: string, runId: string): Promise<string | null> {
    const log = await this.load(bookSlug);
    if (!log.migrated || !log.runs.some((r) => r.id === runId)) return null;
    return runContextText(log, runId, planView(log), await this.listRuns(bookSlug));
  }

  addPassEvents(bookSlug: string, log: RunLog, kind: PassKind): Promise<RunEventBody[]> {
    return addPassEvents(log, kind, (type) => this.baselineOf(bookSlug, type));
  }

  // ── Migration ───────────────────────────────────────────────────────────

  /**
   * One planned run per legacy phase, then the state each one is in:
   * complete → done (outputs located by content), pending-completion →
   * started with an unknown baseline (its files count as new), active →
   * started with today's hashes as the baseline, locked → planned.
   * Run and pass numbers continue after any earlier epoch.
   */
  private async migrationEvents(
    bookSlug: string,
    current: RunLog,
    statuses: LegacyStatuses,
    skipped: Partial<Record<PipelinePhaseId, string>>,
  ): Promise<RunEventBody[]> {
    const id = (i: number) => runId(current.maxRun + i + 1);
    const bodies: RunEventBody[] = LEGACY_PHASE_SLOTS.map((slot, i) => ({
      e: 'planned',
      run: id(i),
      type: slot.type,
      pass: passId(current.maxPass + slot.passIndex + 1),
      passKind: slot.passKind,
      after: i === 0 ? null : id(i - 1),
      origin: 'migration',
      legacyPhase: slot.legacyPhase,
    }));

    // A skipped run made no output: it takes none of the versions on disk.
    const forOutputs: LegacyStatuses = { ...statuses };
    for (const phase of Object.keys(skipped) as PipelinePhaseId[]) {
      if (statuses[phase] === 'complete') forOutputs[phase] = 'locked';
    }
    const outputs = await this.attributeOutputs(bookSlug, forOutputs);
    for (const [i, slot] of LEGACY_PHASE_SLOTS.entries()) {
      const status = statuses[slot.legacyPhase] ?? 'locked';
      const skipReason = skipped[slot.legacyPhase];
      if (status === 'complete' && skipReason !== undefined) {
        bodies.push({ e: 'skipped', run: id(i), reason: skipReason });
      } else if (status === 'complete') {
        bodies.push({ e: 'done', run: id(i), outputs: outputs.get(i) ?? [] });
      } else if (status === 'pending-completion') {
        bodies.push({ e: 'started', run: id(i), baseline: null });
      } else if (status === 'active') {
        bodies.push({ e: 'started', run: id(i), baseline: await this.baselineOf(bookSlug, slot.type) });
      }
    }
    return bodies;
  }

  /**
   * Give each finished legacy phase the content it produced. Per output
   * path, the versions are its archives (oldest first) then the live file,
   * with repeats collapsed. Walking that path's phases from the last back,
   * each takes the newest version not yet taken. An active phase keeps a
   * live file it has rewritten since the newest archive. Versions left
   * over (abandoned attempts) stay on disk, unattributed.
   */
  private async attributeOutputs(
    bookSlug: string,
    statuses: LegacyStatuses,
  ): Promise<Map<number, RunOutput[]>> {
    const result = new Map<number, RunOutput[]>();
    const paths = new Set(LEGACY_PHASE_SLOTS.flatMap((s) => phaseTypeOutputs(s.type, bookSlug)));

    for (const path of paths) {
      const chain: { sha: string; words: number }[] = [];
      for (const version of await archiveVersions(this.fs, bookSlug, path)) {
        const content = await this.read(bookSlug, archivePath(path, version));
        if (content !== null) chain.push({ sha: sha256Text(content), words: countWords(content) });
      }
      const newestArchive = chain.length > 0 ? chain[chain.length - 1].sha : null;
      const live = await this.read(bookSlug, path);
      const liveSha = live === null ? null : sha256Text(live);
      if (live !== null && liveSha !== null) chain.push({ sha: liveSha, words: countWords(live) });
      const versions = chain.filter((c, i) => i === 0 || c.sha !== chain[i - 1].sha);

      const slots = LEGACY_PHASE_SLOTS.map((slot, i) => ({ slot, i })).filter(({ slot }) =>
        phaseTypeOutputs(slot.type, bookSlug).includes(path),
      );
      for (const { slot, i } of slots.reverse()) {
        const status = statuses[slot.legacyPhase] ?? 'locked';
        if (status === 'locked') continue;
        if (status === 'active') {
          if (liveSha !== null && newestArchive !== null && liveSha !== newestArchive) versions.pop();
          continue;
        }
        const taken = versions.pop();
        if (!taken || status !== 'complete') continue;
        result.set(i, [...(result.get(i) ?? []), { path, sha256: taken.sha, words: taken.words }]);
      }
    }
    return result;
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  private async baselineOf(bookSlug: string, type: PhaseType): Promise<RunBaseline> {
    const baseline: RunBaseline = {};
    for (const path of phaseTypeOutputs(type, bookSlug)) {
      const content = await this.read(bookSlug, path);
      baseline[path] = content === null ? null : sha256Text(content);
    }
    return baseline;
  }

  private async outputRefs(bookSlug: string, type: PhaseType): Promise<RunOutput[]> {
    const refs: RunOutput[] = [];
    for (const path of phaseTypeOutputs(type, bookSlug)) {
      const content = await this.read(bookSlug, path);
      if (content !== null) refs.push({ path, sha256: sha256Text(content), words: countWords(content) });
    }
    return refs;
  }

  private async read(bookSlug: string, path: string): Promise<string | null> {
    try {
      return await this.fs.readFile(bookSlug, path);
    } catch {
      return null;
    }
  }

  /** Run `task` after every earlier task for the same book has settled. */
  private exclusive<T>(bookSlug: string, task: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(bookSlug) ?? Promise.resolve();
    const result = previous.then(task);
    const tail = result.catch(() => undefined);
    this.queues.set(bookSlug, tail);
    void tail.then(() => {
      if (this.queues.get(bookSlug) === tail) this.queues.delete(bookSlug);
    });
    return result;
  }
}
