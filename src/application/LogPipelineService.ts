import type { IDraftService, IPipelineService, IRunLogService } from '@domain/interfaces';
import type {
  AgentName,
  PassKind,
  PlanRun,
  PipelinePhase,
  PipelinePhaseId,
  Run,
  RunEventBody,
  RunLog,
  RunLogIssue,
} from '@domain/types';
import { PHASE_TYPES, PHASE_TYPE_ALIAS, PIPELINE_PHASES } from '@domain/constants';
import { currentRun, reopenEvents } from './runLog';
import { planView } from './runPlan';

/** What the log tells the composition root. Reports repeat only when they change. */
export type PipelineLogReport =
  | { kind: 'migrated' | 'remigrated'; bookSlug: string; notice: string | null }
  | { kind: 'issues'; bookSlug: string; issues: RunLogIssue[] }
  | { kind: 'error'; bookSlug: string; during: string; message: string };

/**
 * LogPipelineService — the pipeline, decided by the run log (#87, PR 2).
 *
 * The 15 rows the renderer shows are projected from the book's run log.
 * Position and completion come from the log:
 *
 * - A run is ready when an output differs from the hash recorded when the
 *   run started (no word counts). Draft and Mechanical Fixes still wait for
 *   the book status, until the app takes status over.
 * - Done on a run that isn't ready records a skip. No placeholder file is
 *   written.
 * - Revert reopens the run and every later finished one.
 *
 * `pipeline-state.json` is still written (by the wrapped PipelineService),
 * so an older build opens the book where it was. When it changes under the
 * log (an older build was used), the book is migrated again as a new epoch.
 * An unreadable file confirms nothing.
 *
 * A book becomes tracked when it is opened (`openBook`) or already has a
 * log. Until then every call goes straight to the wrapped service.
 */
export class LogPipelineService implements IPipelineService {
  private open = new Set<string>();
  private lastReported = new Map<string, string>();

  constructor(
    private legacy: IPipelineService,
    private runLog: IRunLogService,
    private report: (report: PipelineLogReport) => void,
    /** Takes a draft when a rewriting run starts. */
    private drafts?: Pick<IDraftService, 'ensureRunDraft'>,
  ) {}

  /** The author opened this book: its next detection migrates it. */
  openBook(bookSlug: string): void {
    this.open.add(bookSlug);
  }

  async detectPhases(bookSlug: string): Promise<PipelinePhase[]> {
    let log: RunLog | null;
    try {
      log = await this.sync(bookSlug);
      if (log) {
        const projected = await this.runLog.projectLegacy(bookSlug, log);
        this.clearError(bookSlug, 'detect');
        return PIPELINE_PHASES.map((phase) => ({
          id: phase.id,
          label: phase.label,
          agent: phase.agent,
          status: projected[phase.id] ?? 'locked',
          description: phase.description,
        }));
      }
    } catch (err) {
      this.reportError(bookSlug, 'detect', err);
    }
    return this.legacy.detectPhases(bookSlug);
  }

  async getActivePhase(bookSlug: string): Promise<PipelinePhase | null> {
    const phases = await this.detectPhases(bookSlug);
    return phases.find((p) => p.status === 'active' || p.status === 'pending-completion') ?? null;
  }

  getAgentForPhase(phaseId: PipelinePhaseId): AgentName | null {
    return this.legacy.getAgentForPhase(phaseId);
  }

  async confirmPhaseAdvancement(bookSlug: string, phaseId: PipelinePhaseId): Promise<void> {
    const log = await this.sync(bookSlug);
    const run = log && this.runOf(log, phaseId);
    if (!log || !run) return this.legacy.confirmPhaseAdvancement(bookSlug, phaseId);

    if (run.state === 'done' || run.state === 'skipped') return;
    if (currentRun(log)?.id !== run.id || !(await this.runLog.isReady(bookSlug, run))) {
      throw new Error(`"${this.label(phaseId)}" has no new output to confirm yet.`);
    }
    // An added pass has no row in the state file; confirming would move the legacy position.
    if (run.legacyPhase) await this.legacy.confirmPhaseAdvancement(bookSlug, phaseId);
    await this.record(bookSlug, (current) => this.runLog.doneEvents(bookSlug, current, run.id));
  }

