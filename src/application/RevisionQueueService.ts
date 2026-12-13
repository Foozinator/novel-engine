import { nanoid } from 'nanoid';
import { createHash } from 'crypto';
import type {
  RunToolReport,
  RevisionPlan,
  RevisionSession,
  RevisionSessionStatus,
  RevisionQueueEvent,
  QueueMode,
  QueueStatus,
  ApprovalAction,
  GateKind,
  AgentName,
  StreamEvent,
  Agent,
  AppSettings,
  Run,
  RunLog,
} from '@domain/types';
import { EMPTY_TOOL_REPORT, addToolToReport, hasToolReport } from '@domain/toolReport';
import type {
  IRevisionQueueService,
  IFileSystemService,
  IProviderRegistry,
  IAgentService,
  IDatabaseService,
  ISettingsService,
  IVersionService,
  IDraftService,
  IRunLogService,
} from '@domain/interfaces';
import {
  AGENT_REGISTRY,
  CLAUDE_CLI_PROVIDER_ID,
  MULTI_CALL_MAX_RETRIES,
  MULTI_CALL_RETRY_EXTRA_TURNS,
  REVISION_QUEUE_PROTOCOL,
  MAX_AUTO_GATE_REPLIES,
  phaseTypeOutputs,
} from '@domain/constants';
import { latestPlanArchive, type PlanArchive } from './archives';
import { ContextBuilder } from './ContextBuilder';
import { classifyGate, isSessionComplete } from './revisionGate';
import { queuePlanRun, sha256Text } from './runLog';

/** Fixed follow-up for an approved yes/no gate. */
const APPROVE_REPLY = 'Approved. Continue with the next task.';

// ── Cache types ──────────────────────────────────────────────────────

/** Structured output from the wrangler CLI parse. */
type ParsedWranglerOutput = {
  sessions: {
    index: number;
    title: string;
    chapters: string[];
    taskNumbers: number[];
    model: 'opus' | 'sonnet';
    prompt: string;
    notes: string;
  }[];
  totalTasks: number;
  completedTaskNumbers: number[];
  phases: { number: number; name: string; taskCount: number; completedCount: number; taskNumbers?: number[] }[];
};

/** On-disk wrangler parse cache (avoids re-calling CLI when files haven't changed). */
type PlanCache = {
  contentHash: string;
  parsed: ParsedWranglerOutput;
  cachedAt: string;
};

/** On-disk session state — survives app restarts so progress isn't lost. */
type SessionStateFile = {
  planHash: string;
  mode: QueueMode;
  /** Which revision cycle this state belongs to — `1` for the first revision
   *  cycle, `2` for mechanical fixes. Used to detect cycle transitions and
   *  auto-clear stale state from the previous cycle. Files created before this
   *  field was added default to `1` on read. */
  revisionCycle: 1 | 2;
  /** The run log's plan run this state belongs to (#87). Absent in older files
   *  and for books without a run log; then `revisionCycle` decides. */
  planRunId?: string;
  sessions: Record<number, {
    status: RevisionSessionStatus;
    conversationId: string | null;
  }>;
  /** Embedded parsed data — redundant backup of the cache file so the
   *  Wrangler is never re-called just because a dotfile got lost during
   *  a directory copy or reinstall. */
  parsed?: ParsedWranglerOutput;
};

// Non-dotfile names so they survive Finder copy, drag-drop, etc.
// Legacy dotfile paths are checked on read for migration.
const CACHE_PATH = 'source/revision-plan-cache.json';
const STATE_PATH = 'source/revision-queue-state.json';
const LEGACY_CACHE_PATH = 'source/.revision-plan-cache.json';
const LEGACY_STATE_PATH = 'source/.revision-queue-state.json';

export class RevisionQueueService implements IRevisionQueueService {
  private plans: Map<string, RevisionPlan> = new Map();
  /** Quick lookup: bookSlug → planId for the most recent plan per book. */
  private plansByBook: Map<string, string> = new Map();
  /** Cached content hash per book — avoids re-reading files on every persistState call. */
  private hashByBook: Map<string, string> = new Map();
  /** In-memory copy of the parsed Wrangler output per book — ensures writeState
   *  can always embed parsed data even if the cache file is missing on disk. */
  private parsedByBook: Map<string, ParsedWranglerOutput> = new Map();
  /** Tracks the current revision cycle per book — `1` for first revision,
   *  `2` for mechanical fixes. Set in `loadPlan()`, used by `writeState()`. */
  private cycleByBook: Map<string, 1 | 2> = new Map();
  /** The plan run each book's queue was loaded for (null: no run log). */
  private planRunByBook: Map<string, string | null> = new Map();
  private listeners: Set<(event: RevisionQueueEvent) => void> = new Set();
  /** Per-plan paused flags — keyed by planId. */
  private pausedPlans: Set<string> = new Set();
  /** Plans currently being executed by runAll — prevents concurrent runs. */
  private runningPlans: Set<string> = new Set();
  private gateResolvers: Map<string, (decision: { action: ApprovalAction; message?: string }) => void> = new Map();
  /** Kind of the gate each waiting session is stopped at. */
  private gateKinds: Map<string, GateKind> = new Map();
  private autoApproveSessionIds: Set<string> = new Set();
  /** Quick replies the queue has sent on its own per session run (see MAX_AUTO_GATE_REPLIES). */
  private autoReplyCounts: Map<string, number> = new Map();

  constructor(
    private fs: IFileSystemService,
    private providers: IProviderRegistry,
    private agents: IAgentService,
    private db: IDatabaseService,
    private settings: ISettingsService,
    private version: IVersionService,
    private runLog?: IRunLogService,
    private drafts?: Pick<IDraftService, 'ensureDraftForRewriteFrom'>,
  ) {}

