// === Agent ===

export type AgentName = 'Spark' | 'Verity' | 'Ghostlight' | 'Lumen' | 'Sable' | 'Forge' | 'Quill' | 'Wrangler' | 'Helper';

// The 7 creative agents that the author interacts with
export type CreativeAgentName = Exclude<AgentName, 'Wrangler' | 'Helper'>;

export type AgentMeta = {
  name: AgentName;
  filename: string;        // e.g. "SPARK.md"
  role: string;            // e.g. "Pitch & Scaffold"
  color: string;           // hex color for UI
  thinkingBudget: number;  // default extended thinking token budget
  maxTurns: number;        // max CLI agent-loop turns (tool round-trips)
};

export type Agent = AgentMeta & {
  systemPrompt: string;    // full markdown contents of the .md file
};

// === Book ===

export type BookStatus = 'scaffolded' | 'outlining' | 'first-draft' | 'revision-1' | 'revision-2' | 'copy-edit' | 'final' | 'published';

export type BookMeta = {
  /** UUID minted once, stored in about.json, never changed. '' only for a book not yet seen by `ensureBookIds`. */
  id: string;
  /** Folder name. Chosen at creation; does not follow the title. */
  slug: string;
  title: string;
  author: string;
  status: BookStatus;
  created: string;         // ISO date
  coverImage: string;      // relative path to cover image (e.g. "cover.jpg"), empty string if none
};

export type BookSummary = BookMeta & {
  wordCount: number;
  isActive: boolean;
};

/**
 * An existing book that a new title would collide with (#79): its folder is
 * the new book's folder, or its title differs only in case or punctuation.
 */
export type BookTitleConflict = {
  /** Folder name of the existing book. */
  slug: string;
  /** Title from the existing book's about.json; '' when it can't be read. */
  title: string;
  /** True when the existing book is in `_archived/`. */
  archived: boolean;
};

// === Series ===

/** A single volume entry within a series — links a book to its position. */
export type SeriesVolume = {
  bookSlug: string;        // slug of the book in books/
  volumeNumber: number;    // 1-based position in the series
};

/** Stored metadata for a series. Persisted as series.json in the series directory. */
export type SeriesMeta = {
  slug: string;            // kebab-case directory name
  name: string;            // display name (e.g. "The Stormlight Archive")
  description: string;     // optional series-level blurb
  volumes: SeriesVolume[]; // ordered list of books in the series
  created: string;         // ISO date
  updated: string;         // ISO date
};

/** Lightweight summary for UI lists — SeriesMeta plus computed fields. */
export type SeriesSummary = SeriesMeta & {
  volumeCount: number;
  totalWordCount: number;
};

// === Shelved Pitches ===

export type ShelvedPitchMeta = {
  slug: string;              // filename without .md extension
  title: string;             // extracted from front matter or first heading
  logline: string;           // one-line description from front matter
  shelvedAt: string;         // ISO date when the pitch was shelved
  shelvedFrom: string;       // book slug it was shelved from (empty if created directly)
};

export type ShelvedPitch = ShelvedPitchMeta & {
  content: string;           // full markdown content (without front matter)
};

export type ChapterData = {
  slug: string;            // e.g. "01-the-beginning"
  draft: string;           // contents of draft.md
  notes: string;           // contents of notes.md
};

// === Project Manifest (lightweight file listing) ===

export type FileManifestItem = {
  path: string;           // relative to book root, e.g. "source/pitch.md"
  wordCount: number;      // approximate word count
};

export type ProjectManifest = {
  meta: BookMeta;
  files: FileManifestItem[];
  chapterCount: number;
  totalWordCount: number;
};

// === Pipeline ===

export type PipelinePhaseId =
  | 'pitch' | 'scaffold' | 'first-draft' | 'first-read' | 'first-assessment'
  | 'revision-plan-1' | 'revision' | 'second-read' | 'second-assessment'
  | 'copy-edit' | 'revision-plan-2' | 'mechanical-fixes' | 'build' | 'publish'
  | 'query-agents';

/**
 * A phase is 'pending-completion' when all its detection files exist (the AI
 * finished its work) but the user has not yet explicitly confirmed they are
 * ready to advance the pipeline. The next phase stays 'locked' until the user
 * clicks "Advance →" in the sidebar.
 */
export type PhaseStatus = 'complete' | 'pending-completion' | 'active' | 'locked';

export type PipelinePhase = {
  id: PipelinePhaseId;
  label: string;
  agent: AgentName | null;   // null for 'build' phase
  status: PhaseStatus;
  description: string;
};

// === Run log (#87) ===
//
// A book's pipeline history as an append-only log of events
// (`pipeline-log.jsonl` in the book folder). Phase TYPES are kinds of work
// that can run any number of times; each execution is a RUN. Runs added
// together for one job form a PASS. The 15 legacy phases are the runs of
// the default plan (`DEFAULT_PLAN`, `LEGACY_PHASE_SLOTS`).
//
// Shadow mode (PR 1): the pipeline still runs on PipelineService and
// pipeline-state.json. The log is migrated on book open, kept in step with
// each legacy action, and compared with the legacy view.

/** A kind of pipeline work. Today's 15 phase IDs map onto the first 13; `readiness` is #89. */
export type PhaseType =
  | 'pitch'
  | 'scaffold'
  | 'draft'
  | 'read'
  | 'assessment'
  | 'revision-plan'
  | 'revision'
  | 'copy-edit'
  | 'fix-plan'
  | 'mechanical-fixes'
  | 'build'
  | 'publish'
  | 'query-agents'
  | 'readiness';

/**
 * How a run becomes ready to confirm. `files`: its outputs exist with
 * substance and differ from the hashes recorded when it started. `action`:
 * only the author's action completes it (Complete Revision, Mark done).
 */
export type RunGate = 'files' | 'action';

export type PhaseTypeDef = {
  type: PhaseType;
  label: string;
  agent: AgentName | null;
  /** Live output paths relative to the book root. `{slug}` is the book's slug. */
  outputs: string[];
  gate: RunGate;
  /** Words each output needs to count as written (0: existing is enough). */
  minWords: number;
  /** A run of this type rewrites chapters (draft snapshots, #87 PR 5). */
  rewrites: boolean;
};

/** The kind of a pass: a template of runs added together. */
export type PassKind =
  | 'conceive'
  | 'draft'
  | 'assess'
  | 'revision'
  | 'copy-edit'
  | 'ship'
  | 'read'
  | 'readiness';

/** `proposed` runs come from an agent and wait for the author (#59). */
export type RunState = 'planned' | 'proposed' | 'active' | 'done' | 'skipped' | 'declined';

export type RunOrigin = 'template' | 'author' | 'agent' | 'import' | 'migration';

/** One output of a finished run, addressed by content. */
export type RunOutput = { path: string; sha256: string; words: number };

/** Output hashes when a run started. `null` for a path that didn't exist. */
export type RunBaseline = Record<string, string | null>;

