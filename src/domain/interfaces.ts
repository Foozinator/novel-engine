import type {
  ActiveStreamInfo,
  ClaudeCliUpdateReminder,
  ClaudeCliUpdateResult,
  Agent,
  AgentName,
  AppSettings,
  ApprovalAction,
  AuditResult,
  BookDashboardData,
  ChapterJobStatus,
  SendMessageParams,
  BookHistoryCounts,
  BookHistoryImportReceipt,
  BookMeta,
  BookStatistics,
  BookSummary,
  BookTitleConflict,
  BuildResult,
  ChapterEditStatus,
  ContextDiagnostics,
  Conversation,
  DataFolderImportConfig,
  DataFolderImportResult,
  DataFolderPreview,
  ConversationPurpose,
  FileDiff,
  FileEntry,
  FileTouchMap,
  FileVersion,
  FileVersionSource,
  FileVersionSummary,
  FindReplaceApplyResult,
  FindReplaceOptions,
  FindReplacePreviewResult,
  ImportCommitConfig,
  ImportPreview,
  ImportResult,
  ManuscriptAssembly,
  Message,
  MessageRole,
  ModelInfo,
  MotifLedger,
  PersistedStreamEvent,
  PhaseStatus,
  PipelinePhase,
  PipelinePhaseId,
  PassKind,
  PlanRun,
  Run,
  RunEventBody,
  RunLog,
  RunLogMigration,
  RunSummary,
  PitchDraft,
  ProgressStage,
  ProjectManifest,
  ProviderCapability,
  ProviderConfig,
  ProviderId,
  ProviderStatus,
  QueryFieldFillResult,
  QueryFillableField,
  QueryLetter,
  QueryResearchResult,
  QueryStatus,
  QueryTarget,
  QueryTracker,
  QueueMode,
  QueueStatus,
  RecentFile,
  ResolvedModelSelection,
  RevisionPlan,
  RevisionQueueEvent,
  SeriesImportCommitConfig,
  SeriesImportPreview,
  SeriesImportResult,
  SeriesImportTitleProblem,
  SeriesMeta,
  SeriesSummary,
  ShelvedPitch,
  ShelvedPitchMeta,
  SourceGenerationEvent,
  StreamEvent,
  StreamSessionRecord,
  UsageRecord,
  NewUsageRecord,
  UsageTimePoint,
  UsageCostBasisRow,
  UsageSummary,
  WordCountSnapshot,
  FableProbeStatus,
  FableProbeResult,
  QuotaSnapshot,
  DraftChapterChange,
  DraftChapterDiff,
  DraftRef,
  DraftRestoreResult,
  DraftSummary,
} from './types';

/** Reads the installed Claude CLI version and runs `claude update`. */
export interface IClaudeCliUpdater {
  getVersion(): Promise<string | null>;
  /** Runs `claude update` unless a Claude CLI process is active (→ `busy`). */
  update(): Promise<ClaudeCliUpdateResult>;
}

export interface IClaudeCliUpdateService {
  /**
   * Whether to offer a CLI update check now: the reminder is on, the CLI is
   * installed, and the last offer was at least a week ago. Records the offer
   * time when due, so dismissing it still waits a week.
   */
  checkReminder(): Promise<ClaudeCliUpdateReminder>;
  /** Runs the update and records the check time. */
  runUpdate(): Promise<ClaudeCliUpdateResult>;
}

/** Sends one minimal request to the `fable` alias to see if this account can use it. Billed when it succeeds. */
export interface IFableProbe {
  probe(): Promise<{ status: FableProbeStatus; detail?: string }>;
}

/** Reads quota without a model call (the CLI's `/usage` command). Returns null when the account has no quota or the output isn't recognised. */
export interface IQuotaProbe {
  probe(): Promise<QuotaSnapshot | null>;
}

export interface IQuotaService {
  /** Latest snapshot per provider. Empty until a call has run or a refresh has succeeded. */
  getSnapshots(): QuotaSnapshot[];
  /** Records a snapshot from a provider's call and notifies listeners. */
  record(snapshot: QuotaSnapshot): void;
  /** Runs the idle probe. No tokens are spent. Returns the snapshots afterwards. */
  refresh(): Promise<QuotaSnapshot[]>;
}

export interface IFableAccessService {
  /**
   * Runs the Fable probe (on demand only), records the result in settings, and
   * adds Fable to the Claude CLI model list when available. Never removes it.
   */
  check(): Promise<FableProbeResult>;
}

export interface ISettingsService {
  load(): Promise<AppSettings>;
  detectClaudeCli(): Promise<boolean>;
  detectCodexCli(): Promise<boolean>;
  detectOllamaCli(): Promise<boolean>;
  update(partial: Partial<AppSettings>): Promise<void>;
}

export interface IAgentService {
  loadAll(): Promise<Agent[]>;
  load(name: AgentName): Promise<Agent>;

  /**
   * Load a composite agent prompt by concatenating a base file with one or
   * more supplement files. Used for Verity's phase-aware prompt assembly.
   *
   * @param baseFilename  The core prompt file (e.g., 'VERITY-CORE.md')
   * @param supplements   Additional filenames to append (e.g., ['VERITY-DRAFT.md'])
   * @returns The concatenated prompt string
   */
  loadComposite(baseFilename: string, supplements: string[]): Promise<string>;

  /**
   * Load a raw agent file by filename (not by agent name). Returns the file
   * contents as a string. Used for loading non-registry agent files like
   * the audit agent prompt.
   */
  loadRaw(filename: string): Promise<string>;
}

export interface IDatabaseService {
  // Conversations
  createConversation(conv: Omit<Conversation, 'createdAt' | 'updatedAt'>): Conversation;
  getConversation(id: string): Conversation | null;
  listConversations(bookSlug: string): Conversation[];
  deleteConversation(id: string): void;

  // Messages
  saveMessage(msg: Omit<Message, 'id' | 'timestamp'>): Message;
  getMessages(conversationId: string): Message[];

  // Usage
  recordUsage(record: NewUsageRecord): void;
  getUsageSummary(bookSlug?: string): UsageSummary;
  getUsageByConversation(conversationId: string): UsageRecord[];