  onEvent(callback: (event: RevisionQueueEvent) => void): () => void {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  private emit(event: RevisionQueueEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  // ── Hashing & cache helpers ──────────────────────────────────────

  /**
   * Compute a structural hash of the plan content.
   * Normalizes checkbox state, whitespace, and line endings before hashing
   * so that approving sessions (which ticks checkboxes in project-tasks.md)
   * does NOT invalidate the cache. Checkbox progress is tracked
   * separately via the session state file.
   */
  private computeHash(content: string): string {
    const normalized = content
      .replace(/\r\n/g, '\n')           // normalize line endings
      .replace(/- \[[xX]\]/g, '- [ ]')  // normalize checkboxes (case-insensitive)
      .replace(/[ \t]+$/gm, '')          // strip trailing whitespace per line
      .replace(/\n{3,}/g, '\n\n')        // collapse excessive blank lines
      .replace(/\n+$/, '\n');            // normalize trailing newline
    return createHash('sha256').update(normalized).digest('hex').slice(0, 16);
  }

  private async readCache(bookSlug: string): Promise<PlanCache | null> {
    // Try current path first, then legacy dotfile path
    for (const p of [CACHE_PATH, LEGACY_CACHE_PATH]) {
      try {
        const raw = await this.fs.readFile(bookSlug, p);
        const cache = JSON.parse(raw) as PlanCache;
        // Migrate legacy file to new path
        if (p === LEGACY_CACHE_PATH) {
          await this.writeCache(bookSlug, cache);
          try { await this.fs.deleteFile(bookSlug, LEGACY_CACHE_PATH); } catch { /* best-effort cleanup */ }
        }
        return cache;
      } catch {
        // ENOENT or malformed JSON — try next path
        continue;
      }
    }
    return null;
  }

  private async writeCache(bookSlug: string, cache: PlanCache): Promise<void> {
    try {
      const json = JSON.stringify(cache, null, 2);
      console.log(`[RevisionQueue] writeCache: writing ${json.length} bytes to ${CACHE_PATH} for "${bookSlug}"`);
      await this.fs.writeFile(bookSlug, CACHE_PATH, json);
      console.log(`[RevisionQueue] writeCache: success`);
    } catch (err) {
      console.error(`[RevisionQueue] writeCache FAILED for "${bookSlug}":`, err);
    }
  }

  private async readState(bookSlug: string): Promise<SessionStateFile | null> {
    // Try current path first, then legacy dotfile path
    for (const p of [STATE_PATH, LEGACY_STATE_PATH]) {
      try {
        const raw = await this.fs.readFile(bookSlug, p);
        const state = JSON.parse(raw) as SessionStateFile;
        // Migrate legacy file to new path
        if (p === LEGACY_STATE_PATH) {
          try {
            await this.fs.writeFile(bookSlug, STATE_PATH, JSON.stringify(state, null, 2));
            await this.fs.deleteFile(bookSlug, LEGACY_STATE_PATH);
          } catch { /* best-effort */ }
        }
        return state;
      } catch {
        // ENOENT or malformed JSON — try next path
        continue;
      }
    }
    return null;
  }

  /**
   * Re-read source files, re-compute the content hash, and update both
   * the on-disk cache and the in-memory hash map. Called after any operation
   * that modifies project-tasks.md or revision-prompts.md so the cache
   * stays in sync and the next loadPlan doesn't re-send to the Wrangler.
   */
  private async refreshCacheHash(bookSlug: string): Promise<void> {
    try {
      let revisionPromptsContent: string | null = null;
      let projectTasksContent: string | null = null;
      try { revisionPromptsContent = await this.fs.readFile(bookSlug, 'source/revision-prompts.md'); } catch { /* may not exist */ }
      try { projectTasksContent = await this.fs.readFile(bookSlug, 'source/project-tasks.md'); } catch { /* may not exist */ }

      const combinedContent = (revisionPromptsContent ?? '') + '\0' + (projectTasksContent ?? '');
      const newHash = this.computeHash(combinedContent);

      // Update in-memory hash
      this.hashByBook.set(bookSlug, newHash);

      // Update on-disk cache
      const cache = await this.readCache(bookSlug);
      if (cache) {
        cache.contentHash = newHash;
        await this.writeCache(bookSlug, cache);
      }
    } catch {
      // Best-effort — don't break the approval flow
    }
  }

  private async writeState(bookSlug: string, plan: RevisionPlan, contentHash: string): Promise<void> {
    // Use the in-memory parsed data directly — never depend on the cache file
    // existing on disk, since writeCache is best-effort and can silently fail.
    const parsed = this.parsedByBook.get(bookSlug);
    const revisionCycle = this.cycleByBook.get(bookSlug) ?? 1;

    const state: SessionStateFile = {
      planHash: contentHash,
      mode: plan.mode,
      revisionCycle,
      ...(this.planRunByBook.get(bookSlug) ? { planRunId: this.planRunByBook.get(bookSlug) as string } : {}),
      sessions: {},
      parsed,
    };
    for (const s of plan.sessions) {
      state.sessions[s.index] = {
        status: s.status,
        conversationId: s.conversationId,
      };
    }
    try {
      await this.fs.writeFile(bookSlug, STATE_PATH, JSON.stringify(state, null, 2));
    } catch {
      // Best-effort
    }
  }

  /**
   * The plan run the queue should load, from the run log; null when the book
   * has no log or no plan run has started (the cycle is then guessed from
   * files). Throws when the run has no plan for the queue yet:
   * - the run is active and the live plan still has the hashes recorded when it started;
   * - the run was skipped;
   * - a copy edit after it is finished or ready, so Forge has to write the next plan.
   */
  private async planRunFor(
    bookSlug: string,
    hasPlanFiles: boolean,
  ): Promise<{ run: Run; cycle: 1 | 2 } | null> {
    if (!this.runLog) return null;
    let log: RunLog;
    try {
      log = await this.runLog.load(bookSlug);
    } catch {
      return null;
    }
    if (!log.migrated) return null;
    const run = queuePlanRun(log);
    if (!run) return null;

    const fixes = run.type === 'fix-plan';
    const noPlan = (why: string, nextIsFixes = fixes): Error =>
      new Error(`No ${nextIsFixes ? 'mechanical fixes' : 'revision'} plan yet: ${why} Run Forge to write it.`);

    if (hasPlanFiles) {
      if (run.state === 'skipped') throw noPlan('that step was skipped.');
      if (run.state === 'active' && run.baseline) {
        let unchanged = true;
        for (const path of phaseTypeOutputs(run.type, bookSlug)) {
          let content: string | null = null;
          try {
            content = await this.fs.readFile(bookSlug, path);
          } catch {
            // Missing counts as unchanged only if it was missing at the start
          }
          if ((content === null ? null : sha256Text(content)) !== (run.baseline[path] ?? null)) unchanged = false;
        }
        if (unchanged) throw noPlan('the plan on disk is still the earlier one.');
      }
      const index = log.runs.indexOf(run);
      for (const later of log.runs.slice(index + 1)) {
        if (later.type !== 'copy-edit') continue;
        const finished = later.state === 'done' || later.state === 'skipped';
        if (finished || (later.state === 'active' && (await this.runLog.isReady(bookSlug, later)))) {
          throw noPlan('the plan on disk is the one the earlier revision ran from.', true);
        }
      }
    }
    return { run, cycle: fixes ? 2 : 1 };
  }

  /**
   * True when the live plan matches the newest archived plan (checkbox ticks
   * ignored), i.e. no new plan has been written since it was archived. A
   * file missing from the archive counts as matching only when it is also
   * missing live.
   */
  private async isArchivedPlan(
    bookSlug: string,
    archive: PlanArchive,
    tasks: string | null,
    prompts: string | null,
  ): Promise<boolean> {
    const same = async (archivedPath: string | null, live: string | null): Promise<boolean> => {
      if (!archivedPath) return live === null;
      if (live === null) return false;
      try {
        return this.computeHash(await this.fs.readFile(bookSlug, archivedPath)) === this.computeHash(live);
      } catch {
        return false;
      }
    };
    const [tasksSame, promptsSame] = await Promise.all([
      same(archive.tasks, tasks),
      same(archive.prompts, prompts),
    ]);
    return tasksSame && promptsSame;
  }

  // ── Plan loading with cache ──────────────────────────────────────

  async loadPlan(bookSlug: string): Promise<RevisionPlan> {
    // 1. Read source files
    let revisionPromptsContent: string | null = null;
    let projectTasksContent: string | null = null;

    this.emit({ type: 'plan:loading-step', step: 'Reading source files…' });
    try {
      revisionPromptsContent = await this.fs.readFile(bookSlug, 'source/revision-prompts.md');
    } catch {
      // File may not exist
    }
    try {
      projectTasksContent = await this.fs.readFile(bookSlug, 'source/project-tasks.md');
    } catch {
      // File may not exist
    }

    // 1a. Which plan is this? With a run log, the queue belongs to the plan
    // run (Forge's revision plan or fix plan) it was written by. Without one,
    // the cycle is guessed from the audit report and the plan archives.
    const [auditExists, planArchive] = await Promise.all([
      this.fs.fileExists(bookSlug, 'source/audit-report.md'),
      latestPlanArchive(this.fs, bookSlug),
    ]);
    const hasPlanFiles = Boolean(revisionPromptsContent || projectTasksContent);

    const logPlan = await this.planRunFor(bookSlug, hasPlanFiles);
    let currentCycle: 1 | 2;
    if (logPlan) {
      currentCycle = logPlan.run.type === 'fix-plan' ? 2 : 1;
    } else {
      // Sable's output (audit-report.md) signals the copy-edit phase is complete,
      // meaning we are now in the SECOND revision cycle (mechanical fixes).
      // The first-cycle plan must have been archived (Complete Revision copies
      // it; a Forge run moves it) before the second queue can load. If it wasn't,
      // or the live plan is still that archived plan, the live files belong to
      // the first cycle and must not be run as the second cycle's plan.
      if (auditExists && hasPlanFiles) {
        if (!planArchive) {
          throw new Error(
            'Sable has completed copy editing, but the first revision plan has not been archived yet. ' +
            'Complete the revision, then run Forge to write the mechanical fixes plan.',
          );
        }
        if (await this.isArchivedPlan(bookSlug, planArchive, projectTasksContent, revisionPromptsContent)) {
          throw new Error(
            `No mechanical fixes plan yet: the plan on disk is the one already archived as version ${planArchive.version}. ` +
            'Run Forge to write the mechanical fixes plan.',
          );
        }
      }
      currentCycle = auditExists && planArchive !== null ? 2 : 1;
    }
    const planRunId = logPlan?.run.id ?? null;
    this.cycleByBook.set(bookSlug, currentCycle);
    this.planRunByBook.set(bookSlug, planRunId);

    // Auto-clear state left by another plan. With run ids the state's plan run
    // is compared with this one, and a different id clears only when the plan
    // content differs too: a book migrated again gets new run ids, and the
    // author's progress on the same plan stays. Otherwise the saved cycle decides.
    const savedStateForCycleCheck = await this.readState(bookSlug);
    if (savedStateForCycleCheck) {
      const savedRun = savedStateForCycleCheck.planRunId;
      let stale: boolean;
      if (planRunId && savedRun) {
        const hash = this.computeHash((revisionPromptsContent ?? '') + '\0' + (projectTasksContent ?? ''));
        stale = savedRun !== planRunId && savedStateForCycleCheck.planHash !== hash;
      } else {
        stale = (savedStateForCycleCheck.revisionCycle ?? 1) !== currentCycle;
      }
      if (stale) {
        console.log(
          `[RevisionQueue] Plan changed (state: ${savedRun ?? `cycle ${savedStateForCycleCheck.revisionCycle ?? 1}`}, ` +
          `now: ${planRunId ?? `cycle ${currentCycle}`}). Clearing stale cache and state.`,
        );
        await this.clearCache(bookSlug);
        // clearCache forgets these
        this.cycleByBook.set(bookSlug, currentCycle);
        this.planRunByBook.set(bookSlug, planRunId);
      }
    }

    if (!revisionPromptsContent && !projectTasksContent) {
      if (auditExists) {
        throw new Error(
          'No mechanical fixes plan found. Run Forge to generate the mechanical fixes task list and session prompts.',
        );
      }
      throw new Error('No revision plan found. Run Forge first to generate project tasks and revision prompts.');
    }

    // 2. Compute content hash
    const combinedContent = (revisionPromptsContent ?? '') + '\0' + (projectTasksContent ?? '');
    const contentHash = this.computeHash(combinedContent);

    // 3. Check disk cache — if hash matches, skip the CLI call entirely.
    //    Fallback chain: cache file → state file (embedded parsed) → Wrangler CLI.
    //    A cache with 0 sessions is treated as invalid (Wrangler returned garbage).
    let parsed: ParsedWranglerOutput;
    const rawCache = await this.readCache(bookSlug);
    const cache = rawCache?.parsed?.sessions?.length ? rawCache : null;
    const savedState = await this.readState(bookSlug);

    if (cache && cache.contentHash === contentHash) {
      this.emit({ type: 'plan:loading-step', step: 'Loaded from cache (files unchanged)' });
      parsed = cache.parsed;
    } else if (savedState?.parsed?.sessions?.length && savedState.planHash === contentHash) {
      // No valid cache but the state file has embedded parsed data AND its
      // planHash matches the current content. This happens after a reinstall
      // or directory copy where the cache file was lost but the plan hasn't
      // actually changed. Only recover if the hashes match — a hash mismatch
      // means the content genuinely changed and needs a fresh Wrangler parse.
      console.log('[RevisionQueue] Cache file missing — recovering parsed data from state file (hash match).');
      parsed = savedState.parsed;
      // Re-create the cache file for next time
      await this.writeCache(bookSlug, { contentHash, parsed, cachedAt: new Date().toISOString() });
    } else {
      if (cache) {
        console.log(
          `[RevisionQueue] Cache hash mismatch — cached: ${cache.contentHash}, computed: ${contentHash}. Content changed, re-parsing with Wrangler.`,
        );
      } else {
        console.log('[RevisionQueue] No valid cache or matching state file found. Parsing with Wrangler.');
      }

      const wranglerSettings = await this.settings.load();
      const wranglerThinkingBudget = wranglerSettings.enableThinking ? 4000 : undefined;
      // Use the user's configured model — never hardcode a model the account may not have access to.
      // The original intent was to use Sonnet for cost efficiency, but a hardcoded model
      // fails when the account doesn't have access to it (e.g. model_not_found from the CLI).
      const wranglerModel = wranglerSettings.model;
      const wranglerSystemPrompt = await this.agents.loadRaw('WRANGLER-PARSE.md');

      const promptSize = (revisionPromptsContent?.length ?? 0);
      const taskSize = (projectTasksContent?.length ?? 0);
      const totalChars = promptSize + taskSize;
      this.emit({
        type: 'plan:loading-step',
        step: `Sending ${Math.round(totalChars / 1000)}k chars to Wrangler (${wranglerModel})…`,
      });

      this.emit({
        type: 'session:streamEvent',
        sessionId: '__plan-load__',
        event: { type: 'callStart', agentName: 'Wrangler' as AgentName, model: wranglerModel, bookSlug },
      });
      this.emit({
        type: 'session:streamEvent',
        sessionId: '__plan-load__',
        event: { type: 'status', message: `Parsing revision plan (${Math.round(totalChars / 1000)}k chars)…` },
      });

      const userMessage = `## revision-prompts.md\n\n${revisionPromptsContent ?? '(File does not exist)'}\n\n## project-tasks.md\n\n${projectTasksContent ?? '(File does not exist)'}`;
      const baseMaxTurns = 15;

      // ── Retry loop: same pattern as MultiCallOrchestrator ──
      // The most common failure modes are: CLI timeout, partial/malformed JSON
      // response, or the model exhausting its turn limit. On retry, bump
      // maxTurns to give the model more room to complete its response.
      let lastError: Error | null = null;

      for (let attempt = 0; attempt <= MULTI_CALL_MAX_RETRIES; attempt++) {
        const isRetry = attempt > 0;
        const extraTurns = attempt * MULTI_CALL_RETRY_EXTRA_TURNS;
        const effectiveMaxTurns = baseMaxTurns + extraTurns;

        if (isRetry) {
          console.log(
            `[RevisionQueue] Retrying Wrangler parse (attempt ${attempt + 1}/${MULTI_CALL_MAX_RETRIES + 1}, ` +
            `maxTurns: ${effectiveMaxTurns})`,
          );
          this.emit({
            type: 'plan:loading-step',
            step: `↻ Retrying Wrangler parse (attempt ${attempt + 1}/${MULTI_CALL_MAX_RETRIES + 1}, ` +
              `maxTurns bumped to ${effectiveMaxTurns})…`,
          });
          this.emit({
            type: 'session:streamEvent',
            sessionId: '__plan-load__',
            event: {
              type: 'status',
              message: `Retrying Wrangler parse (attempt ${attempt + 1}/${MULTI_CALL_MAX_RETRIES + 1})…`,
            },
          });
        }

        let rawResponse = '';
        let cliError = '';

        try {
          await this.providers.sendMessage({
            model: wranglerModel,
            systemPrompt: wranglerSystemPrompt,
            messages: [{ role: 'user' as const, content: userMessage }],
            maxTokens: 16384,
            thinkingBudget: wranglerThinkingBudget,
            maxTurns: effectiveMaxTurns,
            // Pass bookSlug so the CLI spawns in the book directory (a valid,
            // accessible working directory that lives under --add-dir).
            bookSlug,
            onEvent: (event) => {
              // Forward ALL stream events to the activity viewer so users can
              // see thinking, tool use, and progress while the Wrangler works
              this.emit({ type: 'session:streamEvent', sessionId: '__plan-load__', event });

              if (event.type === 'textDelta') {
                rawResponse += event.text;
              } else if (event.type === 'error') {
                cliError = event.message;
              }
            },
          });

          // Check for CLI-level errors (provider emitted error via callback)
          if (cliError) {
            throw new Error(`Wrangler CLI error: ${cliError}`);
          }

          if (!rawResponse.trim()) {
            throw new Error('Wrangler returned an empty response');
          }

          // The real 'done' event is already forwarded by the onEvent handler above,
          // so no synthetic done emission is needed here.

          this.emit({ type: 'plan:loading-step', step: 'Parsing Wrangler response…' });

          const jsonStart = rawResponse.indexOf('{');
          const jsonEnd = rawResponse.lastIndexOf('}');
          if (jsonStart === -1 || jsonEnd === -1) {
            throw new Error('No JSON object found in response');
          }
          parsed = JSON.parse(rawResponse.slice(jsonStart, jsonEnd + 1));

          // Validate: don't cache garbage — the Wrangler must produce at least one session
          if (!parsed.sessions?.length) {
            throw new Error(
              `Wrangler returned 0 sessions. This likely means the revision-prompts.md format was not recognized. ` +
              `Response keys: ${Object.keys(parsed).join(', ')}`,
            );
          }

          // Success — break out of the retry loop
          lastError = null;
          break;
        } catch (err) {
          lastError = err instanceof Error ? err : new Error(String(err));
          // When the CLI exits non-zero, the promise rejects before rawResponse
          // is inspected. If the CLI produced any text (e.g. a model_not_found
          // error message), append it to the error for better diagnostics.
          const rawSnippet = rawResponse.trim().slice(0, 400);
          if (rawSnippet && !lastError.message.includes(rawSnippet.slice(0, 40))) {
            lastError = new Error(`${lastError.message}\n\nWrangler output: ${rawSnippet}`);
          }
          console.error(
            `[RevisionQueue] Wrangler parse failed (attempt ${attempt + 1}/${MULTI_CALL_MAX_RETRIES + 1}):`,
            lastError.message,
          );

          if (attempt < MULTI_CALL_MAX_RETRIES) {
            this.emit({
              type: 'session:streamEvent',
              sessionId: '__plan-load__',
              event: {
                type: 'status',
                message: `Wrangler parse failed: ${lastError.message}. ` +
                  `Retrying (${MULTI_CALL_MAX_RETRIES - attempt} attempt(s) remaining)…`,
              },
            });
          }
        }
      }

      if (lastError) {
        throw new Error(
          `Wrangler parse failed after ${MULTI_CALL_MAX_RETRIES + 1} attempts: ${lastError.message}`,
        );
      }

      // Safety: parsed is guaranteed to be set here (lastError is null only
      // when the try block succeeded and assigned parsed before breaking).
      // The non-null assertion satisfies TypeScript's definite assignment check.
      parsed = parsed!;

      // Write cache for next time
      await this.writeCache(bookSlug, {
        contentHash,
        parsed,
        cachedAt: new Date().toISOString(),
      });
    }

    // 4. Store parsed in memory so writeState can always embed it
    this.parsedByBook.set(bookSlug, parsed);

    // 5. Build plan from parsed data
    this.emit({
      type: 'plan:loading-step',
      step: `Building ${parsed.sessions.length} sessions (${parsed.totalTasks} tasks)…`,
    });

    const completedSet = new Set(parsed.completedTaskNumbers);

    const sessions: RevisionSession[] = parsed.sessions.map((s) => ({
      id: nanoid(),
      index: s.index,
      title: s.title,
      chapters: s.chapters,
      taskNumbers: s.taskNumbers,
      model: s.model,
      prompt: s.prompt,
      notes: s.notes,
      status: s.taskNumbers.length > 0 && s.taskNumbers.every((n) => completedSet.has(n))
        ? 'approved' as RevisionSessionStatus
        : 'pending' as RevisionSessionStatus,
      conversationId: null,
      response: '',
    }));

    // 5. Merge saved session state (only if the plan content hasn't changed).
    //    A hash mismatch means the plan content genuinely changed (e.g., cycle
    //    transition, manual edits) and old statuses are meaningless. The hash
    //    normalization in computeHash() strips checkbox state and whitespace,
    //    so the only remaining hash changes represent genuine content differences.
    if (savedState?.sessions && savedState.planHash === contentHash) {
      this.emit({ type: 'plan:loading-step', step: 'Restoring session progress…' });
      for (const session of sessions) {
        const saved = savedState.sessions[session.index];
        if (saved) {
          // Terminal statuses restore as-is. 'running' and 'awaiting-approval' are tied to a
          // CLI process and a gate that died with the app. With a conversation on record they
          // come back as 'interrupted' so the author can resume; without one they stay pending.
          if (saved.status === 'approved' || saved.status === 'rejected' || saved.status === 'skipped') {
            session.status = saved.status;
          } else if (
            (saved.status === 'running' || saved.status === 'awaiting-approval' || saved.status === 'interrupted') &&
            saved.conversationId
          ) {
            session.status = 'interrupted';
          }
          if (saved.conversationId) {
            session.conversationId = saved.conversationId;
          }
        }
      }
    } else if (savedState?.sessions) {
      console.log(
        `[RevisionQueue] Skipping state merge: plan hash mismatch ` +
        `(state: ${savedState.planHash}, current: ${contentHash}). ` +
        `This is expected after a cycle transition or content change.`,
      );
    }

    const reconciledCompleted = new Set(parsed.completedTaskNumbers);
    for (const session of sessions) {
      if (session.status === 'approved') {
        for (const tn of session.taskNumbers) {
          reconciledCompleted.add(tn);
        }
      }
    }

    const plan: RevisionPlan = {
      id: nanoid(),
      bookSlug,
      sessions,
      totalTasks: parsed.totalTasks,
      completedTaskNumbers: [...reconciledCompleted],
      phases: parsed.phases,
      mode: savedState?.mode ?? 'manual',
      createdAt: new Date().toISOString(),
      verificationConversationId: null,
    };

    this.plans.set(plan.id, plan);
    this.plansByBook.set(bookSlug, plan.id);
    this.hashByBook.set(bookSlug, contentHash);
    return plan;
  }

  async clearCache(bookSlug: string): Promise<void> {
    // Delete both the plan cache AND the session state file to force a
    // completely fresh Wrangler parse on next load. The state file contains
    // an embedded copy of the parsed data, so leaving it would let loadPlan
    // recover the old (stale) sessions even after the cache is gone.
    for (const path of [CACHE_PATH, STATE_PATH]) {
      try {
        await this.fs.deleteFile(bookSlug, path);
      } catch {
        // File may not exist — that's fine
      }
    }
    this.emit({ type: 'plan:loading-step', step: 'Cache cleared' });
    // Clear in-memory caches
    const planId = this.plansByBook.get(bookSlug);
    if (planId) {
      this.plans.delete(planId);
      this.plansByBook.delete(bookSlug);
    }
    this.hashByBook.delete(bookSlug);
    this.parsedByBook.delete(bookSlug);
    this.cycleByBook.delete(bookSlug);
    this.planRunByBook.delete(bookSlug);
  }

  // ── Session execution ────────────────────────────────────────────

  async runSession(planId: string, sessionId: string): Promise<void> {
    const plan = this.plans.get(planId);
    if (!plan) throw new Error('Plan not found');

    const session = plan.sessions.find((s) => s.id === sessionId);
    if (!session) throw new Error('Session not found');

    if (session.status !== 'pending' && session.status !== 'rejected') {
      throw new Error('Session is not runnable.');
    }

    session.status = 'running';

    const conversation = this.db.createConversation({
      id: nanoid(),
      bookSlug: plan.bookSlug,
      agentName: 'Verity' as AgentName,
      pipelinePhase: null,
      purpose: 'pipeline',
      title: session.title,
    });

    session.conversationId = conversation.id;

    // Emit running status AFTER conversation creation so the frontend gets the conversationId
    this.emit({ type: 'session:status', sessionId: session.id, status: 'running', conversationId: conversation.id });
    await this.persistState(plan);

    this.db.saveMessage({
      conversationId: conversation.id,
      role: 'user',
      content: session.prompt,
      thinking: '',
    });

    await this.startRun(plan, session);
  }

  /**
   * Continue a session that was running or waiting on the author when the app closed.
   * Reuses the saved conversation; nothing is created and the prompt is not sent again.
   *
   * - Last message from the author: Verity never answered, so call her again.
   * - Last message from Verity: replay the stop that message makes. A completion marker
   *   approves the session; anything else reopens the gate for the author.
   */
  async resumeSession(planId: string, sessionId: string): Promise<void> {
    const plan = this.plans.get(planId);
    if (!plan) throw new Error('Plan not found');

    const session = plan.sessions.find((s) => s.id === sessionId);
    if (!session) throw new Error('Session not found');

    if (session.status !== 'interrupted' || !session.conversationId) {
      throw new Error('Session is not resumable.');
    }

    const messages = this.db.getMessages(session.conversationId);
    const last = messages[messages.length - 1];
    if (!last) {
      // Nothing was saved, so there is nothing to resume. Start clean.
      session.status = 'pending';
      session.conversationId = null;
      this.emit({ type: 'session:status', sessionId: session.id, status: 'pending' });
      await this.persistState(plan);
      return this.runSession(planId, sessionId);
    }

    session.status = 'running';
    this.emit({ type: 'session:status', sessionId: session.id, status: 'running', conversationId: session.conversationId });
    await this.persistState(plan);

    await this.startRun(plan, session, last.role === 'assistant' ? last.content : undefined);
  }

  /** Build Verity's context from the session's conversation and run the loop. */
  private async startRun(plan: RevisionPlan, session: RevisionSession, replayedReply?: string): Promise<void> {
    // Snapshot the manuscript before the first session changes it (#87).
    await this.snapshotBeforeRewrite(plan.bookSlug);

    const verity = await this.agents.load('Verity' as AgentName);
    const appSettings = await this.settings.load();

    // Honor Forge's opus/sonnet tier when the user is on the Claude CLI and the
    // tier is available as a CLI alias. Aliases are always recognized by the
    // CLI, so this no longer risks the silent exit-code-1 that dated IDs caused.
    // Any other provider (or a Claude list without the alias) falls back to the
    // user's configured model.
    const model = resolveSessionModel(session.model, appSettings);

    const manifest = await this.fs.getProjectManifest(plan.bookSlug);
    const messages = this.db.getMessages(session.conversationId!);

    // Author-edits section: revision sessions always run Verity
    let authorEditsSection: string | undefined;
    try {
      authorEditsSection = (await this.version.buildAuthorEditsSection(plan.bookSlug)) ?? undefined;
    } catch (err) {
      console.error('[author-edits] section build failed:', err);
    }

    const contextBuilder = new ContextBuilder();
    const assembled = contextBuilder.build({
      agentName: 'Verity' as AgentName,
      agentSystemPrompt: verity.systemPrompt,
      manifest,
      messages,
      authorEditsSection,
    });
    const systemPrompt = `${assembled.systemPrompt}\n\n---\n\n${REVISION_QUEUE_PROTOCOL}`;

    this.autoReplyCounts.delete(session.id);
    await this.runConversationLoop(session, plan, systemPrompt, model, appSettings, verity, replayedReply);
  }

  private async snapshotBeforeRewrite(bookSlug: string): Promise<void> {
    if (!this.runLog || !this.drafts) return;
    try {
      const run = queuePlanRun(await this.runLog.load(bookSlug));
      if (run) await this.drafts.ensureDraftForRewriteFrom(bookSlug, run.id);
    } catch (err) {
      console.warn('[RevisionQueueService] Could not snapshot the manuscript:', err);
    }
  }

  private async runConversationLoop(
    session: RevisionSession,
    plan: RevisionPlan,
    systemPrompt: string,
    model: string,
    settings: AppSettings,
    verity: Agent,
    replayedReply?: string,
  ): Promise<void> {
    const messages = this.db.getMessages(session.conversationId!);
    const conversationMessages = messages.map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));

    let responseBuffer = replayedReply ?? '';
    let thinkingBuffer = '';
    let toolReport: RunToolReport = EMPTY_TOOL_REPORT;

    // A replayed reply is Verity's saved last message: skip the call and go straight to the gate.
    if (replayedReply === undefined) {
      this.emit({
        type: 'session:streamEvent',
        sessionId: session.id,
        event: { type: 'callStart', agentName: 'Verity' as AgentName, model, bookSlug: plan.bookSlug },
        conversationId: session.conversationId ?? undefined,
      });

      try {
        await this.providers.sendMessage({
          model,
          systemPrompt,
          messages: conversationMessages,
          maxTokens: settings.maxTokens,
          thinkingBudget: settings.enableThinking
            ? (settings.overrideThinkingBudget ? settings.thinkingBudget : verity.thinkingBudget)
            : undefined,
          maxTurns: AGENT_REGISTRY.Verity.maxTurns,
          bookSlug: plan.bookSlug,
          onEvent: (event: StreamEvent) => {
            this.emit({ type: 'session:streamEvent', sessionId: session.id, event, conversationId: session.conversationId ?? undefined });

            switch (event.type) {
              case 'toolUse':
                toolReport = addToolToReport(toolReport, event.tool);
                break;
              case 'textDelta':
                responseBuffer += event.text;
                session.response += event.text;
                this.emit({ type: 'session:chunk', sessionId: session.id, text: event.text });
                break;
              case 'thinkingDelta':
                thinkingBuffer += event.text;
                this.emit({ type: 'session:thinking', sessionId: session.id, text: event.text });
                break;
              case 'done':
                this.db.saveMessage({
                  conversationId: session.conversationId!,
                  role: 'assistant',
                  content: responseBuffer,
                  thinking: thinkingBuffer,
                  ...(hasToolReport(toolReport) ? { toolReport } : {}),
                });
                break;
              case 'error':
                this.emit({ type: 'error', sessionId: session.id, message: event.message });
                break;
            }
          },
        });
      } catch (err) {
        session.status = 'rejected';
        this.emit({ type: 'session:status', sessionId: session.id, status: 'rejected' });
        this.emit({ type: 'error', sessionId: session.id, message: err instanceof Error ? err.message : String(err) });
        await this.persistState(plan);
        return;
      }
    }

    // Complete only on Verity's explicit marker. Anything else is a gate.
    if (isSessionComplete(responseBuffer)) {
      this.autoApproveSessionIds.delete(session.id);
      this.autoReplyCounts.delete(session.id);
      await this.approveSession(plan.id, session.id);
      return;
    }

    const gate = classifyGate(responseBuffer);
    const continueLoop = () => this.runConversationLoop(session, plan, systemPrompt, model, settings, verity);

    // Quick replies answer only yes/no stops, never a choice, and only up to the cap.
    const autoReplies = this.autoReplyCounts.get(session.id) ?? 0;
    if (gate.kind === 'confirm' && autoReplies < MAX_AUTO_GATE_REPLIES) {
      if (plan.mode === 'auto-approve' || this.autoApproveSessionIds.has(session.id)) {
        this.autoReplyCounts.set(session.id, autoReplies + 1);
        await this.sendFollowUp(session, APPROVE_REPLY);
        return continueLoop();
      }
      if (plan.mode === 'auto-skip') {
        this.autoReplyCounts.set(session.id, autoReplies + 1);
        await this.sendFollowUp(session, 'Skip this task and move to the next one without waiting for approval.');
        return continueLoop();
      }
    }

    session.status = 'awaiting-approval';
    this.emit({ type: 'session:status', sessionId: session.id, status: 'awaiting-approval' });
    await this.persistState(plan);
    this.emit({ type: 'session:gate', sessionId: session.id, gateText: gate.gateText, gateKind: gate.kind });

    this.gateKinds.set(session.id, gate.kind);
    const decision = await this.waitForDecision(session.id);
    this.gateKinds.delete(session.id);

    // The author answered; the auto-reply budget starts over.
    this.autoReplyCounts.delete(session.id);

    const resume = async (message: string): Promise<void> => {
      session.status = 'running';
      this.emit({ type: 'session:status', sessionId: session.id, status: 'running' });
      await this.sendFollowUp(session, message);
      return continueLoop();
    };

    switch (decision.action) {
      case 'approve':
        return resume(APPROVE_REPLY);

      case 'approve-all':
        // The queue answers this session's later yes/no stops itself; choices still pause.
        this.autoApproveSessionIds.add(session.id);
        return resume(APPROVE_REPLY);

      case 'reply':
        return resume(decision.message?.trim() || 'Please redo this task.');

      case 'skip':
        return resume('Skip this task — do not revise it. Move to the next task in the list.');

      case 'complete':
        this.autoApproveSessionIds.delete(session.id);
        await this.approveSession(plan.id, session.id);
        return;

      case 'retry':
        this.autoApproveSessionIds.delete(session.id);
        session.status = 'rejected';
        session.response = '';
        session.conversationId = null;
        this.emit({ type: 'session:status', sessionId: session.id, status: 'rejected' });
        await this.persistState(plan);
        return;
    }
  }