  async markPhaseComplete(bookSlug: string, phaseId: PipelinePhaseId): Promise<void> {
    const log = await this.sync(bookSlug);
    const run = log && this.runOf(log, phaseId);
    if (!log || !run) return this.legacy.markPhaseComplete(bookSlug, phaseId);

    if (run.state === 'done' || run.state === 'skipped') return;
    if (currentRun(log)?.id !== run.id) {
      throw new Error(`"${this.label(phaseId)}" is not the current step.`);
    }

    if (!run.legacyPhase) {
      // An added pass: the log alone records it, the state file stays as it is.
      // A step with no output file of its own is done when the author says so.
      const ready = PHASE_TYPES[run.type].gate === 'action' || (await this.runLog.isReady(bookSlug, run));
      await this.record(bookSlug, (current) =>
        ready
          ? this.runLog.doneEvents(bookSlug, current, run.id)
          : this.runLog.skipEvents(bookSlug, current, run.id, 'Marked done by the author without new output.'),
      );
      return;
    }

    if (phaseId === 'revision') return this.completeRevision(bookSlug);

    if (phaseId === 'first-draft' || phaseId === 'mechanical-fixes') {
      // These move the book's status; the wrapped service does that and confirms.
      await this.legacy.markPhaseComplete(bookSlug, phaseId);
      await this.record(bookSlug, (current) => this.runLog.doneEvents(bookSlug, current, run.id));
      return;
    }

    const ready = await this.runLog.isReady(bookSlug, run);
    await this.legacy.confirmPhaseAdvancement(bookSlug, phaseId);
    await this.record(bookSlug, (current) =>
      ready
        ? this.runLog.doneEvents(bookSlug, current, run.id)
        : this.runLog.skipEvents(bookSlug, current, run.id, 'Marked done by the author without new output.'),
    );
  }

  async completeRevision(bookSlug: string): Promise<void> {
    const log = await this.sync(bookSlug);
    const run = log && this.runOf(log, 'revision');
    // An added revision pass archives through its run; the legacy revision phase is not its own.
    if (run && !run.legacyPhase) {
      await this.record(bookSlug, (current) => this.runLog.doneEvents(bookSlug, current, run.id));
      return;
    }
    await this.legacy.completeRevision(bookSlug);
    if (!run) return;
    await this.record(bookSlug, (current) => this.runLog.doneEvents(bookSlug, current, run.id));
  }

  async revertPhase(bookSlug: string, phaseId: PipelinePhaseId): Promise<void> {
    const log = await this.sync(bookSlug);
    await this.legacy.revertPhase(bookSlug, phaseId);
    if (!log) return;
    await this.record(bookSlug, async (current) => {
      const from = current.runs.findIndex((r) => r.legacyPhase === phaseId);
      return from === -1 ? [] : reopenEvents(current, current.runs.slice(from).map((r) => r.id));
    });
  }

  // ── The plan ────────────────────────────────────────────────────────────

  async getPlan(bookSlug: string): Promise<PlanRun[]> {
    try {
      const log = await this.sync(bookSlug);
      return log ? planView(log) : [];
    } catch (err) {
      this.reportError(bookSlug, 'plan', err);
      return [];
    }
  }

  async addPass(bookSlug: string, kind: PassKind): Promise<void> {
    const log = await this.sync(bookSlug);
    if (!log) throw new Error('Open the book first: its pipeline has no plan yet.');
    await this.record(bookSlug, (current) => this.runLog.addPassEvents(bookSlug, current, kind));
  }

  async approveRun(bookSlug: string, runId: string): Promise<void> {
    await this.decide(bookSlug, runId, 'approved');
  }

  async declineRun(bookSlug: string, runId: string): Promise<void> {
    await this.decide(bookSlug, runId, 'declined');
  }