  // Books table (#148)
  /**
   * Rebuilds the `books` table from `books` (live and archived) and backfills
   * `book_id` on conversations, file_versions, word_count_snapshots and
   * stream_sessions rows whose folder matches. Idempotent. Returns the folders
   * that history rows point at but no book has (reported, never deleted).
   */
  syncBooks(books: Array<{ id: string; folder: string; title: string }>): string[];
  /** Whether any history row (conversation, version, snapshot) exists for the folder. */
  hasBookHistory(bookSlug: string): boolean;

  // Per-book history snapshots (#37; the seam #36 archive/backup builds on)
  /**
   * Write one book's conversations, messages, token usage, file versions and
   * word-count snapshots into a new SQLite file at `destFile`, plus the
   * schema_version rows. Stream tables are excluded. `destFile` must not exist.
   */
  exportBookHistory(bookSlug: string, destFile: string): BookHistoryCounts;
  /**
   * Merge a snapshot written by exportBookHistory into this DB under
   * `targetSlug`, in one transaction. Conversation and message ids are kept;
   * integer ids are reassigned. Throws if the snapshot's schema is newer
   * than this app's, or on any id clash (nothing is written in that case).
   */
  importBookHistory(srcFile: string, targetSlug: string): BookHistoryImportReceipt;
  /** Undo an importBookHistory merge. */
  revertBookHistoryImport(receipt: BookHistoryImportReceipt): void;
  /** Which of the given conversation ids already exist. */
  findExistingConversationIds(ids: string[]): string[];
  /** Conversation ids belonging to a book. */
  listConversationIds(bookSlug: string): string[];
  /** Size of a book's history: conversations, plus bytes of versions and message text. */
  getBookHistoryStats(bookSlug: string): { conversationCount: number; historyBytes: number };
  /** Highest applied migration version. */
  getSchemaVersion(): number;

  // Stream event persistence
  persistStreamEvent(event: Omit<PersistedStreamEvent, 'id'>): void;
  persistStreamEventBatch(events: Omit<PersistedStreamEvent, 'id'>[]): void;
  getStreamEvents(sessionId: string): PersistedStreamEvent[];
  deleteStreamEvents(sessionId: string): void;
  pruneStreamEvents(olderThanDays: number): void;

  // Session records
  createStreamSession(session: StreamSessionRecord): void;
  endStreamSession(sessionId: string, finalStage: ProgressStage, filesTouched: FileTouchMap): void;
  getActiveStreamSessions(): StreamSessionRecord[];
  markSessionInterrupted(sessionId: string, lastStage: ProgressStage): void;

  // File Versions
  insertFileVersion(params: {
    bookSlug: string;
    filePath: string;
    content: string;
    contentHash: string;
    byteSize: number;
    source: FileVersionSource;
  }): FileVersion;

  getFileVersion(id: number): FileVersion | null;

  getLatestFileVersion(bookSlug: string, filePath: string): FileVersionSummary | null;

  /** Latest snapshot of a file authored by the given source (full content), or null. */
  getLatestFileVersionBySource(bookSlug: string, filePath: string, source: FileVersionSource): FileVersion | null;

  listFileVersions(bookSlug: string, filePath: string, limit: number, offset: number): FileVersionSummary[];

  countFileVersions(bookSlug: string, filePath: string): number;

  deleteFileVersionsBeyondLimit(bookSlug: string, filePath: string, keepCount: number): number;

  /**
   * Get all distinct file paths that have version history for a book.
   * Used by the pruning job to iterate over all tracked files.
   */
  getVersionedFilePaths(bookSlug: string): string[];

  // Dashboard & Statistics queries
  getLastConversation(bookSlug: string): { agentName: string; title: string; updatedAt: string } | null;
  getUsageOverTime(bookSlug?: string): UsageTimePoint[];
  getUsageByAgent(bookSlug?: string): { agentName: string; inputTokens: number; outputTokens: number; thinkingTokens: number; conversationCount: number }[];
  getUsageByPhase(bookSlug?: string): { phase: string; inputTokens: number; outputTokens: number; thinkingTokens: number; conversationCount: number }[];
  /** Token totals grouped by agent, phase and model, so costs can be priced per model. */
  getUsageCostBasis(bookSlug?: string): UsageCostBasisRow[];
  recordWordCountSnapshot(bookSlug: string, wordCount: number, chapterCount: number): void;
  getWordCountHistory(bookSlug?: string, limit?: number): WordCountSnapshot[];

  // Lifecycle
  close(): void;
}

export interface IFileSystemService {
  // Paths
  getBooksPath(): string;

  // Books
  listBooks(): Promise<BookSummary[]>;
  getActiveBookSlug(): Promise<string>;
  setActiveBook(slug: string): Promise<void>;
  /**
   * Create a book folder for `title`. Throws without writing anything when
   * `findTitleConflict(title)` finds a live or archived book (#79).
   */
  createBook(title: string, author?: string): Promise<BookMeta>;
  /**
   * The live or archived book that `title` would collide with: same folder
   * (in any case) or a title that differs only in case or punctuation.
   * Null when the title is free or yields no folder name.
   */
  findTitleConflict(title: string): Promise<BookTitleConflict | null>;
  getBookMeta(slug: string): Promise<BookMeta>;
  updateBookMeta(slug: string, partial: Partial<BookMeta>): Promise<BookMeta>;

  // Project manifest (lightweight file listing with word counts)
  getProjectManifest(slug: string): Promise<ProjectManifest>;

  // File operations
  readFile(bookSlug: string, relativePath: string): Promise<string>;
  writeFile(bookSlug: string, relativePath: string, content: string): Promise<void>;
  /** Append to a text file, creating it and its folders when missing. Same path and binary checks as writeFile. */
  appendFile(bookSlug: string, relativePath: string, content: string): Promise<void>;
  deleteFile(bookSlug: string, relativePath: string): Promise<void>;
  deletePath(bookSlug: string, relativePath: string): Promise<void>;
  renameFile(bookSlug: string, oldPath: string, newPath: string): Promise<void>;
  fileExists(bookSlug: string, relativePath: string): Promise<boolean>;
  listDirectory(bookSlug: string, relativePath?: string): Promise<FileEntry[]>;

  // Word count
  countWords(bookSlug: string): Promise<number>;
  countWordsPerChapter(bookSlug: string): Promise<{ slug: string; wordCount: number }[]>;

  getRecentFiles(bookSlug: string, limit?: number): Promise<RecentFile[]>;