  private async sendFollowUp(
    session: RevisionSession,
    message: string,
  ): Promise<void> {
    this.db.saveMessage({
      conversationId: session.conversationId!,
      role: 'user',
      content: message,
      thinking: '',
    });
  }

  private waitForDecision(sessionId: string): Promise<{ action: ApprovalAction; message?: string }> {
    return new Promise((resolve) => {
      this.gateResolvers.set(sessionId, resolve);
    });
  }

  respondToGate(planId: string, sessionId: string, action: ApprovalAction, message?: string): void {
    // Backstop to the UI: a quick approval can't answer a choice. The gate stays open.
    if ((action === 'approve' || action === 'approve-all') && this.gateKinds.get(sessionId) === 'choice') {
      console.warn(`[revision-queue] Ignored '${action}' on a choice gate for session ${sessionId}`);
      return;
    }
    const resolver = this.gateResolvers.get(sessionId);
    if (resolver) {
      resolver({ action, message });
      this.gateResolvers.delete(sessionId);
    }
  }

  async runAll(planId: string, selectedSessionIds?: string[]): Promise<void> {
    const plan = this.plans.get(planId);
    if (!plan) throw new Error('Plan not found');

    // Prevent concurrent runAll calls on the same plan
    if (this.runningPlans.has(planId)) {
      throw new Error('This revision queue is already running. Wait for it to finish or pause it first.');
    }

    this.runningPlans.add(planId);
    this.pausedPlans.delete(planId);

    try {
      let pendingSessions = plan.sessions
        .filter((s) => s.status === 'pending')
        .sort((a, b) => a.index - b.index);

      // In selective mode, only run sessions the user selected
      if (selectedSessionIds && selectedSessionIds.length > 0) {
        const selectedSet = new Set(selectedSessionIds);
        pendingSessions = pendingSessions.filter((s) => selectedSet.has(s.id));
      }

      for (const session of pendingSessions) {
        if (this.pausedPlans.has(planId)) {
          this.emit({ type: 'queue:done', planId });
          return;
        }
        await this.runSession(planId, session.id);
      }

      this.emit({ type: 'queue:done', planId });
    } finally {
      this.runningPlans.delete(planId);
    }
  }