/** One chapter in a draft snapshot. */
export type DraftChapterRef = { slug: string; sha256: string; words: number };

export type RunEventBody =
  | {
      /** Starts a new epoch: runs planned before it leave the plan but stay in the file. */
      e: 'migrated';
      /** The legacy state file the epoch was built from. */
      from: {
        file: 'pipeline-state.json';
        sha256: string | null;
        confirmedPhases: string[] | null;
        readable: boolean;
      };
      /** What the legacy pipeline showed at migration time. */
      legacy: Partial<Record<PipelinePhaseId, PhaseStatus>>;
      /** Number of events the migration wrote after this one. */
      batch: number;
    }
  | {
      e: 'planned';
      run: string;
      type: PhaseType;
      pass: string;
      passKind: PassKind;
      /** The run this one follows in plan order; null for the first. */
      after: string | null;
      origin: RunOrigin;
      label?: string;
      legacyPhase?: PipelinePhaseId;
      proposedBy?: AgentName;
      reason?: string;
    }
  | { e: 'approved'; run: string }
  | { e: 'declined'; run: string }
  /** Null baseline: unknown (a migrated run awaiting confirmation). Its outputs all count as new. */
  | { e: 'started'; run: string; baseline: RunBaseline | null; draft?: number }
  /** A pass was inserted before this started run; it goes back to planned. */
  | { e: 'deferred'; run: string }
  | { e: 'done'; run: string; outputs: RunOutput[] }
  | { e: 'skipped'; run: string; reason: string }
  /** Undo a Done or a skip. The run is active again. */
  | { e: 'reopened'; run: string }
  | { e: 'archived'; path: string; to: string; sha256: string }
  /** A draft snapshot. Its folder is derived from the number, never stored. */
  | { e: 'snapshot'; draft: number; reason: string; chapters: DraftChapterRef[] }
  /** Shadow mode: this build wrote pipeline-state.json, which now has this hash. */
  | { e: 'legacy-synced'; sha256: string | null }
  /** The manuscript as this rewriting run found it is Draft `draft`. */
  | { e: 'drafted'; run: string; draft: number };

export type RunEvent = RunEventBody & { v: 1; seq: number; at: string };

export type RunEventType = RunEventBody['e'];

export type Run = {
  id: string;
  type: PhaseType;
  pass: string;
  passKind: PassKind;
  origin: RunOrigin;
  label?: string;
  legacyPhase?: PipelinePhaseId;
  proposedBy?: AgentName;
  reason?: string;
  state: RunState;
  /** Set by `started`; null when unknown (see the `started` event). */
  baseline?: RunBaseline | null;
  outputs: RunOutput[];
  startedAt?: string;
  doneAt?: string;
  skipReason?: string;
  /** The draft snapshot a rewriting run started from. */
  draft?: number;
};

/** A line of the log that was not folded, and why. Lines are 1-based. */
export type RunLogIssue = { line: number; reason: string };

/** The log folded into the current plan. */
export type RunLog = {
  /** The current epoch's runs in plan order. */
  runs: Run[];
  /** The latest `migrated` event, or null when the book was never migrated. */
  migrated: Extract<RunEvent, { e: 'migrated' }> | null;
  /** Hash of pipeline-state.json the log last knew (migration or `legacy-synced`). */
  legacySha: string | null;
  /** Events after the latest migration's batch. */
  eventsSinceMigration: number;
  archived: Extract<RunEvent, { e: 'archived' }>[];
  drafts: Extract<RunEvent, { e: 'snapshot' }>[];
  lastSeq: number;
  /** Highest run and pass numbers in any epoch. IDs are never reused. */
  maxRun: number;
  maxPass: number;
  /** Lines dropped while reading: unreadable, malformed or illegal. */
  issues: RunLogIssue[];
};

/** A draft snapshot of the manuscript, from the run log (#87). */
export type DraftSummary = {
  draft: number;
  reason: string;
  takenAt: string;
  chapters: number;
  words: number;
};

/** One side of a comparison: a draft number, or the manuscript as it is now. */
export type DraftRef = number | 'current';

export type DraftChapterChange = {
  slug: string;
  change: 'added' | 'removed' | 'changed' | 'same';
  fromWords: number;
  toWords: number;
};

export type DraftChapterDiff = {
  hunks: DiffHunk[];
  totalAdditions: number;
  totalDeletions: number;
};

export type DraftRestoreResult = {
  /** Chapters whose text was written back. */
  restored: string[];
  /** Chapters that are not in the restored draft; their text was removed. */
  removed: string[];
  /** The draft holding the text as it was before the restore; null when there was no text. */
  savedAs: number | null;
};

/** One output of a run, and where its content is now. */
export type RunReport = {
  path: string;
  words: number;
  /** The live file, an archive (`-vN`) or null when the content is gone. */
  where: string | null;
  /** The live file was changed after this run, and no later run has written it. */
  edited?: boolean;
};

/** A run that has outputs, for the Reports tab (#87). */
export type RunSummary = {
  id: string;
  type: PhaseType;
  /** The type's label, numbered when the book has several runs of it: "Read 2". */
  label: string;
  agent: AgentName | null;
  state: RunState;
  outputs: RunReport[];
};

/** One run of the plan, for the spine (#87). */
export type PlanRun = {
  id: string;
  type: PhaseType;
  /** The type's label, numbered when the plan has several runs of it: "Read 2". */
  label: string;
  agent: AgentName | null;
  state: RunState;
  origin: RunOrigin;
  pass: string;
  passKind: PassKind;
  /** The pass's label, numbered when the plan has several of its kind: "Revision pass 2". */
  passLabel: string;
  /** The legacy phase this run replaced, when it came from the default plan. */
  legacyPhase?: PipelinePhaseId;
  /** The legacy phase whose agent, starter and actions this run uses. Null: none (a readiness check). */
  alias: PipelinePhaseId | null;
  proposedBy?: AgentName;
  reason?: string;
};

export type RunLogMigration = {
  /** `remigrated`: a new epoch, because pipeline-state.json changed after the last one. */
  outcome: 'migrated' | 'remigrated' | 'up-to-date';
  log: RunLog;
  /** For the author, when the legacy state file could not be read. */
  notice: string | null;
};

// === Chat / Conversation ===

export type MessageRole = 'user' | 'assistant';

export type Message = {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  thinking: string;        // extended thinking content (empty if disabled)
  timestamp: string;       // ISO date
  toolReport?: RunToolReport; // assistant messages of runs with failures, refusals or subagents
};

export type ConversationPurpose = 'pipeline' | 'voice-setup' | 'author-profile' | 'pitch-room' | 'hot-take' | 'adhoc-revision' | 'helper';

// === Pitch Room ===

export type PitchDraft = {
  conversationId: string;     // the pitch room conversation this belongs to
  title: string;              // extracted from pitch content, or "Untitled Draft"
  hasPitch: boolean;          // true if pitch.md exists in the draft folder
  createdAt: string;          // ISO date (from conversation creation)
  updatedAt: string;          // ISO date (last message timestamp)
};