  /**
   * Assemble the full manuscript by reading all chapter draft.md files in order
   * and concatenating them with chapter headings.
   * Returns the combined markdown and metadata suitable for the reading mode view.
   */
  assembleManuscript(bookSlug: string): Promise<ManuscriptAssembly>;

  // Cover image
  saveCoverImage(bookSlug: string, sourcePath: string): Promise<string>;
  getCoverImageAbsolutePath(bookSlug: string): Promise<string | null>;
  /** Absolute path of a file inside a book. Throws on an invalid slug or a path outside the book. No I/O. */
  getAbsolutePath(bookSlug: string, relativePath: string): string;

  // Book archiving — moves books to/from _archived/ directory
  archiveBook(slug: string): Promise<void>;
  unarchiveBook(slug: string): Promise<BookMeta>;
  listArchivedBooks(): Promise<BookSummary[]>;

  // Book ids (#148) — see FileSystemService.ensureBookIds for the duplicate rule.
  ensureBookIds(hasHistory: (slug: string) => boolean): Promise<number>;
  /** The book's id; mints and saves one if about.json has none. */
  ensureBookId(slug: string): Promise<string>;

  // Author profile path — absolute path for the global author-profile.md
  getAuthorProfilePath(): string;

  // Shelved pitches
  listShelvedPitches(): Promise<ShelvedPitchMeta[]>;
  readShelvedPitch(slug: string): Promise<ShelvedPitch>;
  deleteShelvedPitch(slug: string): Promise<void>;
  shelvePitch(bookSlug: string, logline?: string): Promise<ShelvedPitchMeta>;
  /** Create a book from a shelved pitch; `title` overrides the pitch's own title. */
  restorePitch(pitchSlug: string, title?: string): Promise<BookMeta>;

  // Pitch Room drafts
  listPitchDrafts(): Promise<PitchDraft[]>;
  getPitchDraft(conversationId: string): Promise<PitchDraft | null>;
  readPitchDraftContent(conversationId: string): Promise<string>;
  deletePitchDraft(conversationId: string): Promise<void>;
  /** Create a book from a Pitch Room draft; `title` overrides the pitch's first heading. */
  promotePitchToBook(conversationId: string, title?: string): Promise<BookMeta>;
  shelvePitchDraft(conversationId: string, logline?: string): Promise<ShelvedPitchMeta>;

  /**
   * Returns the absolute path to the pitch room drafts directory for a given
   * conversation. Used by ChatService to set the working directory for Spark
   * when running in pitch-room mode. Creates the directory structure if needed.
   */
  getPitchDraftPath(conversationId: string): string;
}

/**
 * @deprecated Use `IModelProvider` for the provider interface or `IProviderRegistry`
 * for routed access to all providers. This interface is retained during the
 * multi-model migration. ClaudeCodeClient implements both IClaudeClient and
 * IModelProvider (they have the same method signatures). Will be removed
 * after all services migrate to IProviderRegistry.
 */
export interface IClaudeClient {
  sendMessage(params: {
    model: string;
    systemPrompt: string;
    messages: { role: MessageRole; content: string }[];
    maxTokens: number;
    thinkingBudget?: number;
    maxTurns?: number;           // CLI --max-turns (default 30)
    bookSlug?: string;
    workingDir?: string;
    sessionId?: string;          // caller-provided session ID for tracking
    conversationId?: string;     // needed for event persistence
    resumeCliSessionId?: string; // continue this CLI session (--resume); messages = only the new user turn
    onEvent: (event: StreamEvent) => void;
  }): Promise<void>;

  /**
   * Immediately kill the CLI child process for the given conversation.
   *
   * Sends SIGTERM first, then SIGKILL after a 2-second grace period if
   * the process hasn't exited. No-op if no process is active for the
   * given conversationId.
   */
  abortStream(conversationId: string): void;

  isAvailable(): Promise<boolean>;
  invalidateAvailabilityCache(): void;

  hasActiveProcesses(): boolean;
  hasActiveProcessesForBook(bookSlug: string): boolean;
}

/**
 * A model provider that can send messages and stream responses.
 *
 * This is the core abstraction for all AI backends. Claude CLI, OpenCode CLI,
 * and OpenAI-compatible API providers all implement this interface.
 *
 * Providers declare their capabilities (tool-use, thinking, streaming) so
 * services can adapt their behavior based on what the backend supports.
 */
export interface IModelProvider {
  /** Stable identifier matching the ProviderConfig.id this provider was created from. */
  readonly providerId: ProviderId;

  /** What this provider can do. Checked by services to gate features. */
  readonly capabilities: ProviderCapability[];
  /** True when its Read calls arrive as `toolUse` events. Unset: replies say reads aren't listed. */
  readonly reportsFileReads?: boolean;

  /**
   * Send a message and stream the response via onEvent callbacks.
   * The provider translates its native streaming format into StreamEvent.
   */
  sendMessage(params: {
    model: string;
    systemPrompt: string;
    messages: { role: MessageRole; content: string }[];
    maxTokens: number;
    thinkingBudget?: number;
    maxTurns?: number;
    bookSlug?: string;
    workingDir?: string;
    sessionId?: string;
    conversationId?: string;
    /** Continue this provider session instead of starting fresh. Only
     *  providers that emit `cliSession` honour it; others ignore it.
     *  When set, `messages` holds only the new user turn. */
    resumeCliSessionId?: string;
    onEvent: (event: StreamEvent) => void;
  }): Promise<void>;

  /** Kill an active stream for the given conversation. No-op if nothing is active. */
  abortStream(conversationId: string): void;

  /** Check if this provider's backend is reachable and authenticated. */
  isAvailable(): Promise<boolean>;

  /** Force re-check on next isAvailable() call. */
  invalidateAvailabilityCache(): void;

  /** Whether this provider has any active (in-flight) requests. */
  hasActiveProcesses(): boolean;

  /** Whether this provider has active requests for a specific book. */
  hasActiveProcessesForBook(bookSlug: string): boolean;
}

/**
 * Registry that manages all configured model providers.
 *
 * Acts as a router — services call it with a model ID, and it resolves
 * which provider handles that model. Also provides CRUD for provider configs.
 */
export interface IProviderRegistry {
  /** Register a provider instance. Called during app initialization. */
  registerProvider(provider: IModelProvider, config: ProviderConfig): void;