  async approveSession(planId: string, sessionId: string): Promise<void> {
    const plan = this.plans.get(planId);
    if (!plan) throw new Error('Plan not found');

    const session = plan.sessions.find((s) => s.id === sessionId);
    if (!session) throw new Error('Session not found');

    session.status = 'approved';
    this.emit({ type: 'session:status', sessionId, status: 'approved' });

    // Update project-tasks.md checkboxes
    try {
      let taskContent = await this.fs.readFile(plan.bookSlug, 'source/project-tasks.md');

      for (const taskNum of session.taskNumbers) {
        const pattern = `- [ ] **${taskNum}.`;
        const replacement = `- [x] **${taskNum}.`;
        taskContent = taskContent.replace(pattern, replacement);
      }

      await this.fs.writeFile(plan.bookSlug, 'source/project-tasks.md', taskContent);

      // Keep cache hash in sync so the next loadPlan uses the cache
      await this.refreshCacheHash(plan.bookSlug);
    } catch (err) {
      // project-tasks.md update is best-effort — don't fail the approval
      console.error('Failed to update project-tasks.md:', err);
    }

    // Update plan state
    plan.completedTaskNumbers = [
      ...plan.completedTaskNumbers,
      ...session.taskNumbers.filter((n) => !plan.completedTaskNumbers.includes(n)),
    ];

    // Update phase counts (per-phase calculation)
    for (const phase of plan.phases) {
      if (phase.taskNumbers) {
        phase.completedCount = phase.taskNumbers.filter(
          tn => plan.completedTaskNumbers.includes(tn)
        ).length;
      }
    }

    this.emit({
      type: 'session:done',
      sessionId,
      taskNumbers: session.taskNumbers,
    });

    this.emit({
      type: 'plan:progress',
      planId: plan.id,
      completedTasks: plan.completedTaskNumbers.length,
      totalTasks: plan.totalTasks,
    });

    // Persist session state to disk
    await this.persistState(plan);
  }