export type Conversation = {
  id: string;
  bookSlug: string;
  agentName: AgentName;
  pipelinePhase: PipelinePhaseId | null;
  purpose: ConversationPurpose;  // defaults to 'pipeline'
  title: string;           // derived from first user message
  /** The run log's run this conversation works on (#87); absent for ad-hoc and older conversations. */
  runId?: string;
  createdAt: string;
  updatedAt: string;
};

// === Multi-Call Orchestration ===

/**
 * A single step in a multi-call pipeline orchestration.
 *
 * Each step becomes one `sendMessage` call with a focused prompt.
 * Intermediate results go to `scratchFile`; the final synthesis
 * step reads all scratch files and writes to the real output.
 */
export type MultiCallStep = {
  id: string;              // e.g. 'sable-pass-1'
  label: string;           // shown in UI progress, e.g. 'Style Sheet Pass'
  promptTemplate: string;  // the sub-prompt text sent as the user message
  scratchFile: string | null; // relative path for intermediate output (null for synthesis)
  outputFile?: string;     // real output file (only on synthesis step)
  maxTurns: number;        // per-step maxTurns (lower than the agent's full-run value)
  isSynthesis: boolean;    // true for the final step that writes the real output
  /** When true, the orchestrator dynamically inserts chapter paths into the prompt
   *  based on the word-count split. Used by Ghostlight's chunked reads. */
  dynamic?: boolean;
  /** Override the agent's default thinking budget for this step.
   *  0 = no extended thinking (fast). undefined = use agent default. */
  thinkingBudgetOverride?: number;
  /** When true, skip the full agent system prompt and use a minimal one
   *  that still carries the agent's reading rules (never-read list,
   *  chapter-notes rule). For chapter read steps ONLY — never set it on
   *  analysis or synthesis steps, which need the agent's full prompt. */
  lightweightPrompt?: boolean;
};

// === Streaming ===

export type StreamBlockType = 'thinking' | 'text' | 'tool_use' | 'tool_result';

export type ToolUseInfo = {
  toolName: string;        // e.g. "Write", "Read", "Edit"
  toolId: string;          // the tool_use_id from the CLI
  filePath?: string;       // resolved file path (for file operations)
  status: 'started' | 'running' | 'complete' | 'error';
  target?: string;         // path, URL, command or query the call acts on
  error?: string;          // the tool's error text, when status is 'error'
  refused?: boolean;       // the call was denied by a permission rule
  parentToolId?: string;   // set on calls made inside a subagent: the Agent call's toolId
  label?: string;          // Agent calls: the subagent's task description
  outcome?: SubagentOutcome; // Agent calls: how the subagent ended
  displayPath?: string;    // filePath relative to the book or data folder, for showing the author
};

export type SubagentOutcome = 'completed' | 'failed' | 'turn-limit';

export type ToolFailure = {
  toolId: string;
  toolName: string;
  target?: string;
  error?: string;
  refused: boolean;
  parentToolId?: string;
};

export type SubagentRun = {
  toolId: string;
  label?: string;
  outcome?: SubagentOutcome;  // absent when the CLI never reported one
};

/** `supplied`: the app put the file's contents in the prompt itself. */
export type FileAccessKind = 'read' | 'write' | 'supplied';

/** One successful file read or write of a run. */
export type FileAccess = {
  toolId: string;
  kind: FileAccessKind;
  path: string;  // relative to the book or data folder
};

/** A file of a run, listed once however often the run used it. */
export type FileUse = {
  path: string;
  count: number;      // Read or Write/Edit calls; 0 for a file that was only supplied
  supplied: boolean;
};

/** Failed and refused tool calls of one run, the subagents it started and the files it used. */
export type RunToolReport = {
  failures: ToolFailure[];
  subagents: SubagentRun[];
  files?: FileAccess[];
  readsUnreported?: boolean;  // the provider doesn't report which files it read
};

// === Progress Stage ===
// High-level stage inferred from tool-use patterns during a CLI stream.
// The UI binds a status indicator to this single string.
export type ProgressStage =
  | 'idle'
  | 'reading'      // agent is using Read/LS tools
  | 'thinking'     // extended thinking block is active
  | 'drafting'     // first Write to a file path
  | 'editing'      // Edit tool or second+ Write to a previously-written path
  | 'reviewing'    // Read of a file the agent already wrote in this session
  | 'complete';    // result event received

// === File Touch Tracking ===
export type FileTouchMap = Record<string, number>;  // path → write count

// === Timestamped Tool Use ===
export type TimestampedToolUse = ToolUseInfo & {
  startedAt: number;    // Date.now() when tool_use block started
  endedAt?: number;     // Date.now() when content_block_stop fires
  durationMs?: number;  // endedAt - startedAt
};

// === Thinking Summary ===
// First ~200 chars or last complete sentence of a thinking block.
export type ThinkingSummary = {
  text: string;          // the summary snippet
  fullLengthChars: number;  // total chars in the full thinking block
};

// === Persisted Stream Event ===
// Every event that flows through onEvent is persisted to SQLite for replay.
export type PersistedStreamEvent = {
  id: number;                     // auto-increment PK
  sessionId: string;              // groups events for one CLI call
  conversationId: string;         // the conversation this belongs to
  sequenceNumber: number;         // ordering within the session
  eventType: string;              // StreamEvent.type discriminator
  payload: string;                // JSON-serialized StreamEvent
  timestamp: string;              // ISO date
};

// === Session Record ===
// Tracks a single CLI invocation for orphan detection.
export type StreamSessionRecord = {
  id: string;                     // nanoid
  conversationId: string;
  agentName: AgentName;
  model: string;
  bookSlug: string;
  startedAt: string;              // ISO date
  endedAt: string | null;         // null = still running (or orphaned)
  finalStage: ProgressStage;      // last known stage
  filesTouched: FileTouchMap;     // accumulated file touch map
  interrupted: boolean;           // true if marked as orphaned on startup
};

/** Discriminator for the origin of a stream event — injected by the IPC layer. */
export type StreamEventSource = 'chat' | 'auto-draft' | 'hot-take' | 'adhoc-revision' | 'revision' | 'audit' | 'fix' | 'motif-audit' | 'query';