  /** Remove a provider. No-op for built-in providers. */
  removeProvider(providerId: ProviderId): void;

  /** Get a specific provider by ID. Returns null if not registered. */
  getProvider(providerId: ProviderId): IModelProvider | null;

  /** Get the provider designated as default (Claude CLI initially). */
  getDefaultProvider(): IModelProvider;

  /** Resolve which provider handles a given model ID. Returns null if no provider claims it. */
  getProviderForModel(modelId: string): IModelProvider | null;

  /** Resolve stale model/provider settings to an available model and provider. */
  resolveModelSelection(requestedModel: string, preferredProviderId?: ProviderId): ResolvedModelSelection;

  /** List all registered provider configs. */
  listProviders(): ProviderConfig[];

  /** List all models from all enabled providers. */
  listAllModels(): ModelInfo[];

  /** Check availability of a specific provider. */
  checkProviderStatus(providerId: ProviderId): Promise<ProviderStatus>;

  /** Get the current config for a provider. */
  getProviderConfig(providerId: ProviderId): ProviderConfig | null;

  /** Update a provider's config (e.g. API key, base URL, enabled state, model list). */
  updateProviderConfig(providerId: ProviderId, partial: Partial<ProviderConfig>): void;

  // === Convenience delegates (route to the appropriate provider) ===

  /** Send a message using whichever provider owns the specified model. */
  sendMessage(params: {
    model: string;
    systemPrompt: string;
    messages: { role: MessageRole; content: string }[];
    maxTokens: number;
    thinkingBudget?: number;
    maxTurns?: number;
    bookSlug?: string;
    workingDir?: string;
    sessionId?: string;
    conversationId?: string;
    /** See IModelProvider.sendMessage. */
    resumeCliSessionId?: string;
    onEvent: (event: StreamEvent) => void;
  }): Promise<void>;

  /** Abort a stream — checks all providers since the caller may not know which is active. */
  abortStream(conversationId: string): void;

  /** Whether any provider has active requests. */
  hasActiveProcesses(): boolean;

  /** Whether any provider has active requests for a specific book. */
  hasActiveProcessesForBook(bookSlug: string): boolean;
}

export interface IPipelineService {
  /**
   * `skipped`: phases the author skipped. They count as having their files, so
   * a book migrated again after an older build touched it keeps its place.
   */
  detectPhases(bookSlug: string, skipped?: PipelinePhaseId[]): Promise<PipelinePhase[]>;
  getActivePhase(bookSlug: string): Promise<PipelinePhase | null>;
  getAgentForPhase(phaseId: PipelinePhaseId): AgentName | null;

  /** The book's plan: every run of the current epoch in order. Empty for a book without a log. */
  getPlan(bookSlug: string): Promise<PlanRun[]>;
  /** Insert a pass before the current run (#87). */
  addPass(bookSlug: string, kind: PassKind): Promise<void>;
  /** The author accepts a run an agent proposed. */
  approveRun(bookSlug: string, runId: string): Promise<void>;
  /** The author declines a run an agent proposed. */
  declineRun(bookSlug: string, runId: string): Promise<void>;

  /**
   * Manually mark a pipeline phase as complete by advancing the book status.
   *
   * Some phases (like `first-draft` and `mechanical-fixes`) depend on the
   * book's status field in about.json, not just file existence. Since nothing
   * auto-advances the status, this method lets the user explicitly signal
   * that a phase is done. Also auto-confirms the phase (no separate
   * `confirmPhaseAdvancement` call needed).
   */
  markPhaseComplete(bookSlug: string, phaseId: PipelinePhaseId): Promise<void>;

  /**
   * Confirm that a phase's work is accepted and the pipeline should advance.
   *
   * When an agent writes a pipeline-gating file, the phase transitions to
   * 'pending-completion' rather than immediately advancing. The next phase
   * remains locked until the user calls this method, signalling they have
   * reviewed the output and are ready to proceed.
   *
   * Idempotent — calling it on an already-confirmed phase is a no-op.
   */
  confirmPhaseAdvancement(bookSlug: string, phaseId: PipelinePhaseId): Promise<void>;

  /**
   * Archive the revision's reports and plan and confirm the revision phase.
   *
   * Copies source/reader-report.md (required), source/dev-report.md (if it
   * exists) and the plan (project-tasks.md + revision-prompts.md) to their
   * next free version, e.g. reader-report-v2.md. A file whose newest archive
   * already holds the same content is not archived again; earlier archives
   * are never overwritten. The `revision` phase completes and `second-read`
   * unlocks.
   */
  completeRevision(bookSlug: string): Promise<void>;

  /**
   * Revert a pipeline phase, moving it back to an un-confirmed state.
   *
   * Removes the phase (and all subsequent phases) from the confirmed list
   * in `pipeline-state.json`. This makes the target phase the new "current"
   * phase — it will show as 'pending-completion' if its detection files
   * still exist, or 'active' if they don't.
   *
   * For phases that depend on book status, the revert also rolls it back:
   * - `first-draft`: reverts book status to 'first-draft'
   * - `mechanical-fixes`: reverts book status to 'copy-edit'
   *
   * Archived reports and plans are never deleted. `revision` is completed
   * only by Complete Revision, so it returns to 'active' even though its
   * archives remain.
   *
   * This is a non-destructive operation for file-existence phases — the
   * agent's output files remain on disk. The user can re-confirm them
   * with "Advance →" or delete them manually to redo the phase.
   */
  revertPhase(bookSlug: string, phaseId: PipelinePhaseId): Promise<void>;
}

/**
 * The per-book run log (`pipeline-log.jsonl`, #87). Reads validate every
 * event and drop the ones that don't fit; writes only ever append, one
 * book at a time.
 */
export interface IRunLogService {
  /** Fold the book's log into its current plan. A missing log is empty. */
  load(bookSlug: string): Promise<RunLog>;

  /**
   * Append events under the book's lock. `plan` sees the log as it is and
   * returns the events to add (none: nothing is written). Events that
   * would be dropped on read throw, and nothing is written.
   */
  update(bookSlug: string, plan: (log: RunLog) => Promise<RunEventBody[]>): Promise<RunLog>;