  private async decide(bookSlug: string, runId: string, e: 'approved' | 'declined'): Promise<void> {
    const log = await this.sync(bookSlug);
    const run = log?.runs.find((r) => r.id === runId);
    if (!run || run.state !== 'proposed') throw new Error('That run is not waiting for a decision.');
    await this.record(bookSlug, async () => [{ e, run: runId }]);
  }

  // ── Log upkeep ──────────────────────────────────────────────────────────

  /**
   * The book's log, current with pipeline-state.json; null when the book
   * isn't tracked. Migrates when the log is missing (opened books only) or
   * no longer matches the state file.
   */
  private async sync(bookSlug: string): Promise<RunLog | null> {
    let log = await this.runLog.load(bookSlug);
    if (!log.migrated && !this.open.has(bookSlug)) return null;

    if (!log.migrated || log.legacySha !== (await this.runLog.legacyStateHash(bookSlug))) {
      // The wrapped service creates a missing state file and reads the rest.
      // Skips leave no files, so the old rules would call them unfinished.
      const skipped: Partial<Record<PipelinePhaseId, string>> = {};
      for (const run of log.runs) {
        if (run.state === 'skipped' && run.legacyPhase) {
          skipped[run.legacyPhase] = run.skipReason ?? 'Skipped by the author.';
        }
      }
      const phases = await this.legacy.detectPhases(bookSlug, Object.keys(skipped) as PipelinePhaseId[]);
      const result = await this.runLog.migrate(bookSlug, phases, skipped);
      log = result.log;
      if (result.outcome !== 'up-to-date') {
        this.report({ kind: result.outcome, bookSlug, notice: result.notice });
      }
    }

    if (log.issues.length > 0 && this.changed(bookSlug, 'issues', JSON.stringify(log.issues))) {
      this.report({ kind: 'issues', bookSlug, issues: log.issues });
    }
    return log;
  }

  /** Append the events, and note the state file's new hash in the same write. */
  private async record(
    bookSlug: string,
    plan: (log: RunLog) => Promise<RunEventBody[]>,
  ): Promise<void> {
    const sha256 = await this.runLog.legacyStateHash(bookSlug);
    const next = await this.runLog.update(bookSlug, async (log) => {
      const bodies = await plan(log);
      if (sha256 !== log.legacySha) bodies.push({ e: 'legacy-synced', sha256 });
      return bodies;
    });

    const current = currentRun(next);
    if (current?.state !== 'active' || !this.drafts) return;
    try {
      await this.drafts.ensureRunDraft(bookSlug, current.id);
      this.clearError(bookSlug, 'draft');
    } catch (err) {
      // The step still stands; the queue and chat try again before rewriting.
      this.reportError(bookSlug, 'draft', err);
    }
  }

  /**
   * The run a phase ID means: the current run when it is an added pass using
   * that phase's agent and actions, else the run that replaced the phase.
   */
  private runOf(log: RunLog, phaseId: PipelinePhaseId): Run | undefined {
    const current = currentRun(log);
    if (current && !current.legacyPhase && PHASE_TYPE_ALIAS[current.type] === phaseId) return current;
    return log.runs.find((r) => r.legacyPhase === phaseId);
  }

  private label(phaseId: PipelinePhaseId): string {
    return PIPELINE_PHASES.find((p) => p.id === phaseId)?.label ?? phaseId;
  }

  private reportError(bookSlug: string, during: string, err: unknown): void {
    const message = err instanceof Error ? err.message : String(err);
    if (this.changed(bookSlug, `error:${during}`, message)) {
      this.report({ kind: 'error', bookSlug, during, message });
    }
  }

  private clearError(bookSlug: string, during: string): void {
    this.lastReported.delete(`${bookSlug}\0error:${during}`);
  }

  private changed(bookSlug: string, kind: string, signature: string): boolean {
    const key = `${bookSlug}\0${kind}`;
    if (this.lastReported.get(key) === signature) return false;
    this.lastReported.set(key, signature);
    return true;
  }
}