/**
 * Stream events emitted by model providers during a `sendMessage` call.
 *
 * Terminal events:
 * - `done` — the call completed. `isMaxTurns: true` means the provider's
 *   internal turn loop exited because the turn budget was exhausted (the model
 *   was still requesting tool calls when the limit hit). A wrapper can detect
 *   this and auto-resume with a higher budget.
 * - `error` — the call failed. `isMaxTurns: true` means the failure was
 *   specifically a max-turns exhaustion (e.g. Claude CLI `error_max_turns`),
 *   not a crash or timeout. A wrapper can swallow this and auto-resume.
 *
 * `maxTurnsResume` is emitted by the auto-resume wrapper to notify the UI
 * that a re-spawn is happening (attempt number + new turn budget).
 *
 * `cliSession` reports the provider's own session ID (Claude CLI: the
 * `session_id` from the system init event). The auto-resume wrapper uses it
 * to continue the same session with `--resume`, keeping earlier tool results,
 * and does not forward it. Providers without resumable sessions never emit it.
 *
 * `done` carries the call's StreamUsage. A max-turns `error` may carry
 * `usage` for the exhausted attempt (Claude CLI reports it on the error
 * result), so the auto-resume wrapper can count it.
 *
 * `modelResolved` reports the concrete model a provider is running when the
 * requested ID was an alias (Claude CLI: `opus` → `claude-opus-5-5`, read from
 * the CLI's system init event). `done.model` carries the same value so usage
 * is recorded against the model that actually ran. Both are optional — a
 * provider that cannot tell leaves them out and callers keep the requested ID.
 */
/**
 * Token usage of one provider call. `inputTokens` is uncached input only.
 * Providers with prompt caching (Claude CLI) also report cache reads/writes,
 * and `costUsd` when the provider prices the call itself. Providers that
 * cannot tell leave the optional fields out.
 */
export type StreamUsage = {
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  costUsd?: number;
};

/**
 * One rate-limit window of a subscription account (the CLI's five-hour
 * session window, or its seven-day window).
 *
 * `utilization` is a fraction (0.14 = 14%), as the CLI reports it. `resetsAt`
 * is epoch seconds; null when the source gave only text. `resetsLabel` is the
 * CLI's own text for the reset time (probe source only).
 */
export type QuotaWindow = {
  utilization: number;
  resetsAt: number | null;
  resetsLabel?: string;
  status?: string;
  /** Epoch ms when this figure was read. Windows can be carried over from an earlier snapshot. */
  capturedAt: number;
};

/**
 * Latest quota figures for one provider. Only subscription accounts have a
 * quota. `source` says where it came from: the `rate_limit_event` the CLI
 * sends on every call, or the idle `/usage` probe (no model call, no tokens).
 */
export type QuotaSnapshot = {
  providerId: ProviderId;
  fiveHour?: QuotaWindow;
  sevenDay?: QuotaWindow;
  isUsingOverage: boolean;
  capturedAt: number;             // epoch ms
  source: 'stream' | 'usage-probe';
};

export type StreamEvent =
  | { type: 'callStart'; agentName: AgentName; model: string; bookSlug: string }
  | { type: 'status'; message: string }
  | { type: 'blockStart'; blockType: StreamBlockType }
  | { type: 'thinkingDelta'; text: string }
  | { type: 'textDelta'; text: string }
  | { type: 'blockEnd'; blockType: StreamBlockType }
  | { type: 'toolUse'; tool: ToolUseInfo }
  | { type: 'filesSupplied'; paths: string[] }   // book files the app put in the prompt
  | { type: 'readsUnreported' }                  // this provider doesn't say which files it read
  | { type: 'filesChanged'; paths: string[] }
  | { type: 'modelResolved'; model: string }
  | { type: 'cliSession'; sessionId: string }
  | ({ type: 'done'; filesTouched: FileTouchMap; isMaxTurns?: boolean; model?: string } & StreamUsage)
  | { type: 'progressStage'; stage: ProgressStage }
  | { type: 'thinkingSummary'; summary: ThinkingSummary }
  | { type: 'toolDuration'; tool: TimestampedToolUse }
  | { type: 'warning'; message: string }
  | { type: 'error'; message: string; isMaxTurns?: boolean; usage?: StreamUsage }
  | { type: 'multiCallProgress'; step: number; totalSteps: number; label: string }
  | { type: 'maxTurnsResume'; attempt: number; newMaxTurns: number };

/**
 * Snapshot of an in-progress CLI stream, exposed via IPC so the renderer
 * can recover its streaming UI state after a window refresh.
 */
export type ActiveStreamInfo = {
  conversationId: string;
  agentName: AgentName;
  model: string;
  bookSlug: string;
  startedAt: string;         // ISO date when the stream began
  sessionId: string;              // links to StreamSessionRecord
  callId: string;                 // renderer-generated ID for stream event scoping
  progressStage: ProgressStage;   // current inferred stage
  filesTouched: FileTouchMap;     // accumulated file touches
  thinkingBuffer: string;        // accumulated thinking text so far (for recovery after reload)
  textBuffer: string;            // accumulated response text so far (for recovery after reload)
  toolReport?: RunToolReport;    // failures and subagents so far (for recovery after reload)
};

// === Model Providers ===

/** Unique identifier for a provider instance. Stable across sessions. */
export type ProviderId = string;

/** The implementation strategy for a provider. Determines which infrastructure class is instantiated. */
export type ProviderType = 'claude-cli' | 'codex-cli' | 'ollama-cli' | 'llama-server' | 'opencode-cli' | 'openai-compatible';

/** Capabilities a provider may support. Used to gate features in the UI and services. */
export type ProviderCapability =
  | 'text-completion'   // basic chat — all providers
  | 'tool-use'          // can read/write files via agent loop — CLI providers only
  | 'thinking'          // extended thinking / reasoning traces
  | 'streaming';        // real-time token streaming

/** Runtime status of a provider — checked on app startup and on demand. */
export type ProviderStatus = 'available' | 'unavailable' | 'unchecked' | 'error';

/** Stored configuration for a single provider instance. Persisted in settings.json. */
export type ProviderConfig = {
  id: ProviderId;
  type: ProviderType;
  name: string;                          // user-facing display name
  enabled: boolean;
  isBuiltIn: boolean;                    // true for Claude CLI (cannot be deleted)
  apiKey?: string;                       // for BYOK providers (stored in settings)
  baseUrl?: string;                      // custom endpoint for self-hosted / proxied
  models: ModelInfo[];                   // models available through this provider
  defaultModel?: string;                 // preferred model ID from this provider
  capabilities: ProviderCapability[];
};

/** Describes a single model available through a provider. */
export type ModelInfo = {
  id: string;                            // e.g. 'claude-opus-4-20250514', 'gpt-4o'
  label: string;                         // display name
  description: string;
  providerId: ProviderId;                // which provider offers this model
  contextWindow?: number;                // max tokens (informational)
  supportsThinking?: boolean;            // whether extended thinking is available
  supportsToolUse?: boolean;             // whether agent-loop tool use works
};

export type ResolvedModelSelection = {
  requestedModel: string;
  model: string;
  providerId: ProviderId;
  didFallback: boolean;
  reason: 'requested-model-available' | 'active-provider-default' | 'default-provider-default' | 'first-enabled-model';
};

// === Saved Prompts ===

export type SavedPrompt = {
  id: string;                      // nanoid-generated
  name: string;                    // display label shown in the dropdown
  prompt: string;                  // full text inserted into chat input
  agentName: AgentName | null;     // null = works with any agent
  createdAt: string;               // ISO date
};

// === Claude CLI Updates ===