  /**
   * Build an epoch from the legacy pipeline: one planned run per legacy
   * phase, then the state each phase is in, with finished runs given the
   * content they produced. Runs when the log is missing or no longer
   * matches pipeline-state.json; otherwise 'up-to-date'. Writes the log
   * and nothing else.
   */
  migrate(
    bookSlug: string,
    legacy: PipelinePhase[],
    /** Legacy phases the author skipped in the earlier epoch, with the recorded reason. Complete in `legacy`; recorded as skipped. */
    skipped?: Partial<Record<PipelinePhaseId, string>>,
  ): Promise<RunLogMigration>;

  /** sha256 of pipeline-state.json, or null when it doesn't exist. */
  legacyStateHash(bookSlug: string): Promise<string | null>;

  /**
   * An active run is ready to confirm. Files gate: every output exists with
   * enough words and one differs from the hash recorded when the run
   * started. Action gate: only a migrated run that was already waiting.
   */
  isReady(bookSlug: string, run: Run): Promise<boolean>;

  /** The legacy view (status per legacy phase), recomputed from the log and the files. */
  projectLegacy(bookSlug: string, log: RunLog): Promise<Partial<Record<PipelinePhaseId, PhaseStatus>>>;

  /** Events that record `runId` as done with its outputs as they are now, then start the next run. */
  doneEvents(bookSlug: string, log: RunLog, runId: string): Promise<RunEventBody[]>;

  /**
   * The current epoch's runs that have output files, in plan order, with
   * where each recorded output lives now (the live file, an archive or nowhere).
   * An active run lists its live files. A book with no log returns [].
   */
  listRuns(bookSlug: string): Promise<RunSummary[]>;

  /** Events that record `runId` as skipped, then start the next run. No files are written. */
  skipEvents(bookSlug: string, log: RunLog, runId: string, reason: string): Promise<RunEventBody[]>;

  /**
   * The "This run" block for an agent's system prompt: which step of the plan
   * it is, and where its inputs are (e.g. every reader report since the last
   * assessment). Null when the book has no log or the run is unknown.
   */
  runContext(bookSlug: string, runId: string): Promise<string | null>;

  /**
   * Events that insert a pass of `kind` before the current run, in plan order,
   * with the current run's work kept (a started run goes back to planned).
   * The first inserted run starts when the run it displaces had started.
   */
  addPassEvents(bookSlug: string, log: RunLog, kind: PassKind): Promise<RunEventBody[]>;
}

export interface IBuildService {
  build(bookSlug: string, onProgress: (message: string) => void): Promise<BuildResult>;
  isPandocAvailable(): Promise<boolean>;
}

export interface IRevisionQueueService {
  // Parse Forge's output into a structured plan using Wrangler CLI
  loadPlan(bookSlug: string): Promise<RevisionPlan>;

  // Clear the on-disk parse cache for a book (forces re-parse on next loadPlan)
  clearCache(bookSlug: string): Promise<void>;

  // Execute a single session — sends prompt to Verity, streams response
  runSession(planId: string, sessionId: string): Promise<void>;

  // Continue an interrupted session in its saved conversation (no new conversation, prompt not resent)
  resumeSession(planId: string, sessionId: string): Promise<void>;

  // Run all remaining pending sessions sequentially (selective mode filters by selectedSessionIds)
  runAll(planId: string, selectedSessionIds?: string[]): Promise<void>;

  // Author decision on a session at an approval gate
  respondToGate(planId: string, sessionId: string, action: ApprovalAction, message?: string): void;

  // Approve a completed session — marks tasks [x] in project-tasks.md
  approveSession(planId: string, sessionId: string): Promise<void>;

  // Reject a session — allows re-run
  rejectSession(planId: string, sessionId: string): Promise<void>;

  // Skip a session — tasks stay [ ]
  skipSession(planId: string, sessionId: string): Promise<void>;

  // Pause auto-run after current session completes
  pause(planId: string): void;

  // Set queue execution mode
  setMode(planId: string, mode: QueueMode): void;

  // Get the current plan (in-memory)
  getPlan(planId: string): RevisionPlan | null;

  /**
   * Return the live running status for a book's queue.
   * Used by the frontend to re-derive isRunning / activeSessionId after a
   * book switch, since the singleton store loses that state when swapping plans.
   */
  getQueueStatus(bookSlug: string): QueueStatus;

  startVerification(planId: string): Promise<string>;

  // Register event listener
  onEvent(callback: (event: RevisionQueueEvent) => void): () => void;
}

export interface IMotifLedgerService {
  load(bookSlug: string): Promise<MotifLedger>;
  save(bookSlug: string, ledger: MotifLedger): Promise<void>;
  getUnauditedChapters(bookSlug: string): Promise<string[]>;
}

export interface IChapterValidator {
  /**
   * Validate and correct chapter file placement in a book.
   *
   * Scans the chapters directory and detects misplaced chapter files (e.g., files
   * written to the wrong path by agents), then automatically moves them to the
   * correct `chapters/NN-slug/{draft.md|notes.md}` structure.
   *
   * Returns a list of corrected file paths.
   *
   * Common patterns detected:
   * - Files in chapters root instead of chapter subdirectories
   * - Files with wrong extensions (.md directly instead of in folder)
   * - Nested chapter directories with incorrect structure
   */
  validateAndCorrect(bookSlug: string): Promise<string[]>;
}

export interface IUsageService {
  recordUsage(params: NewUsageRecord): void;
  getSummary(bookSlug?: string): UsageSummary;
  getByConversation(conversationId: string): UsageRecord[];
}

export interface IChatService {
  sendMessage(params: {
    agentName: AgentName;
    message: string;
    conversationId: string;
    bookSlug: string;
    thinkingBudgetOverride?: number;
    /** Per-call turn budget. Overrides the agent's registry maxTurns —
     *  used by turn-hungry pipeline flows (e.g. web research). */
    maxTurnsOverride?: number;
    callId?: string;
    onEvent: (event: StreamEvent) => void;
  }): Promise<{ changedFiles: string[] }>;

  createConversation(params: {
    bookSlug: string;
    agentName: AgentName;
    pipelinePhase: PipelinePhaseId | null;
    purpose?: ConversationPurpose;
  }): Promise<Conversation>;

  getConversations(bookSlug: string): Promise<Conversation[]>;
  getMessages(conversationId: string): Promise<Message[]>;