  async rejectSession(planId: string, sessionId: string): Promise<void> {
    const plan = this.plans.get(planId);
    if (!plan) throw new Error('Plan not found');

    const session = plan.sessions.find((s) => s.id === sessionId);
    if (!session) throw new Error('Session not found');

    session.status = 'rejected';
    session.response = '';
    session.conversationId = null;
    this.emit({ type: 'session:status', sessionId, status: 'rejected' });

    await this.persistState(plan);
  }

  async skipSession(planId: string, sessionId: string): Promise<void> {
    const plan = this.plans.get(planId);
    if (!plan) throw new Error('Plan not found');

    const session = plan.sessions.find((s) => s.id === sessionId);
    if (!session) throw new Error('Session not found');

    session.status = 'skipped';
    this.emit({ type: 'session:status', sessionId, status: 'skipped' });

    await this.persistState(plan);
  }

  pause(planId: string): void {
    this.pausedPlans.add(planId);
  }

  setMode(planId: string, mode: QueueMode): void {
    const plan = this.plans.get(planId);
    if (plan) {
      plan.mode = mode;
      this.persistState(plan); // fire-and-forget
    }
  }

  getPlan(planId: string): RevisionPlan | null {
    return this.plans.get(planId) ?? null;
  }

  getQueueStatus(bookSlug: string): QueueStatus {
    const planId = this.plansByBook.get(bookSlug) ?? null;
    if (!planId) return { planId: null, isRunning: false, activeSessionId: null };

    const plan = this.plans.get(planId);
    const isRunning = this.runningPlans.has(planId);
    const activeSessionId = plan?.sessions.find(s => s.status === 'running')?.id ?? null;

    return { planId, isRunning, activeSessionId };
  }