/**
 * Outcome of running `claude update`.
 * - `updated`        — the version changed
 * - `up-to-date`     — the command succeeded and the version did not change
 * - `failed`         — the command failed (e.g. a package-manager install it cannot update)
 * - `busy`           — refused because a Claude CLI process is running
 * - `not-installed`  — `claude --version` did not answer before or after
 */
export type ClaudeCliUpdateStatus = 'updated' | 'up-to-date' | 'failed' | 'busy' | 'not-installed';

export type ClaudeCliUpdateResult = {
  status: ClaudeCliUpdateStatus;
  output: string;                  // combined stdout/stderr of `claude update` (empty when not run)
  versionBefore: string | null;
  versionAfter: string | null;
  manualCommand: string;           // what to run by hand when the in-app update can't
};

/** Whether the weekly "check for Claude CLI updates" offer should be shown now. */
export type ClaudeCliUpdateReminder = {
  due: boolean;
  version: string | null;          // installed version, when due
};

/** Outcome of the on-demand Fable access check. */
export type FableProbeStatus = 'available' | 'unavailable' | 'error';

export type FableProbeResult = {
  status: FableProbeStatus;
  checkedAt: string;   // ISO date of the check
  detail?: string;     // short reason, for `error`
};

// === Settings ===

/** Reading font presets for ProseViewer. 'custom' uses an installed font typed by the user. */
export type ProseFontId = 'fraunces' | 'classic-serif' | 'sans' | 'mono' | 'custom';

export type AppSettings = {
  hasClaudeCli: boolean;   // true if `claude` CLI is detected and authenticated
  hasOllamaCli: boolean;   // true if `ollama` CLI is detected
  hasCodexCli: boolean;    // true if `codex` CLI is detected and authenticated
  model: string;
  /** Secondary model for fast/lightweight passes (e.g. chapter audits). Defaults to Sonnet. */
  secondaryModel: string;
  maxTokens: number;
  enableThinking: boolean;
  thinkingBudget: number;
  overrideThinkingBudget: boolean; // when true, all agents use thinkingBudget instead of per-agent defaults
  autoCollapseThinking: boolean;
  enableNotifications: boolean; // OS notifications when agent calls complete
  theme: 'light' | 'dark' | 'system';
  /** Reading font size (px) for typeset prose views. Ctrl+wheel / Ctrl+= / Ctrl+- / Ctrl+0 adjust it. */
  proseFontSize: number;
  /** Show draft.md source line numbers beside chapter prose (Chapter tab, Manuscript chapter view). */
  showChapterLineNumbers: boolean;
  /** Reading font for typeset prose views: a preset, or 'custom' to use `proseFontCustom`. */
  proseFont: ProseFontId;
  /** Installed font family name used when `proseFont` is 'custom'. */
  proseFontCustom: string;
  initialized: boolean;    // false until onboarding is complete
  authorName: string;      // display name for book covers
  // Multi-provider configuration
  providers: ProviderConfig[];           // all configured providers (persisted)
  activeProviderId: ProviderId;          // which provider is currently selected
  // Guided tour completion tracking
  completedTours: TourId[];             // which tours the user has finished
  // Saved prompt library
  savedPrompts: SavedPrompt[];          // user-saved prompt entries
  // Claude CLI update reminder
  claudeCliUpdateReminder: boolean;     // offer a CLI update check at launch, at most weekly
  lastClaudeCliUpdateCheck: string | null; // ISO date the reminder was last offered (or an update ran)
  // Fable access — checked only on demand from Settings (never at launch)
  lastFableProbe: FableProbeResult | null;
  /** Let Claude CLI agents fetch web pages (WebFetch). WebSearch is unaffected. */
  allowWebFetch: boolean;
};

// === Token Usage ===

export type UsageRecord = {
  conversationId: string;
  inputTokens: number;            // uncached input only
  outputTokens: number;
  thinkingTokens: number;
  cacheReadTokens: number;        // prompt-cache reads (0 when not reported)
  cacheWriteTokens: number;       // prompt-cache writes (0 when not reported)
  costUsd: number | null;         // provider-reported cost; null = not reported
  model: string;
  timestamp: string;
};

/** What a caller supplies to record usage. Cache counts default to 0, cost to null. */
export type NewUsageRecord = Omit<UsageRecord, 'timestamp' | 'cacheReadTokens' | 'cacheWriteTokens' | 'costUsd'> & {
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  costUsd?: number | null;
};

/**
 * One row of token usage grouped by agent, pipeline phase and model.
 * `reportedCostUsd` sums the provider-reported costs. The `unreported*`
 * token counts cover only rows with no reported cost; StatisticsService
 * prices those from MODEL_PRICING.
 */
export type UsageCostBasisRow = {
  agentName: string;
  phase: string;                  // pipeline phase, or 'adhoc'
  model: string;
  reportedCostUsd: number;
  unreportedInputTokens: number;
  unreportedOutputTokens: number;
  unreportedThinkingTokens: number;
  unreportedCacheReadTokens: number;
  unreportedCacheWriteTokens: number;
};

export type UsageSummary = {
  totalInputTokens: number;
  totalOutputTokens: number;
  totalThinkingTokens: number;
  totalCacheReadTokens: number;
  totalCacheWriteTokens: number;
  conversationCount: number;
};

// === Revision Queue ===

/**
 * `interrupted` — the app closed while the session was running or waiting on the author.
 * Restored on load when a conversation exists; `resumeSession` continues it.
 */
export type RevisionSessionStatus = 'pending' | 'running' | 'awaiting-approval' | 'interrupted' | 'approved' | 'rejected' | 'skipped';

/**
 * Author's response to a revision-queue gate.
 * - `approve` / `approve-all` — only valid on a `confirm` gate (ignored on `choice`)
 * - `reply` — send the author's typed text as the next message
 * - `complete` — mark the session done without another agent call
 * - `skip` — tell Verity to skip the current task
 * - `retry` — reset the session for a fresh run
 */
export type ApprovalAction = 'approve' | 'approve-all' | 'reply' | 'complete' | 'skip' | 'retry';

/**
 * What kind of stop Verity made in a revision-queue session.
 * - `confirm` — a yes/no or open stop that a quick reply can answer
 * - `choice` — a question with options; only the author's typed answer can resolve it
 */
export type GateKind = 'confirm' | 'choice';

export type QueueMode = 'manual' | 'auto-approve' | 'auto-skip' | 'selective';

/** Snapshot of a running queue's status — returned by getQueueStatus so the
 *  frontend can re-derive running state after a book switch without caching. */
export type QueueStatus = {
  planId: string | null;
  isRunning: boolean;
  activeSessionId: string | null;
};

export type RevisionSession = {
  id: string;
  index: number;                   // 1-based session order
  title: string;                   // e.g. "Ch 20-26 Thesis Audit"
  chapters: string[];              // chapter slugs referenced
  taskNumbers: number[];           // which project-task numbers this covers
  model: 'opus' | 'sonnet';       // Forge's model assignment
  prompt: string;                  // the full prompt text to send to Verity
  notes: string;                   // Forge's notes (e.g. "Read-only. Produces catalog.")
  status: RevisionSessionStatus;
  conversationId: string | null;   // set when session starts running
  response: string;                // accumulated response text
};