  abortStream(conversationId: string): void;
  getActiveStream(): ActiveStreamInfo | null;
  getActiveStreamForBook(bookSlug: string): ActiveStreamInfo | null;

  getLastDiagnostics(conversationId?: string): ContextDiagnostics | null;

  isCliIdle(bookSlug?: string): boolean;

  recoverOrphanedSessions(): Promise<StreamSessionRecord[]>;
  getRecoveredOrphans(): StreamSessionRecord[];

  /**
   * Run a chapter deep dive — a scoped Lumen craft analysis of a single chapter.
   *
   * Loads the target chapter draft, its notes.md (if present), and the scene
   * outline. Creates a new Lumen conversation, sends the assembled prompt, and
   * streams Lumen's analysis back via onEvent.
   *
   * Does NOT use Wrangler context assembly — context is built inline.
   * Does NOT write files — output is chat-only.
   *
   * Returns the conversationId so the UI can navigate to it.
   */
  deepDive(params: {
    bookSlug: string;
    chapterSlug: string;
    /** Pre-created conversationId. If omitted the service creates one. */
    conversationId?: string;
    callId?: string;
    onEvent: (event: StreamEvent) => void;
  }): Promise<{ conversationId: string }>;

}

export interface IAuditService {
  auditChapter(params: {
    bookSlug: string;
    chapterSlug: string;
    conversationId?: string;
    onEvent?: (event: StreamEvent) => void;
  }): Promise<AuditResult | null>;

  fixChapter(params: {
    bookSlug: string;
    chapterSlug: string;
    auditResult: AuditResult;
    conversationId: string;
    sessionId: string;
    onEvent: (event: StreamEvent) => void;
  }): Promise<void>;

  runMotifAudit(params: {
    bookSlug: string;
    appSettings: { model: string; maxTokens: number; enableThinking: boolean; thinkingBudget: number; overrideThinkingBudget: boolean };
    onEvent: (event: StreamEvent) => void;
    sessionId: string;
  }): Promise<void>;
}

export interface IPitchRoomService {
  handleMessage(params: {
    conversationId: string;
    agentName: AgentName;
    bookSlug: string;
    appSettings: { model: string; maxTokens: number; enableThinking: boolean; thinkingBudget: number; overrideThinkingBudget: boolean };
    agent: { systemPrompt: string; thinkingBudget: number };
    onEvent: (event: StreamEvent) => void;
    sessionId: string;
    thinkingBudgetOverride?: number;
    callId?: string;
  }): Promise<void>;
}

export interface IHotTakeService {
  handleMessage(params: {
    conversationId: string;
    bookSlug: string;
    appSettings: { model: string; maxTokens: number; enableThinking: boolean; thinkingBudget: number; overrideThinkingBudget: boolean };
    agent: { systemPrompt: string; thinkingBudget: number };
    onEvent: (event: StreamEvent) => void;
    sessionId: string;
    thinkingBudgetOverride?: number;
    callId?: string;
  }): Promise<void>;
}

export interface IAdhocRevisionService {
  handleMessage(params: {
    conversationId: string;
    bookSlug: string;
    message: string;
    appSettings: { model: string; maxTokens: number; enableThinking: boolean; thinkingBudget: number; overrideThinkingBudget: boolean };
    agent: { systemPrompt: string; thinkingBudget: number };
    onEvent: (event: StreamEvent) => void;
    sessionId: string;
    thinkingBudgetOverride?: number;
    callId?: string;
  }): Promise<void>;
}

/**
 * Draft snapshots (#87): numbered copies of the manuscript in
 * `drafts/draft-NN/`, recorded in the run log.
 */
export interface IDraftService {
  /** The book's drafts, newest first. */
  list(bookSlug: string): Promise<DraftSummary[]>;
  /**
   * Snapshot the manuscript. Returns the draft that now holds it (the newest
   * one when nothing changed since), or null when there is no chapter text.
   */
  take(bookSlug: string, reason: string): Promise<number | null>;
  /**
   * Note which draft a rewriting run started from, taking it if needed. Does
   * nothing for other runs, or once the run has its draft.
   */
  ensureRunDraft(bookSlug: string, runId: string): Promise<void>;
  /**
   * Before an agent rewrites chapters: the same for the first revision or
   * mechanical-fixes run at or after `runId`, unless it is finished.
   */
  ensureDraftForRewriteFrom(bookSlug: string, runId: string): Promise<void>;
  compare(bookSlug: string, from: number, to: DraftRef): Promise<DraftChapterChange[]>;
  chapterDiff(bookSlug: string, from: number, to: DraftRef, chapterSlug: string): Promise<DraftChapterDiff>;
  /** Put a draft's chapters back. The current text is snapshotted first. */
  restore(bookSlug: string, draft: number): Promise<DraftRestoreResult>;
}

export interface IVersionService {
  /**
   * Create a snapshot of a file's current content.
   *
   * Reads the file from disk, hashes it, and stores it in the version
   * history if the content differs from the most recent snapshot.
   * Returns the new version, or null if the content was unchanged
   * (dedup by hash).
   */
  snapshotFile(bookSlug: string, filePath: string, source: FileVersionSource): Promise<FileVersion | null>;

  /**
   * Create a snapshot from provided content (when content is already in memory).
   * Same dedup behavior as snapshotFile.
   */
  snapshotContent(bookSlug: string, filePath: string, content: string, source: FileVersionSource): Promise<FileVersion | null>;

  /**
   * List version history for a file, newest first.
   * Returns lightweight summaries (no content).
   */
  getHistory(bookSlug: string, filePath: string, limit?: number, offset?: number): Promise<FileVersionSummary[]>;

  /**
   * Get a single version with its full content.
   */
  getVersion(versionId: number): Promise<FileVersion | null>;

  /**
   * Compute a structured diff between two versions.
   * If oldVersionId is null, diffs against an empty string (shows full content as additions).
   */
  getDiff(oldVersionId: number | null, newVersionId: number): Promise<FileDiff>;

  /**
   * Revert a file to a previous version.
   * Reads the target version's content, writes it to disk, and creates
   * a new snapshot with source='revert'.
   */
  revertToVersion(bookSlug: string, filePath: string, versionId: number): Promise<FileVersion>;

  /**
   * Count total versions for a file.
   */
  getVersionCount(bookSlug: string, filePath: string): Promise<number>;