  async startVerification(planId: string): Promise<string> {
    const plan = this.plans.get(planId);
    if (!plan) throw new Error('Plan not found');

    if (plan.verificationConversationId) {
      return plan.verificationConversationId;
    }

    const conversation = this.db.createConversation({
      id: nanoid(),
      bookSlug: plan.bookSlug,
      agentName: 'Verity' as AgentName,
      pipelinePhase: null,
      purpose: 'pipeline',
      title: 'Revision Verification',
    });

    plan.verificationConversationId = conversation.id;

    this.db.saveMessage({
      conversationId: conversation.id,
      role: 'user',
      content: 'All revision sessions are complete. Please review the project tasks and the manuscript, then give me a final check-in on how things look.',
      thinking: '',
    });

    return conversation.id;
  }

  // ── State persistence ────────────────────────────────────────────

  /** Persist current session statuses to disk so they survive restarts. */
  private async persistState(plan: RevisionPlan): Promise<void> {
    const contentHash = this.hashByBook.get(plan.bookSlug);
    if (!contentHash) return; // No hash means plan was never loaded — nothing to persist
    await this.writeState(plan.bookSlug, plan, contentHash);
  }
}

/**
 * Pick the model for a revision session.
 *
 * Returns Forge's tier (`'opus'` / `'sonnet'`) when the user's configured model
 * belongs to the Claude CLI provider and that provider lists the tier as a
 * model (the CLI aliases). Otherwise returns `settings.model` unchanged.
 */
export function resolveSessionModel(tier: RevisionSession['model'], settings: AppSettings): string {
  const claude = settings.providers?.find((p) => p.id === CLAUDE_CLI_PROVIDER_ID);
  if (!claude) return settings.model;
  const modelIds = new Set(claude.models.map((m) => m.id));
  if (!modelIds.has(settings.model)) return settings.model;
  return modelIds.has(tier) ? tier : settings.model;
}