export type RevisionPlanPhase = {
  number: number;
  name: string;
  taskCount: number;
  completedCount: number;
  taskNumbers?: number[];  // task numbers belonging to this phase (used for progress recalculation)
};

export type RevisionPlan = {
  id: string;
  bookSlug: string;
  sessions: RevisionSession[];
  totalTasks: number;
  completedTaskNumbers: number[];  // task numbers already marked [x]
  phases: RevisionPlanPhase[];
  mode: QueueMode;
  createdAt: string;
  verificationConversationId: string | null;
};

export type RevisionQueueEvent =
  | { type: 'session:status'; sessionId: string; status: RevisionSessionStatus; conversationId?: string }
  | { type: 'session:chunk'; sessionId: string; text: string }
  | { type: 'session:thinking'; sessionId: string; text: string }
  | { type: 'session:done'; sessionId: string; taskNumbers: number[] }
  | { type: 'session:gate'; sessionId: string; gateText: string; gateKind: GateKind }
  | { type: 'session:streamEvent'; sessionId: string; event: StreamEvent; conversationId?: string }
  | { type: 'plan:progress'; planId: string; completedTasks: number; totalTasks: number }
  | { type: 'plan:loading-step'; step: string }
  | { type: 'queue:done'; planId: string }
  | { type: 'error'; sessionId: string; message: string };

// === Query Manager ===

export type QueryTargetType = 'agent' | 'publisher' | 'platform';

export type QueryStatus = 'drafting' | 'queried' | 'partial-request' | 'full-request' | 'offer' | 'rejected' | 'withdrawn';

export type QuerySubmissionMethod = 'email' | 'form' | 'query-manager' | 'other';

export type QueryTarget = {
  id: string;
  name: string;
  type: QueryTargetType;
  contact: string;
  method: QuerySubmissionMethod;
  status: QueryStatus;
  queryLetterPath: string | null;
  submittedDate: string | null;
  responseDate: string | null;
  notes: string;
  link: string;
  personalizationNotes: string;
};

export type QueryTracker = {
  bookSlug: string;
  lastUpdated: string;
  targets: QueryTarget[];
};

export type QueryLetter = {
  targetName: string;
  targetSlug: string;
  filePath: string;
  content: string;
  generatedAt: string | null;
};

export type QueryFillableField =
  | 'contact'
  | 'method'
  | 'link'
  | 'personalizationNotes'
  | 'notes';

export type QueryResearchResult = {
  addedTargets: number;
  targetNames: string[];
  conversationId: string;
  /** Set when the run finished abnormally — e.g. the tracker file changed on disk
   *  but no new targets could be parsed from it (format drift). */
  warning?: string;
};

export type QueryFieldFillResult = {
  targetId: string;
  field: QueryFillableField;
  oldValue: string;
  newValue: string;
  conversationId: string;
};

// === Verity Audit ===

export type AuditViolationType =
  | 'editorial-narration'
  | 'flagged-phrase'
  | 'anti-pattern'
  | 'voice-drift'
  | 'continuity-error';

export type AuditViolation = {
  type: AuditViolationType;
  location: string;
  quote: string;
  reason: string;
  pattern?: string;       // for anti-pattern type: which specific pattern
};

export type AuditSeverity = 'clean' | 'minor' | 'moderate' | 'heavy';

export type AuditResult = {
  chapter: string;
  violations: AuditViolation[];
  summary: {
    total: number;
    by_type: Partial<Record<AuditViolationType, number>>;
    severity: AuditSeverity;
  };
};

// === Build ===

export type BuildFormat = 'md' | 'docx' | 'epub';

export type BuildResult = {
  success: boolean;
  formats: { format: BuildFormat; path: string; error?: string }[];
  wordCount: number;
};

// === File System ===

export type FileEntry = {
  name: string;
  path: string;            // relative to book root
  isDirectory: boolean;
  children?: FileEntry[];
  size?: number;           // bytes; files only
};

// === Version Control ===

export type FileVersionSource = 'user' | 'agent' | 'revert';

export type FileVersion = {
  id: number;                // auto-increment PK
  bookSlug: string;
  filePath: string;          // relative to book root (e.g. "source/pitch.md")
  content: string;           // full file content at this version
  contentHash: string;       // SHA-256 hex digest for dedup
  byteSize: number;          // content.length in bytes
  source: FileVersionSource; // who caused this version
  createdAt: string;         // ISO date
};

export type FileVersionSummary = Omit<FileVersion, 'content'>;

/** Per-chapter pending user-edit status, derived from the agent-baseline diff. */
export type ChapterEditStatus = {
  chapterSlug: string;        // e.g. "02-the-notebook"
  filePath: string;           // "chapters/02-the-notebook/draft.md"
  hasUserEdits: boolean;      // disk content differs from latest agent snapshot
  addedLines: number;         // 0 when hasUserEdits is false
  removedLines: number;       // 0 when hasUserEdits is false
  lastUserEditAt: string | null; // ISO date of latest 'user' snapshot, if any
};

export type DiffLineType = 'add' | 'remove' | 'context';

export type DiffLine = {
  type: DiffLineType;
  content: string;           // the text of this line (without +/- prefix)
  oldLineNumber?: number;    // line number in old version (undefined for additions)
  newLineNumber?: number;    // line number in new version (undefined for deletions)
};

export type DiffHunk = {
  oldStart: number;          // starting line in old version
  oldLines: number;          // number of lines from old version
  newStart: number;          // starting line in new version
  newLines: number;          // number of lines from new version
  lines: DiffLine[];
};

export type FileDiff = {
  oldVersion: FileVersionSummary | null;  // null for the first version (everything is "added")
  newVersion: FileVersionSummary;
  hunks: DiffHunk[];
  totalAdditions: number;
  totalDeletions: number;
};

// === IPC ===
// These define the exact shape of data crossing the IPC bridge.
// The preload and handlers both conform to these.

export type SendMessageParams = {
  agentName: AgentName;
  message: string;
  conversationId: string;
  bookSlug: string;
  thinkingBudgetOverride?: number;  // per-message thinking budget (0 = no thinking)
  callId?: string;                  // renderer-generated ID to scope stream events
  /** Label of the quick action the message was prefilled from (#111). */
  actionLabel?: string;
  /** Text the author added after a full-pass action's prompt (#111). */
  authorNote?: string;
};

// === Context Assembly ===

export type AssembledContext = {
  systemPrompt: string;                                    // agent prompt + manifest + guidance
  conversationMessages: { role: MessageRole; content: string }[];
  diagnostics: ContextDiagnostics;
};

export type ContextDiagnostics = {
  filesAvailable: string[];         // files listed in the manifest
  conversationTurnsSent: number;
  conversationTurnsDropped: number;
  manifestTokenEstimate: number;    // how many tokens the manifest section uses
};