  /**
   * Delete old versions beyond a retention limit per file.
   * Keeps the most recent `keepCount` versions. Returns the number deleted.
   */
  pruneVersions(bookSlug: string, keepCount?: number): Promise<number>;

  /**
   * Diff from the latest agent-authored snapshot (baseline) to the file's current
   * disk content. Returns null when no agent baseline exists, the file is missing,
   * or content is identical to the baseline.
   */
  getUserEditsSinceAgentBaseline(bookSlug: string, filePath: string): Promise<FileDiff | null>;

  /** Pending user-edit status for every body-chapter draft in the book. */
  getChapterEditStatuses(bookSlug: string): Promise<ChapterEditStatus[]>;

  /**
   * Markdown section describing pending author edits across all body chapters,
   * for agent context injection. Null when there are none.
   */
  buildAuthorEditsSection(bookSlug: string): Promise<string | null>;
}

export interface IManuscriptImportService {
  /**
   * Read a manuscript file, convert from DOCX if needed, detect chapter
   * boundaries, and return a preview for user review before committing.
   *
   * @param filePath Absolute path to the source file (.md or .docx)
   */
  preview(filePath: string): Promise<ImportPreview>;

  /**
   * Commit the import: create the book directory structure, write each
   * chapter as a separate draft.md file, populate about.json, and set
   * the book status to 'first-draft'.
   *
   * The chapters array may have been edited by the user (renamed, merged,
   * reordered) compared to what preview() originally returned.
   */
  commit(config: ImportCommitConfig): Promise<ImportResult>;
}

export interface ISourceGenerationService {
  /**
   * Generate source documents for an imported book by running sequential
   * agent calls: Spark for pitch, Verity for outline/bible/voice/motif.
   *
   * Emits SourceGenerationEvent progress updates and StreamEvent for
   * individual agent streams. Resolves when all steps are complete
   * (or rejects on unrecoverable error).
   */
  generate(params: {
    bookSlug: string;
    onProgress: (event: SourceGenerationEvent) => void;
    onStreamEvent: (event: StreamEvent) => void;
    /** Run only these steps (retry). Omit to run all. */
    stepIndexes?: number[];
  }): Promise<void>;
}

export interface ISeriesService {
  /** List all series with computed summary fields. */
  listSeries(): Promise<SeriesSummary[]>;

  /** Get a single series by slug. Returns null if not found. */
  getSeries(slug: string): Promise<SeriesMeta | null>;

  /** Create a new series. Returns the created metadata. */
  createSeries(name: string, description?: string): Promise<SeriesMeta>;

  /** Update series metadata (name, description). Does not modify volumes. */
  updateSeries(slug: string, partial: Partial<Pick<SeriesMeta, 'name' | 'description'>>): Promise<SeriesMeta>;

  /** Delete a series. Does not delete the books — only removes the grouping. */
  deleteSeries(slug: string): Promise<void>;

  /** Add a book to a series at a specific position. Shifts existing volumes. */
  addVolume(seriesSlug: string, bookSlug: string, volumeNumber?: number): Promise<SeriesMeta>;

  /** Remove a book from a series. Renumbers remaining volumes. */
  removeVolume(seriesSlug: string, bookSlug: string): Promise<SeriesMeta>;

  /** Reorder volumes within a series. `orderedSlugs` is the new order. */
  reorderVolumes(seriesSlug: string, orderedSlugs: string[]): Promise<SeriesMeta>;

  /**
   * Find which series a book belongs to (if any).
   * Uses an in-memory reverse-lookup cache rebuilt on mutation.
   */
  getSeriesForBook(bookSlug: string): Promise<SeriesMeta | null>;

  /**
   * Read the series bible markdown content.
   * Returns empty string if the file doesn't exist yet.
   */
  readSeriesBible(seriesSlug: string): Promise<string>;

  /** Write (create or overwrite) the series bible markdown. */
  writeSeriesBible(seriesSlug: string, content: string): Promise<void>;

  /**
   * Get the absolute path to the series bible file.
   * Used by ContextBuilder to include in read guidance.
   * Returns null if the book is not part of a series.
   */
  getSeriesBiblePath(bookSlug: string): Promise<string | null>;

  /**
   * Invalidate the in-memory cache. Called when books are created/deleted/renamed
   * to ensure the reverse lookup stays consistent.
   */
  invalidateCache(): void;
}

export interface ISeriesImportService {
  /**
   * Preview multiple manuscript files for series import.
   *
   * Runs the single-book preview for each file, wraps results as
   * SeriesImportVolume entries, and attempts to detect a common series
   * name from the file names or detected titles.
   *
   * @param filePaths Absolute paths to the source files (.md or .docx)
   */
  preview(filePaths: string[]): Promise<SeriesImportPreview>;

  /**
   * Volume titles that can't be imported: each one that matches a live or
   * archived book, or an earlier volume in `volumes` (#79). Empty when all
   * titles are free.
   */
  checkTitles(volumes: Array<{ volumeNumber: number; title: string }>): Promise<SeriesImportTitleProblem[]>;

  /**
   * Commit the series import: create each book, create or attach to a
   * series, and link all books as volumes.
   *
   * Throws before creating anything when `checkTitles` reports a problem.
   * Books are created in volume order. If any individual book import
   * fails, previously imported books remain (no rollback) and the error
   * is reported in the result.
   */
  commit(config: SeriesImportCommitConfig): Promise<SeriesImportResult>;
}

/**
 * A read-only view of another Novel Engine data folder. The source DB is a
 * migrated temp copy, so the source folder itself is never written.
 */
export interface ISourceDataFolder {
  /** Absolute path of the source data folder. */
  rootDir: string;
  /** The source `books/` directory. */
  booksDir: string;
  /** The temp copy of the source DB, migrated to this app's schema. */
  db: IDatabaseService;
  /** Source schema version before migration. */
  schemaVersion: number;
  /** Close the copy and delete the temp files. */
  close(): Promise<void>;
}

/** Opens a source data folder snapshot (see ISourceDataFolder). */
export type OpenSourceDataFolder = (dataFolder: string) => Promise<ISourceDataFolder>;

export interface IDataFolderImportService {
  /** List the books in another data folder. Never writes to it. */
  preview(sourcePath: string): Promise<DataFolderPreview>;
  /**
   * Copy the chosen books (folders plus DB history) into this data folder.
   * Each book is all-or-nothing. The source is never written.
   */
  commit(config: DataFolderImportConfig): Promise<DataFolderImportResult>;
}

export interface IHelperService {
  /**
   * Send a message to the helper agent.
   *
   * Creates a conversation on first use. Subsequent messages reuse the
   * same conversation. The helper's system prompt includes the full
   * user guide so it can answer questions about the application.
   *
   * Working directory: the active book's directory if one exists,
   * otherwise the userData root. This lets the helper reference book
   * files when relevant.
   */
  sendMessage(params: {
    message: string;
    conversationId: string;
    onEvent: (event: StreamEvent) => void;
    sessionId?: string;
    callId?: string;
  }): Promise<void>;

  /**
   * Get or create the persistent helper conversation.
   * Returns the existing conversation if one exists, otherwise creates a new one.
   */
  getOrCreateConversation(): Promise<Conversation>;

  /**
   * Get all messages in the helper conversation.
   */
  getMessages(conversationId: string): Promise<Message[]>;

  /**
   * Abort the active helper stream. No-op if nothing is active.
   */
  abortStream(conversationId: string): void;

  /**
   * Delete the helper conversation and start fresh.
   */
  resetConversation(): Promise<void>;
}

export interface IFindReplaceService {
  /**
   * Scan all chapter draft.md files in a book for occurrences of `searchTerm`.
   *
   * Scopes exclusively to `chapters/<slug>/draft.md` files. Returns a per-file
   * summary with exact match counts and up to 20 sample match locations per
   * file (for UI display).
   *
   * Throws if `searchTerm` is empty, or if `useRegex` is true and the
   * pattern is syntactically invalid.
   */
  preview(
    bookSlug: string,
    searchTerm: string,
    options: FindReplaceOptions,
  ): Promise<FindReplacePreviewResult>;

  /**
   * Apply find-replace to the specified files.
   *
   * For each file in `filePaths`:
   * 1. Read current content from disk.
   * 2. Snapshot the pre-replace content via IVersionService (source='user').
   * 3. Apply all replacements using the same regex built from `searchTerm` + `options`.
   * 4. Write the updated content.
   *
   * Files where no matches are found are silently skipped (not counted in
   * `filesChanged`, not included in `details`).
   *
   * Throws if `searchTerm` is empty or if `useRegex` is true and the pattern
   * is syntactically invalid.
   */
  apply(params: {
    bookSlug: string;
    searchTerm: string;
    replacement: string;
    filePaths: string[];
    options: FindReplaceOptions;
  }): Promise<FindReplaceApplyResult>;
}

export interface IDashboardService {
  getDashboardData(bookSlug: string): Promise<BookDashboardData>;
}

export interface IStatisticsService {
  getStatistics(bookSlug?: string): Promise<BookStatistics>;
  recordWordCountSnapshot(bookSlug: string): Promise<void>;
}

export interface IQueryService {
  /** Load and parse the query tracker file for a book. Returns empty tracker if file doesn't exist. */
  loadTracker(bookSlug: string): Promise<QueryTracker>;

  /** Save the full tracker back to source/query-tracker.md */
  saveTracker(bookSlug: string, tracker: QueryTracker): Promise<void>;

  /** Add a new submission target to the tracker */
  addTarget(bookSlug: string, target: Omit<QueryTarget, 'id' | 'queryLetterPath' | 'submittedDate' | 'responseDate'>): Promise<QueryTarget>;

  /** Update the status of a submission target */
  updateTargetStatus(bookSlug: string, targetId: string, status: QueryStatus, responseDate?: string): Promise<void>;

  /** Remove a target from the tracker (and delete its query letter if present) */
  removeTarget(bookSlug: string, targetId: string): Promise<void>;

  /** Generate a personalized query letter for a target via Quill agent. Streams response. */
  generateQueryLetter(bookSlug: string, targetId: string, onEvent: (event: StreamEvent) => void): Promise<QueryLetter>;

  /** List all query letter files for a book */
  listQueryLetters(bookSlug: string): Promise<QueryLetter[]>;

  /** Read a specific query letter file */
  readQueryLetter(bookSlug: string, targetSlug: string): Promise<string>;

  /** Save manually edited query letter content */
  saveQueryLetter(bookSlug: string, targetSlug: string, content: string): Promise<void>;

  /** Quill researches appropriate submission targets for the book and adds them to the tracker. Streams via onEvent. */
  researchTargets(bookSlug: string, onEvent: (event: StreamEvent) => void): Promise<QueryResearchResult>;

  /** Quill researches and fills a single field on an existing target. Streams via onEvent. */
  fillTargetField(bookSlug: string, targetId: string, field: QueryFillableField, onEvent: (event: StreamEvent) => void): Promise<QueryFieldFillResult>;
}

/**
 * The calls a chapter job makes into the agents (#73). The implementation
 * (`src/main/chapterSteps.ts`) also does what the matching IPC channels do:
 * broadcast stream events, notify, snapshot changed files. A job's calls look
 * the same to every connected page as the same calls made by hand.
 */
export interface IChapterJobSteps {
  /** Send one message to an agent and wait for the stream to end. Errors arrive as stream events, not exceptions. */
  sendChat(params: SendMessageParams): Promise<void>;
  auditChapter(params: { bookSlug: string; chapterSlug: string; conversationId: string; callId: string }): Promise<AuditResult | null>;
  fixChapter(params: { bookSlug: string; chapterSlug: string; conversationId: string; auditResult: AuditResult; callId: string }): Promise<void>;
  runMotifAudit(params: { bookSlug: string; callId: string }): Promise<void>;
}

export interface IChapterJobService {
  /**
   * Start a "Draft next chapter" job. Returns once the job is running, not when it ends.
   * Throws when the book already has a running job, or an agent is already working on it.
   */
  start(bookSlug: string): Promise<ChapterJobStatus>;
  /** Stop the book's running job and abort its agent call. No-op when none runs. */
  stop(bookSlug: string): void;
  /** The book's current or last job, or an `idle` status. */
  getStatus(bookSlug: string): ChapterJobStatus;
  /** Called with a copy of the status on every change. Returns an unsubscribe function. */
  onChange(listener: (status: ChapterJobStatus) => void): () => void;
}