// === Motif Ledger ===

export type MotifSystem = {
  id: string;
  name: string;
  description: string;
  components: string[];
  arcTrajectory: string;
};

export type MotifEntry = {
  id: string;
  character: string;
  phrase: string;
  description: string;
  systemId: string | null;
  firstAppearance: string;
  occurrences: string[];
  notes: string;
};

export type StructuralDevice = {
  id: string;
  name: string;
  deviceType: string;
  description: string;
  pattern: string;
  chapters: string[];
  notes: string;
};

export type ForeshadowStatus = 'planted' | 'paid-off' | 'abandoned';

export type ForeshadowEntry = {
  id: string;
  description: string;
  plantedIn: string;
  expectedPayoff: string;
  expectedPayoffIn: string;
  status: ForeshadowStatus;
  notes: string;
};

export type MinorCharacterMotif = {
  id: string;
  character: string;
  motifs: string;
  notes: string;
};

export type FlaggedPhraseCategory = 'retired' | 'limited' | 'crutch' | 'anti-pattern';

export type FlaggedPhrase = {
  id: string;
  phrase: string;
  category: FlaggedPhraseCategory;
  alternatives: string[];
  limit?: number;
  limitChapters?: string[];
  notes: string;
};

export type LedgerAuditRecord = {
  id: string;
  chapterSlug: string;
  auditedAt: string;
  entriesAdded: number;
  entriesUpdated: number;
  notes: string;
};

export type MotifLedger = {
  systems: MotifSystem[];
  entries: MotifEntry[];
  structuralDevices: StructuralDevice[];
  foreshadows: ForeshadowEntry[];
  minorCharacters: MinorCharacterMotif[];
  flaggedPhrases: FlaggedPhrase[];
  auditLog: LedgerAuditRecord[];
};

// === Manuscript Import ===

export type ImportSourceFormat = 'markdown' | 'docx';

export type DetectedChapter = {
  index: number;
  title: string;
  startLine: number;
  endLine: number;
  wordCount: number;
  content: string;
};

export type ImportPreview = {
  sourceFile: string;
  sourceFormat: ImportSourceFormat;
  markdownContent: string;
  chapters: DetectedChapter[];
  totalWordCount: number;
  detectedTitle: string;
  detectedAuthor: string;
  ambiguous: boolean;
};

export type ImportCommitConfig = {
  title: string;
  author: string;
  chapters: DetectedChapter[];
};

export type ImportResult = {
  bookSlug: string;
  title: string;
  chapterCount: number;
  totalWordCount: number;
};

// === Series Import ===

/** A single volume in a series import — wraps an ImportPreview with ordering. */
export type SeriesImportVolume = {
  /** Index in the import order (0-based). */
  index: number;
  /** The manuscript preview for this volume. */
  preview: ImportPreview;
  /** Volume number in the series (1-based). User can reorder. */
  volumeNumber: number;
  /** Whether the user has opted to skip importing this volume. */
  skipped: boolean;
};

/** Result of analyzing multiple files for series import. */
export type SeriesImportPreview = {
  /** Detected or user-provided series name. */
  seriesName: string;
  /** All volumes detected from the selected files. */
  volumes: SeriesImportVolume[];
  /** Total word count across all non-skipped volumes. */
  totalWordCount: number;
  /** Total chapter count across all non-skipped volumes. */
  totalChapterCount: number;
};

/** Configuration for committing a series import. User may have edited titles, reordered, etc. */
export type SeriesImportCommitConfig = {
  /** Series name (new series will be created, or existing slug to add to). */
  seriesName: string;
  /** Existing series slug — if set, volumes are added to this series instead of creating new. */
  existingSeriesSlug: string | null;
  /** Author name applied to all volumes. */
  author: string;
  /** The volumes to import (skipped volumes excluded by caller). */
  volumes: Array<{
    volumeNumber: number;
    title: string;
    chapters: DetectedChapter[];
  }>;
};

/** A volume whose title can't be used (#79): it matches an existing book or another volume. */
export type SeriesImportTitleProblem = {
  volumeNumber: number;
  /** User-facing reason, ending with what to do. */
  message: string;
};

/** Result of committing a series import. */
export type SeriesImportResult = {
  /** The series slug (created or existing). */
  seriesSlug: string;
  /** The series display name. */
  seriesName: string;
  /** Results for each imported volume. */
  volumeResults: ImportResult[];
  /** Total books imported. */
  totalBooks: number;
  /** Total chapters across all books. */
  totalChapters: number;
  /** Total words across all books. */
  totalWordCount: number;
};

// === Data Folder Import (#37) ===

/** One book found in another Novel Engine data folder. */
export type DataFolderBookSummary = {
  /** Folder name in the source `books/` directory. */
  slug: string;
  title: string;
  author: string;
  wordCount: number;
  chapterCount: number;
  conversationCount: number;
  /** Bytes of version history plus message text held in the source DB. */
  historyBytes: number;
  /** A folder with this name already exists in the target `books/`. */
  folderExists: boolean;
  /** Some of this book's conversations already exist in the target DB. */
  alreadyImported: boolean;
};

export type DataFolderPreview = {
  /** The data folder the user picked (absolute). */
  sourcePath: string;
  /** schema_version of the source DB before it was migrated (on a temp copy). */
  sourceSchemaVersion: number;
  books: DataFolderBookSummary[];
  hasAuthorProfile: boolean;
  /** Series directories in the source `series/` folder. */
  seriesSlugs: string[];
};

export type DataFolderBookAction = 'import' | 'rename' | 'skip';

export type DataFolderImportConfig = {
  sourcePath: string;
  books: Array<{
    slug: string;
    action: DataFolderBookAction;
    /** New title when action is 'rename'. The folder name is derived from it. */
    newTitle?: string;
  }>;
  copyAuthorProfile: boolean;
  copySeries: boolean;
};

export type DataFolderImportResult = {
  imported: Array<{ from: string; to: string; title: string; conversations: number; versions: number }>;
  skipped: Array<{ slug: string; reason: string }>;
  warnings: string[];
};

/** Row counts merged by IDatabaseService.importBookHistory. */
export type BookHistoryCounts = {
  conversations: number;
  messages: number;
  tokenUsage: number;
  fileVersions: number;
  wordCountSnapshots: number;
};

/**
 * What importBookHistory inserted, so a failed install can undo it.
 * Integer-id rows are identified by the first id assigned during the merge.
 */
export type BookHistoryImportReceipt = {
  targetSlug: string;
  conversationIds: string[];
  firstFileVersionId: number;
  firstWordCountSnapshotId: number;
  counts: BookHistoryCounts;
};

// === Source Document Generation ===

export type SourceGenerationStep = {
  index: number;
  label: string;
  agentName: AgentName;
  status: 'pending' | 'running' | 'done' | 'error';
  error?: string;
};

export type SourceGenerationEvent =
  | { type: 'started'; steps: SourceGenerationStep[] }
  | { type: 'step-started'; index: number }
  | { type: 'step-done'; index: number }
  | { type: 'step-error'; index: number; message: string }
  | { type: 'done' }
  | { type: 'error'; message: string };

// === Guided Tour ===

export type TourId = 'welcome' | 'first-book' | 'pipeline-intro';

export type TourStepPlacement = 'top' | 'bottom' | 'left' | 'right';

export type TourStep = {
  /** Unique step identifier within the tour. */
  id: string;
  /** CSS selector to anchor to (e.g. '[data-tour="sidebar-pipeline"]'). */
  targetSelector: string;
  /** Main heading for the popover. */
  title: string;
  /** Explanation text — 1-3 sentences. */
  body: string;
  /** Preferred popover placement relative to the target. */
  placement: TourStepPlacement;
  /** If set, navigate to this view before highlighting the target. */
  requiredView?: string;
};

export type TourState = {
  /** Which tours the user has completed. Persisted to settings. */
  completedTours: TourId[];
};

// === Find & Replace ===

/**
 * Options controlling matching behaviour for a find-replace operation.
 */
export type FindReplaceOptions = {
  caseSensitive: boolean;
  useRegex: boolean;
};

/**
 * One occurrence of the search term within a file.
 * Line numbers are 1-based. Column offsets are 0-based within lineText.
 */
export type FindReplaceMatchLocation = {
  lineNumber: number;
  lineText: string;   // the full line containing the match
  matchStart: number; // 0-based column of match start within lineText
  matchEnd: number;   // 0-based column of match end (exclusive) within lineText
};

/**
 * Per-file summary returned by the preview call.
 * `matches` is capped at 20 entries for UI display; `matchCount` is the
 * exact total (may be higher than matches.length).
 */
export type FindReplacePreviewItem = {
  filePath: string;                    // relative to book root, e.g. "chapters/01-foo/draft.md"
  matchCount: number;
  matches: FindReplaceMatchLocation[]; // up to 20 sample locations
};

/**
 * Full result of a preview scan across all chapter drafts.
 */
export type FindReplacePreviewResult = {
  items: FindReplacePreviewItem[];
  totalMatchCount: number;
  searchTerm: string;
  options: FindReplaceOptions;
};

/**
 * Summary returned after applying replacements.
 */
export type FindReplaceApplyResult = {
  filesChanged: number;
  totalReplacements: number;
  details: { filePath: string; replacements: number }[];
};

// === Manuscript Assembly ===

export type ManuscriptAssembly = {
  /** Full markdown — all chapters concatenated in order with chapter headings. */
  content: string;
  chapterCount: number;
  wordCount: number;
  chapters: { slug: string; title: string; wordCount: number }[];
};

// === Book Overview Dashboard ===

export type RecentFile = {
  path: string;
  modifiedAt: string;
  wordCount: number;
};

export type RevisionTaskItem = {
  text: string;
  isCompleted: boolean;
  taskNumber: number;
};

export type BookDashboardData = {
  bookSlug: string;
  pipeline: {
    currentPhase: PipelinePhase | null;
    completedCount: number;
    totalCount: number;
  };
  wordCount: {
    current: number;
    target: number | null;
    perChapter: { slug: string; wordCount: number }[];
  };
  lastInteraction: {
    agentName: AgentName;
    timestamp: string;
    conversationTitle: string;
  } | null;
  revisionTasks: {
    total: number;
    completed: number;
    items: RevisionTaskItem[];
  };
  recentFiles: RecentFile[];
  daysInProgress: number;
  bookTitle: string;
  bookStatus: BookStatus;
};

// === Writing Statistics ===

export type UsageTimePoint = {
  date: string;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
};

export type AgentUsageBreakdown = {
  agentName: string;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  conversationCount: number;
  estimatedCost: number;
};

export type PhaseUsageBreakdown = {
  phase: string;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  conversationCount: number;
  estimatedCost: number;
};

export type WordCountSnapshot = {
  bookSlug: string;
  wordCount: number;
  chapterCount: number;
  recordedAt: string;
};

export type BookStatistics = {
  usageOverTime: UsageTimePoint[];
  perAgent: AgentUsageBreakdown[];
  perPhase: PhaseUsageBreakdown[];
  wordCountHistory: WordCountSnapshot[];
  totalCostEstimate: number;
  wordsPerChapter: { slug: string; wordCount: number }[];
  totalTokens: {
    input: number;                // uncached input
    output: number;
    thinking: number;
    cacheRead: number;
    cacheWrite: number;
  };
  conversationCount: number;
};

// === Data folder (#39) ===

/** Where the active data folder came from, in priority order. */
export type DataFolderSource = 'flag' | 'env' | 'pointer' | 'default';

/** What a candidate data folder already contains. */
export type DataFolderKind = 'empty' | 'novel-engine' | 'other';

export type DataFolderInfo = {
  /** Absolute path of the folder in use this session. */
  current: string;
  /** Electron's default userData path, where the pointer file lives. */
  defaultDir: string;
  source: DataFolderSource;
};

/** Result of syncing bundled agent prompts into custom-agents/ at startup. */
export type PromptSyncResult = {
  /** Prompts replaced with the bundled version this launch. */
  updated: string[];
  /** Prompts the user edited; bundled changes are not applied to them. */
  edited: string[];
};

/** `agents:promptSync` payload: the sync result plus where the prompts live. */
export type PromptSyncStatus = PromptSyncResult & { agentsDir: string };

// === Chapter job (#73) ===

/** `idle` = no job has run for the book since the server started. */
export type ChapterJobState = 'idle' | 'running' | 'done' | 'failed' | 'stopped';

export type ChapterJobStep = 'drafting' | 'auditing' | 'fixing' | 'motif-audit';

/** How a finished job ended: a chapter was drafted, or Verity says every outlined chapter has one. */
export type ChapterJobOutcome = 'drafted' | 'book-complete';

/**
 * One "Draft next chapter" job for a book: draft, audit, fix when the audit
 * is moderate or heavy, and a motif audit every third chapter. It runs on the
 * server, so it finishes if the page closes. The last status for each book is
 * kept in memory until the next job for that book starts.
 */
export type ChapterJobStatus = {
  bookSlug: string;
  state: ChapterJobState;
  /** What the job is doing now. Null unless running. */
  step: ChapterJobStep | null;
  /** Human-readable label for `step`. Null unless running. */
  stageLabel: string | null;
  /** Verity's first-draft conversation for the book, once found or created. */
  conversationId: string | null;
  /** The chapter that was drafted. Null until it exists. */
  chapterSlug: string | null;
  /** Set when `state` is `done`. */
  outcome: ChapterJobOutcome | null;
  /** The audit's severity, once the audit ran. */
  auditSeverity: AuditSeverity | null;
  /** True once the fix pass ran. */
  fixed: boolean;
  /** True once the periodic motif audit ran. */
  motifAuditRan: boolean;
  /** Steps that were skipped or failed without stopping the job. */
  warnings: string[];
  /** Why the job failed. Null unless `state` is `failed`. */
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
};
