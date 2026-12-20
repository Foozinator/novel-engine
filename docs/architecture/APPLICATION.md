# Application — Services & Orchestration

> Last updated: 2026-12-15 (#244)

Everything in `src/application/`. Business logic that orchestrates infrastructure through injected interfaces.

---

## Services

### ChatService

File: `src/application/ChatService.ts`

Dependencies: `ISettingsService`, `IAgentService`, `IDatabaseService`, `IProviderRegistry`, `IFileSystemService`, `IChapterValidator`, `IPitchRoomService`, `IHotTakeService`, `IAdhocRevisionService`, `StreamManager`, `ISeriesService`

Clean router (403 lines). Delegates special-purpose flows to sub-services. Only the default pipeline flow (context assembly + CLI call) remains inline. Uses `resolveThinkingBudget()` for CLI call configuration.

| Method | What It Does |
|--------|-------------|
| `createConversation(params)` | Creates a conversation record in the database |
| `getConversations(bookSlug)` | Lists conversations for a book |
| `getMessages(conversationId)` | Retrieves message history |
| `sendMessage(params)` | Assembles context → spawns CLI stream → saves messages → emits events. Returns `{ changedFiles: string[] }`. |
| `abortStream(conversationId)` | Kills the active CLI process for a conversation |
| `isCliIdle(bookSlug?)` | Checks if any CLI processes are running (optionally scoped to a book) |
| `getActiveStream()` | Returns `ActiveStreamInfo` for the current stream (refresh recovery) |
| `getActiveStreamForBook(bookSlug)` | Returns active stream scoped to a specific book |
| `getLastDiagnostics(conversationId?)` | Context assembly diagnostics from `diagnosticsMap` (per-conversation, max 20 entries, LRU pruning). Falls back to most recent entry when no `conversationId` given. |
| `recoverOrphanedSessions()` | Startup recovery — marks interrupted sessions |
| `getRecoveredOrphans()` | Returns sessions marked as interrupted |
| ~~`auditChapter`~~ | *Moved to AuditService (ARCH-05)* |
| ~~`fixChapter`~~ | *Moved to AuditService (ARCH-05)* |
| ~~`runMotifAudit`~~ | *Moved to AuditService (ARCH-05)* |

**Flow (sendMessage):**
1. Load agent (with phase-specific composite prompt for Verity)
2. Load settings (model, thinking budget)
3. Build context via `ContextBuilder`
4. Save user message to database
5. Resolve stale model/provider settings through `IProviderRegistry.resolveModelSelection()`
6. Spawn CLI stream via `IProviderRegistry.sendMessage` using the effective model
7. Forward stream events to `onEvent` callback
8. On `done`: save assistant message, record usage under the effective model, run chapter validation, and decide whether pipeline post-stream extraction is needed (see below)
9. On `error`: emit error event (and try the same extraction on the partial buffer)

**Pipeline file fallback:** `ChatService.extractResponseToFiles()` writes the reply text into the phase's `PHASE_OUTPUT_FILES`. It runs on `done` or on a non-empty `error` buffer only when all of these hold:
- The conversation is a pipeline conversation and the phase has output files.
- The provider is not Claude CLI. Its agent loop is reliable, so a text-only reply is conversation (questions, Phase 0 decisions), not a document.
- The turn emitted no `toolUse` event of any kind. `sendMessage()` wraps `onEvent` to track this. It replaces the old `done.filesTouched` check, which counted only Write/Edit and missed changes made by other tools.
- None of the phase's output files has content yet. A partly populated set (e.g. Forge with `project-tasks.md` written and `revision-prompts.md` held back) is skipped entirely.
- The phase's `PHASE_OUTPUT_CONTENT_MARKERS` regex matches, if it has one (`query-agents`).

A write emits `filesChanged` plus a `warning` event ("Auto-saved the agent's reply to … Check it before advancing.") instead of a `status` line.

**Special modes** (prompt templates loaded at runtime via `AgentService.loadRaw()`):
- `voice-setup`: Appends `VOICE-SETUP.md` to Verity's prompt
- `author-profile`: Appends `AUTHOR-PROFILE.md` to Spark's prompt (with path substitution)
- `pitch-room`: *Delegated to PitchRoomService (ARCH-06)*
- `hot-take`: *Delegated to HotTakeService (ARCH-07)*
- `adhoc-revision`: *Delegated to AdhocRevisionService (ARCH-08)*

### HotTakeService

File: `src/application/HotTakeService.ts`

Dependencies: `IAgentService`, `IProviderRegistry`, `IDatabaseService`, `IFileSystemService`, `StreamManager`

Implements: `IHotTakeService`

Handles Ghostlight "hot take" conversations. Always uses Opus (`HOT_TAKE_MODEL`). Cold-reads the full manuscript and delivers a gut reaction. No files written. Builds its own system prompt (Ghostlight prompt + `HOT-TAKE.md` + chapter list) without `ContextBuilder`, so it never gets the series bible.

| Method | What It Does |
|--------|-------------|
| `handleMessage(params)` | Builds chapter listing, loads HOT-TAKE.md instructions, streams via Ghostlight with `trackFilesChanged: false` |

### AdhocRevisionService

File: `src/application/AdhocRevisionService.ts`

Dependencies: `IAgentService`, `IAuditService`, `IProviderRegistry`, `IDatabaseService`, `IFileSystemService`, `StreamManager`

Implements: `IAdhocRevisionService`

Handles ad hoc revision conversations with Forge. Runs a motif audit pre-step, then Forge reads the manuscript and generates project-tasks.md and revision-prompts.md.

| Method | What It Does |
|--------|-------------|
| `handleMessage(params)` | Runs motif audit (non-fatal), builds project manifest, loads ADHOC-REVISION.md, streams via Forge |

### PitchRoomService

File: `src/application/PitchRoomService.ts`

Dependencies: `IAgentService`, `IProviderRegistry`, `IDatabaseService`, `IFileSystemService`, `StreamManager`

Implements: `IPitchRoomService`

Handles pitch-room conversations with the Spark agent. Unique concerns: custom working directory, author profile loading, books path injection for scaffolding.

| Method | What It Does |
|--------|-------------|
| `handleMessage(params)` | Loads author profile, builds Pitch Room prompt with `{{BOOKS_PATH}}` replacement, creates draft directory, streams via Spark agent |

### AuditService

File: `src/application/AuditService.ts`

Dependencies: `ISettingsService`, `IAgentService`, `IProviderRegistry`, `IDatabaseService`, `IFileSystemService`, `IUsageService`

Implements: `IAuditService`

Owns the chapter audit/fix subsystem — three cohesive operations that were extracted from ChatService.

| Method | What It Does |
|--------|-------------|
| `auditChapter(params)` | Runs Verity audit agent on a single chapter draft. Returns parsed `AuditResult` or null. Uses `AppSettings.secondaryModel` when registered; falls back to primary model resolved via `resolveModelSelection(appSettings.model, appSettings.activeProviderId)`. |
| `fixChapter(params)` | Runs Verity fix pass using audit findings. Edits draft in-place. Resolves model via `resolveModelSelection(appSettings.model, appSettings.activeProviderId)` to honor the active provider. |
| `runMotifAudit(params)` | Runs Lumen's phrase/motif audit (Lens 8) across the full manuscript. Updates motif-ledger.json flaggedPhrases. Resolves model via `resolveModelSelection` in both single-call (Claude CLI) and multi-call sipping modes. |

**Audit flow:**
1. Read chapter draft + voice profile + motif ledger (non-fatal if missing)
2. Load auditor prompt via `agents.loadRaw(VERITY_AUDIT_AGENT_FILE)`
3. Resolve secondary model through `IProviderRegistry`; fall back to primary model resolved via `resolveModelSelection(model, activeProviderId)`
4. Spawn provider stream with 120s timeout
5. Parse JSON response → `AuditResult`

**Fix flow:**
1. Load Verity core prompt + VERITY-FIX.md template + audit JSON
2. Resolve model via `resolveModelSelection(appSettings.model, appSettings.activeProviderId)` — honors active provider, emits `warning` on fallback
3. Spawn provider stream with 5min timeout
4. Verity edits the draft file in-place

### StreamManager

File: `src/application/StreamManager.ts`

Dependencies: `IDatabaseService`, `IUsageService`

Owns the `activeStreams` map and the repetitive stream lifecycle pattern used by every CLI agent call. Every stream handler in the app should use `startStream()` instead of manually managing buffers, active stream entries, and done/error cleanup.

| Method | What It Does |
|--------|-------------|
| `startStream(params, options?)` | Registers active stream, returns `{ onEvent, getResponseBuffer, getThinkingBuffer, getChangedFiles }` — caller passes `onEvent` to `claude.sendMessage()`. Changed files tracked per-stream via closure (no singleton). |
| `getActiveStream()` | Returns info about any active CLI stream, or null |
| `getActiveStreamForBook(bookSlug)` | Returns active stream for a specific book, or null |
| `cleanupAbortedStream(conversationId)` | Returns partial state for abort handling, removes active stream |
| `cleanupErroredStream(conversationId, sessionId)` | Ends session as idle, removes active stream |

`toolUse`, `filesSupplied` and `readsUnreported` events are folded into a `RunToolReport` with `addEventToReport()`, saved with the assistant message on `done` (and on abort). `RevisionQueueService`, `AuditService` and `SourceGenerationService` do the same for their own calls. `ChatService.deepDive()` and `AuditService.auditChapter()` record the book files they paste into the prompt as supplied. The author profile and user guide are not recorded. A run that ends in `error` saves no message, so no report.

**Stream lifecycle (handled by `startStream` callback):**
1. Register active stream in Map
2. Emit `callStart` event
3. Accumulate `textDelta` / `thinkingDelta` into buffers
4. Track `progressStage` and `toolDuration` on active stream
5. On `done`: save assistant message, record usage (against `done.model` when the provider reported a resolved model, else the requested model), end session, delete active stream, call optional `onDone` hook
6. On `error`: end session as idle, delete active stream
7. Forward all events to caller's `onEvent`

### resolveThinkingBudget

File: `src/application/thinkingBudget.ts`

Pure function. Resolves the effective thinking budget for a CLI call with priority: per-message override → global override (settings) → per-agent default → undefined (disabled).

### ContextBuilder

File: `src/application/ContextBuilder.ts`

Dependencies: `ISettingsService`, `IAgentService`, `IDatabaseService`, `IFileSystemService`

| Method | What It Does |
|--------|-------------|
| `buildContext(params)` | Assembles `AssembledContext` with system prompt, conversation messages, and diagnostics |

**Context assembly strategy:**
1. Load the agent's system prompt
2. Build project manifest (file listing with token estimates)
3. Apply `AGENT_READ_GUIDANCE` to determine which files to include
4. Series bible: only for agents that want it (`ContextBuilder.wantsSeriesBible(agentName)`, private): a creative agent whose guidance lists `series-bible.md`, or an agent without guidance (Wrangler, Helper). Ghostlight's guidance doesn't list it, so `seriesBiblePath` is dropped for Ghostlight and its prompt carries neither the path nor the Series Context block (#61). For the rest, replace the `series-bible.md` placeholder with the absolute path in the guidance (when the book is in a series)
5. Author profile: when the caller passes `authorProfileContent` and the agent's guidance asks for the profile (`ContextBuilder.wantsAuthorProfile(agentName)` — Spark, Verity, Quill), inline it as `## Author Profile` (capped at `AUTHOR_PROFILE_MAX_WORDS` = 4000) and list it in the guidance as "included below". Empty content drops it from the guidance; undefined content keeps the absolute-path substitution. `ChatService` reads the file with `readAuthorProfile()` (`src/application/context/readAuthorProfile.ts`)
6. Add "Series Context" block to system prompt with bible path (when the book is in a series and step 4 kept the path)
7. Append manifest section to system prompt showing available files
8. Append `## File Writing` then `## Tool Use` (batch independent calls in one turn, read files whole and once, make all Edits to one file in one turn, no scripts)
9. Compact conversation history using `TURN_BUDGET_THRESHOLDS`:
   - **Generous** (>40% free): keep all turns, strip old thinking blocks
   - **Moderate** (20-40%): keep last 8 turns, prepend summary
   - **Tight** (10-20%): keep last 4 turns, prepend summary
   - **Critical** (<10%): keep last 2 turns + brief recap
10. Return assembled context with diagnostics

### ChapterValidator

File: `src/application/ChapterValidator.ts`

Dependencies: `booksDir: string` (constructor)

| Method | What It Does |
|--------|-------------|
| `validateAndCorrect(bookSlug)` | Scans chapters directory, detects misplaced files, moves them to correct structure |

Runs after every CLI interaction to fix agent file placement errors.

### PipelineService

File: `src/application/PipelineService.ts`

Dependencies: `IFileSystemService`

| Method | What It Does |
|--------|-------------|
| `detectPhases(bookSlug)` | Checks file existence → returns all 15 phases with statuses |
| `getActivePhase(bookSlug)` | Returns the first phase that is not 'complete' |
| `getAgentForPhase(phaseId)` | Looks up agent from `PIPELINE_PHASES` |
| `markPhaseComplete(bookSlug, phaseId)` | Advances book status for status-dependent phases |
| `confirmPhaseAdvancement(bookSlug, phaseId)` | Transitions 'pending-completion' → 'complete' via `pipeline-state.json` |
| `completeRevision(bookSlug)` | Copies reader-report.md (required), dev-report.md and the plan (project-tasks.md + revision-prompts.md) to their next free archive version (`archives.ts`), then confirms `revision`. Unchanged files get no new archive. |
| `revertPhase(bookSlug, phaseId)` | Removes phase + all subsequent from confirmed list, rolls back book status. Never deletes archives. |

**Phase detection:**
- File-existence phases: check if the gating file exists
- Status-dependent phases (`first-draft`, `mechanical-fixes`): check book status in `about.json`
- Archive-dependent phases compare against the **newest** archive (`latestArchive` / `latestPlanArchive`):
  - `revision-plan-1`: live plan pair exists, or any plan archive exists (a Forge run moves the live plan aside first)
  - `revision`: a reader-report archive exists
  - `second-read` / `second-assessment`: live report's word count differs from its newest archive
  - `revision-plan-2`: live plan, audit report and a plan archive exist; the live task list and prompts differ from the newest archived plan (a missing prompts archive at that version is not required)
- `pending-completion`: detection files exist but not yet confirmed in `pipeline-state.json`
- An unreadable `pipeline-state.json` confirms nothing and is not rewritten (#87)
- `ACTION_GATED` (`revision`): never `pending-completion`. Until Complete Revision confirms it, it stays `active`, because earlier archives stay on disk.
- Confirmed phases stored in `{bookDir}/pipeline-state.json`
- Done stubs for `second-read`, `second-assessment` and `revision-plan-2` write a `-v1` archive stub only when no archive exists.

**Revert side-effects:**
- `first-draft`: reverts book status to 'first-draft'
- `mechanical-fixes`: reverts book status to 'copy-edit'
- Archives are never deleted (#81).

### archives (versioned output archives)

File: `src/application/archives.ts` — functions over `IFileSystemService`, used by `PipelineService`, `MultiCallOrchestrator` and `RevisionQueueService` (#81).

An archive sits next to its live file with a version suffix: `source/reader-report.md` → `source/reader-report-v3.md`, `source/session-handoffs/` → `source/session-handoffs-v3/`. New archives take the next free number. Nothing overwrites or deletes an archive.

| Export | What It Does |
|--------|-------------|
| `PLAN_FILES`, `SESSION_HANDOFFS_DIR`, `READER_REPORT`, `DEV_REPORT` | Paths |
| `archivePath(livePath, version)` | Builds the `-vN` path |
| `archiveVersions(fs, slug, livePath)` | Versions on disk, ascending (from `listDirectory`) |
| `latestArchive(fs, slug, livePath)` | Newest archive path or null |
| `latestPlanArchive(fs, slug)` | `{ version, tasks, prompts }` for the newest version across both plan files |
| `archiveGroup(fs, slug, paths, 'copy' \| 'move')` | Archives the existing live files under one shared version. If each already matches its newest archive, writes nothing (`move` then only removes the live files). Returns `{ version, created }` or null. |
| `archivePlan(fs, slug, mode)` | `archiveGroup(PLAN_FILES)`; a `move` also renames a non-empty `session-handoffs/` to `session-handoffs-vN/` |

### runLog (run log format, #87)

File: `src/application/runLog.ts` — pure functions over the text of `pipeline-log.jsonl`.

One JSON event per line (`RunEvent`), appended only. Reading never fails. A line is dropped and listed in `RunLog.issues` (1-based line, reason) when it:
- doesn't parse (a torn write);
- doesn't match its event's shape: format version, sequence, run and pass IDs, known phase types, pass kinds, origins, agents and legacy phase IDs, sha256 hashes, in-book paths without `.`/`..` segments, `archived.to` that is a `-vN` version of `path`, safe draft chapter names, bounded text;
- has a sequence number that doesn't increase;
- refers to a run the current epoch doesn't know, reuses a run ID from any epoch, or makes an illegal transition;
- names outputs or baseline paths its run's type doesn't write, or a draft number that doesn't follow the last.

| Export | What It Does |
|--------|-------------|
| `parseRunLog(raw, bookSlug)` | Validates and folds into `RunLog`. A `migrated` event starts a new epoch: earlier runs leave the plan but keep their IDs reserved |
| `currentRun(log)` | First planned or active run in plan order (proposed and declined runs don't count) |
| `projectStatuses(log, currentIsReady)` | Legacy view: complete before the current run, pending-completion or active at it, locked after |
| `stampEvents(bodies, lastSeq, at)` | Adds `v`, `seq` and `at` |
| `reopenEvents(log, runIds)` | `reopened` for each listed run that is done or skipped |
| `sha256Text`, `countWords`, `runId(n)`, `passId(n)`, `emptyRunLog()` | Helpers |

Transitions: planned → active (`started`) → done; planned or active → done (a migrated phase, Mark done) or skipped; proposed → planned (`approved`) or declined; active → planned (`deferred`); done or skipped → active (`reopened`). Reopening clears a null baseline, so a reopened action-gated run waits for its action again.

### RunLogService (#87)

File: `src/application/RunLogService.ts`

Dependencies: `IFileSystemService`. Implements `IRunLogService`.

| Method | What It Does |
|--------|-------------|
| `load(bookSlug)` | Reads and folds the log |
| `update(bookSlug, plan)` | Per-book queue: read, fold, `plan(log)`, stamp, fold again to check, then `fs.appendFile`. New events that would be dropped throw and nothing is written. After a torn last line the append starts on a new line |
| `migrate(bookSlug, legacy)` | Up to date when the log has an epoch and its `legacySha` matches pipeline-state.json. Otherwise appends `migrated` (legacy file hash, parsed confirmed phases or `readable: false`, the legacy view, batch size), one `planned` per `LEGACY_PHASE_SLOTS` entry, then complete → `done` (attributed outputs), pending-completion → `started` with a null baseline, active → `started` with today's hashes. Run and pass numbers continue after earlier epochs |
| `legacyStateHash(bookSlug)` | sha256 of pipeline-state.json or null |
| `isReady(bookSlug, run)` | No word-count comparisons: outputs exist with `minWords` and differ from the baseline (no baseline: they count as new). Action gate: a null baseline, or for Draft and Mechanical Fixes the book status has moved on |
| `projectLegacy(bookSlug, log)` | `projectStatuses` with `isReady` of the current run |
| `doneEvents(bookSlug, log, runId)` | `done` with today's outputs, then `started` for the next planned run with today's hashes |
| `skipEvents(bookSlug, log, runId, reason)` | `skipped`, then `started` for the next planned run. Writes no file |

**Output attribution at migration:** per output path, the versions are its `-vN` archives (oldest first) then the live file, with repeats collapsed. Walking that path's legacy phases from the last back, each complete or pending phase takes the newest version left; complete ones record it. An active phase keeps a live file that differs from the newest archive. Leftovers (abandoned attempts) stay on disk, unattributed.

**Migration writes only the log.** pipeline-state.json, about.json, reports and archives stay byte for byte, so an older build opens the book where it was. Deleting the log undoes the migration.

### Run ids and archives (#87, PR 3)

- `ChatService.setRunLog(runLog)` (composition root) gives a new pipeline conversation the `runId` of the run for its phase (a failed lookup is logged and ignored), and the orchestrator a recorder for its archives.
- A pipeline send with a `runId` runs `archiveBeforeRun` (`src/application/runArchive.ts`) before the agent works: if a live output of the run's type (at least the type's `minWords`) matches an output some run recorded, or is unchanged since this run started, `archiveGroup(…, 'copy')` keeps it as the next `-vN` and `recordArchives` appends an `archived` event (path, `to`, sha256). Copies only, so a question to Forge never removes the live plan. So an author's edit made before the run started is kept; the agent's own writing is left alone. Build and agentless runs are skipped. The multi-call branch archives as before (Forge's plan moves) and records the same events.
- `MultiCallRunRecord.runId`: a record of another run is not resumed.
- `RunLogService.listRuns` feeds the Reports tab through `pipeline:runs`.

### DraftService (#87, PR 5: draft snapshots)

File: `src/application/DraftService.ts`

Dependencies: `IFileSystemService`, `IRunLogService`, `IVersionService.snapshotFile`, guards (`isBusy`, `staysInBook`). Implements `IDraftService`.

**Layout.** `drafts/draft-NN/`: flat `<chapter>.md` (so `chapters/*/draft.md` patterns never match), `notes/<chapter>.md`, `source/scene-outline.md`, `source/story-bible.md`, `draft.json`. Every chapter folder with a `draft.md` is included, front and back matter too. The log's `snapshot` event holds each chapter's hash and word count; folders are derived from the number.

**When.** `LogPipelineService` calls `ensureRunDraft` after any action that leaves an active run (so a revision, mechanical-fixes or draft run gets one as it starts). `ChatService` (Revision and Mechanical Fixes conversations) and `RevisionQueueService` (each session start, from the queue's plan run) call `ensureDraftForRewriteFrom`, which covers migrated runs already under way and sessions run before the plan is confirmed. `ManuscriptImportService.commit` calls `take`. Migration takes none, so an older build sees no new files at that point. A `drafted` event ties the draft to the run; `deferred` and `reopened` clear it.

**No new draft** when the newest draft's folder holds exactly the same files, compared on disk. Without body-chapter text, none. Numbering continues past any `drafts/draft-*` folder, so an earlier log's drafts are not overwritten.

**Restore.** Refused while an agent works on the book. Checks every chapter copy against the log's hash and every target path with `staysInBook` before writing. Saves the current text as a draft and appends its event before the first write. Writes changed chapters (version history before and after), writes `notes.md` only where there is none, and removes `draft.md` of chapters not in the draft (and the folder when empty). Failures in the automatic calls are logged and never block the step or the message.

### LogPipelineService (#87, PR 2: the pipeline on the log)

File: `src/application/LogPipelineService.ts`

Dependencies: `IPipelineService` (the legacy `PipelineService`), `IRunLogService`, a report callback, optional `IDraftService.ensureRunDraft`. Implements `IPipelineService`.

| Method | What It Does |
|--------|-------------|
| `openBook(bookSlug)` | Marks the book opened; its next call migrates it. Called by the composition root for the active book at startup and on every active-book change |
| `detectPhases(bookSlug)` | A book with no log that wasn't opened goes straight to `PipelineService`. Otherwise: migrate when the log is missing or its `legacySha` doesn't match pipeline-state.json (a new epoch: an older build was used); report dropped lines; return the 15 `PIPELINE_PHASES` rows with status from `projectLegacy` (`locked` for a phase with no run). A log error is reported and the call falls back to `PipelineService` |
| `confirmPhaseAdvancement` | The run must be current and `isReady`, else it throws. Then `PipelineService` confirms (pipeline-state.json) and the log gets `doneEvents` |
| `markPhaseComplete` | The run must be the current one (throws otherwise). `revision` → `completeRevision`. `first-draft` and `mechanical-fixes` → `PipelineService` moves book status, then `done`. Others: if ready, `done`; if not, `skipped` with a reason. The state file is confirmed through `PipelineService`; no placeholder file is written |
| `completeRevision` | `PipelineService` archives and confirms, then `done` for the `revision` run |
| `revertPhase` | `PipelineService` reverts, then `reopened` for the phase's run and every later done or skipped run |
| `getActivePhase` | First active or pending row of `detectPhases` |
| `getAgentForPhase` | `PipelineService` |

Every action first brings the log up to date, then appends its events plus a `legacy-synced` with the new state-file hash in one write. Reports (`PipelineLogReport`: migrated, remigrated, issues, error) repeat only when they change; a cleared error is reported again if it returns. The composition root writes them to the console and `{userData}/logs/run-log.jsonl`.

**Skips survive a new migration.** A skip leaves no file, so the old rules would call the phase unfinished. When an older build changes pipeline-state.json, the new epoch is built with `detectPhases(bookSlug, skipped)` (the phases skipped in the current epoch count as having their files; the state file must still confirm them) and `migrate(…, skipped)` records them as `skipped` with their reason and no outputs.

**Unreadable pipeline-state.json:** `PipelineService` no longer treats it as missing. It confirms nothing and leaves the file alone; the migration records `readable: false` and a notice. A confirm writes a fresh file.

**Known differences from the old pipeline:**
- A new report with the same word count as the one it replaces counts as new work (#87).
- After a revert past several phases, leftover work counts differently: a book reverted before migration has later runs start fresh; a reopened read keeps its report even after Complete Revision archived it.
- Done on a phase with no new output records a skip. The old pipeline wrote a stub file that later agents read as the report.

**Passes (#87, PR 4).** `getPlan`, `addPass`, `approveRun` and `declineRun` run through `runPlan.ts` (`planView`, `addPassEvents`). `addPass` inserts a pass's runs before the current run and leaves everything before it alone; a started current run is `deferred` and the pass's first run starts. A phase ID resolves to the current run when that run has no legacy phase and its type's alias (`PHASE_TYPE_ALIAS`) is the ID, so the spine's actions and starters work on added runs. Confirm, Done and Complete Revision on an added run write the log only; Done on an added action-gate run (revision, mechanical fixes) records `done`, not a skip. `projectStatuses` shows the current added run on its alias row. `RunLogService.runContext` builds the "This run" block (`runContextText`): an assessment lists every done reader report since the last assessment, a plan lists the latest assessment and reports since the last plan, a revision lists its plan, a read says to read cold. `ChatService` adds it to the system prompt through `ContextBuilder`'s `runContextSection`.

### BuildService

File: `src/application/BuildService.ts`

Dependencies: `IFileSystemService`, `pandocPath: string`, `booksDir: string`

| Method | What It Does |
|--------|-------------|
| `build(bookSlug, onProgress)` | Concatenates chapters → writes output.md → runs Pandoc for DOCX/EPUB |
| `isPandocAvailable()` | Checks if Pandoc binary exists and is executable |

**Build flow:**
1. Read all chapters in order from `chapters/` directory
2. Concatenate into `dist/output.md` with chapter headings
3. Run Pandoc for DOCX and EPUB, each with `--metadata=identifier:urn:uuid:<about.json id>` (`ensureBookId`, saved on the first build, #125). The assembled markdown has no title page of its own: it starts with a YAML block (title, author, lang, identifier, JSON-quoted) and Pandoc builds the one title page
4. Report progress via callback
5. Return `BuildResult` with paths and any errors

### syncBooks (function)

File: `src/application/syncBooks.ts`. `syncBooks(fs, db)` runs `fs.ensureBookIds`, lists live and archived books, then `db.syncBooks`. Called at startup (`composition.ts`) and after `books:create` (#148). Returns orphan folders.

**Pandoc runs** (`src/application/build/pandocRun.ts`):
- If the output path is a symbolic link, BuildService removes the link first, so the export replaces it and never writes through it.
- `--sandbox` and a minimal environment (`pandocEnv()`). Local paths and URLs in the manuscript aren't fetched.
- The EPUB cover is also passed as `--reference-doc`, which lets the sandbox read it; the EPUB writer ignores that option.
- The sandbox has no clock, so `stampExportDate()` rewrites the 1970 timestamps through `editZipTextEntry()` (`build/zipEntries.ts`). The EPUB identifier is the book's own `urn:uuid:<about.json id>` (#125), passed by BuildService.
- `--sandbox` needs a Pandoc with embedded data files, as the bundled builds are.

### ClaudeCliUpdateService

File: `src/application/ClaudeCliUpdateService.ts`

Dependencies: `ISettingsService`, `IClaudeCliUpdater`, optional clock (`now`)

| Method | What It Does |
|--------|-------------|
| `checkReminder()` | Not due when `claudeCliUpdateReminder` is off, `hasClaudeCli` is false, the last offer (`lastClaudeCliUpdateCheck`) was < `CLAUDE_CLI_UPDATE_CHECK_INTERVAL_MS` ago, or `claude --version` doesn't answer. When due, records the offer time first, so dismissing it still waits a week. |
| `runUpdate()` | Delegates to `IClaudeCliUpdater.update()`; records the check time unless the result is `busy`. |

### FableAccessService

File: `src/application/FableAccessService.ts`

Dependencies: `ISettingsService`, `IFableProbe`, `IProviderRegistry`, optional clock (`now`)

| Method | What It Does |
|--------|-------------|
| `check()` | Runs the probe, saves `{ status, checkedAt, detail? }` to `lastFableProbe`. On `available`, appends `FABLE_MODEL_INFO` to the `claude-cli` provider's models via `updateProviderConfig` (persisted) unless already listed. Never removes Fable on a negative result. |

Only the Settings button calls it. Nothing probes at launch: a successful probe is a billed Fable request.

### QuotaService

File: `src/application/QuotaService.ts`

Dependencies: `IQuotaProbe`, an `onChange(snapshots)` callback (the composition root passes `events.broadcast('quota:changed', …)`), a `canProbe()` gate (composition: Claude CLI detected and no Claude call running), optional clock

| Method | What It Does |
|--------|-------------|
| `getSnapshots()` | Latest `QuotaSnapshot` per provider. Empty until a call has run or a refresh succeeded. Never persisted. |
| `record(snapshot)` | Stores it and calls `onChange`. Windows the snapshot lacks are kept from the previous one; a probe snapshot keeps the previous overage flag. `ClaudeCodeClient.setQuotaListener` feeds it from each `rate_limit_event`. |
| `refresh()` | Runs the probe (`claude -p /usage`, no model call) and records a non-null result. Keeps the old snapshot otherwise, and drops a result older than a snapshot recorded while it ran. Does nothing when `canProbe()` is false. |

### UsageService

File: `src/application/UsageService.ts`

Dependencies: `IDatabaseService`

| Method | What It Does |
|--------|-------------|
| `getSummary(bookSlug?)` | Aggregated token usage (optionally scoped to book) |
| `getByConversation(conversationId)` | Usage records for a single conversation |
| `recordUsage(record)` | Delegates to `IDatabaseService.recordUsage`. Takes `NewUsageRecord`; cache counts default to 0, `costUsd` to null |

Callers (`StreamManager`, `AuditService`) build the usage fields with `pickStreamUsage(event)` from `src/application/streamUsage.ts`, so cache tokens and reported cost reach the database.

### StatisticsService

File: `src/application/StatisticsService.ts`

Dependencies: `IDatabaseService`, `IFileSystemService`

| Method | What It Does |
|--------|-------------|
| `getStatistics(bookSlug?)` | Usage over time, per-agent and per-phase breakdowns with `estimatedCost`, word counts, `totalTokens` (`input`, `output`, `thinking`, `cacheRead`, `cacheWrite`) and `totalCostEstimate` |
| `recordWordCountSnapshot(bookSlug)` | Records body-word total and chapter count |

Cost per (agent, phase, model) group = `reportedCostUsd` (provider-reported, e.g. Claude CLI) + an estimate for rows with no reported cost: uncached input at the model's input price, cache reads at `CACHE_READ_PRICE_MULTIPLIER` ×, cache writes at `CACHE_WRITE_PRICE_MULTIPLIER` ×, output + thinking at the output price. Rows recorded before migration v4 have no cache counts, so their estimates stay low.

### streamUsage helpers

File: `src/application/streamUsage.ts`

| Export | What It Does |
|--------|-------------|
| `EMPTY_STREAM_USAGE` | Zero usage with a known zero cost |
| `addStreamUsage(a, b)` | Adds token counts. Keeps `costUsd` only when both sides report one |
| `pickStreamUsage(usage)` | Copies only the `StreamUsage` fields (cache counts default to 0) |

### RevisionQueueService

File: `src/application/RevisionQueueService.ts`

Dependencies: `IFileSystemService`, `IProviderRegistry`, `IAgentService`, `IDatabaseService`, `ISettingsService`, `IVersionService`, optional `IRunLogService`

| Method | What It Does |
|--------|-------------|
| `loadPlan(bookSlug)` | (On restore, a saved `running`/`awaiting-approval` session with a conversation comes back `interrupted`; without one, `pending`.) Reads revision-prompts.md + project-tasks.md → sends to Wrangler for parsing → returns `RevisionPlan` |
| `clearCache(bookSlug)` | Removes cached parse from disk |
| `runSession(planId, sessionId)` | Sends session prompt to Verity (system prompt + `REVISION_QUEUE_PROTOCOL`), streams response, fires events. Model comes from `resolveSessionModel(session.model, settings)`: Forge's `opus`/`sonnet` tier when the user's model is a Claude CLI model and the tier alias is listed, else `settings.model`. |
| `resumeSession(planId, sessionId)` | Continues an `interrupted` session in its saved conversation. Creates no conversation and does not resend the prompt. Last message from the author: calls Verity again. Last message from Verity: replays the stop (completion marker approves; anything else reopens the gate). An `interrupted` session with no saved messages resets to `pending` and runs fresh. Throws `Session is not resumable.` for any other status. |
| `runAll(planId, selectedIds?)` | Runs all pending sessions sequentially (respects mode and pause) |
| `respondToGate(planId, sessionId, action, message?)` | Author decision at a gate. Ignores `approve`/`approve-all` on a `choice` gate (the gate stays open). |
| `approveSession(planId, sessionId)` | Marks tasks as `[x]` in project-tasks.md |
| `rejectSession(planId, sessionId)` | Resets session to `pending` for re-run |
| `skipSession(planId, sessionId)` | Marks as `skipped`, tasks stay `[ ]` |
| `pause(planId)` | Sets pause flag — queue stops after current session |
| `setMode(planId, mode)` | Changes queue execution mode |
| `getPlan(planId)` | Returns in-memory plan |
| `getQueueStatus(bookSlug)` | Returns live running state for frontend recovery |
| `startVerification(planId)` | Creates Forge conversation for post-revision verification |
| `onEvent(callback)` | Subscribes to revision queue events |

**Plan parsing:**
Uses Wrangler model (Sonnet) with `WRANGLER-PARSE.md` (loaded via `AgentService.loadRaw()`) to parse Forge's markdown output into structured JSON. Caches the parsed result on disk.

**Cycle detection:** `audit-report.md` plus any plan archive (`latestPlanArchive`) means cycle 2 (mechanical fixes). With an audit report and a live plan, `loadPlan` refuses when there is no plan archive, or when the live plan matches the newest archived plan (`isArchivedPlan`, checkbox ticks ignored). Either way, the live plan is still the one the first revision ran.

**Plan runs (#87):** For a book with a run log, the queue belongs to a plan run: the latest `revision-plan` or `fix-plan` run that has started (`queuePlanRun`). `loadPlan` refuses, with "No revision/mechanical fixes plan yet … Run Forge", when that run was skipped, when it is active and the live plan still has the hashes recorded at its start, or when a copy edit after it is done or ready. The state file records `planRunId` (and `revisionCycle` for older builds). A different run id clears the cache and state only when the plan content also differs, so a book migrated again keeps its progress. A book with no log is judged from its files as above.

**Gates** (`src/application/revisionGate.ts`, #17):
- After each Verity reply, `isSessionComplete()` checks for `REVISION_SESSION_COMPLETE_MARKER` on the last non-empty line with no `?` in the paragraph before it. Only then is the session approved. Any other ending (including a turn-limit cutoff) is a gate.
- `classifyGate()` returns `{ kind, gateText }`. `choice` = ≥2 lettered/"Option X" lines in the last 3 paragraphs, an "A or B?" question (fallback offers like "or would you like changes?" excluded), or an open question ("Which version…?"; "How does this read?" excluded). Otherwise `confirm`. Plain numbered lists don't count as options.
- `confirm` gates in `auto-approve`, `auto-skip`, or after Approve All get a fixed quick reply, up to `MAX_AUTO_GATE_REPLIES` per session run. `choice` gates always pause.
- Decisions: `approve`, `approve-all` (sends the plain approval; the queue answers later `confirm` gates itself), `reply` (typed text), `skip`, `complete` (approve with no further call), `retry`.

**Queue modes:**
- `manual`: pause at every gate
- `auto-approve`: answer `confirm` gates with "Approved. Continue with the next task."; pause on `choice`
- `auto-skip`: answer `confirm` gates with "Skip this task…"; pause on `choice`
- `selective`: only run selected sessions

### MotifLedgerService

File: `src/application/MotifLedgerService.ts`

Dependencies: `IFileSystemService`, `IProviderRegistry`

| Method | What It Does |
|--------|-------------|
| `load(bookSlug)` | Reads `source/motif-ledger.json`, repairs malformed JSON. If the data uses a non-canonical schema, normalizes via a CLI call (Sonnet) then saves the canonical version back to disk. Returns `MotifLedger`. |
| `save(bookSlug, ledger)` | Writes `source/motif-ledger.json` |
| `getUnauditedChapters(bookSlug)` | Compares chapter list against audit log |
| `setNormalizationCallback(cb)` | Registers a callback to receive `'started'`/`'done'`/`'error'` events during CLI normalization. Used by the composition root to broadcast to the renderer. |

**JSON repair:** Agents frequently produce JSON with minor syntax errors. `load()` first attempts a standard `JSON.parse()`. On failure, it runs `repairJson()` which operates line-by-line, only fixing lines that are purely structural (lone `}` or `]`): inserting missing commas between adjacent objects and removing trailing commas. Never touches string content.

**Schema normalization (CLI):** Agents write the motif ledger with arbitrary field names, nested objects where flat strings are expected, and missing fields. `isCanonicalShape()` checks the first entry in `systems`, `entries`, `foreshadows`, and `structuralDevices` for known non-canonical patterns (e.g. `associatedCharacters` on systems, object-typed `firstAppearance` on entries, `plant`/`payoff` on foreshadows). If non-canonical, `normalizeViaCli()` sends the raw JSON to a Sonnet CLI call with a structured prompt containing the full target schema and field mapping rules. The CLI returns canonical JSON which is parsed, validated, saved back to disk (so normalization only fires once per malformed file), and returned to the caller. If CLI normalization fails, falls back to a best-effort `parseLedgerFromCanonical()` which fills missing fields with defaults.

**Normalization callback:** The composition root (`composeApp()` in `src/main/composition.ts`) registers a callback via `setNormalizationCallback()` that broadcasts `motifLedger:normalizing` through the `EventSink`. The `MotifLedgerView` subscribes to these events and shows a spinner during normalization.

### VersionService

File: `src/application/VersionService.ts`

Dependencies: `IDatabaseService`, `IFileSystemService`

| Method | What It Does |
|--------|-------------|
| `snapshotFile(bookSlug, filePath, source)` | Reads file from disk, hashes, dedup-checks, stores if changed |
| `snapshotContent(bookSlug, filePath, content, source)` | Same as above but from in-memory content |
| `getHistory(bookSlug, filePath, limit?, offset?)` | Returns paginated version summaries, newest first |
| `getVersion(versionId)` | Returns full version with content |
| `getDiff(oldVersionId, newVersionId)` | Computes structured diff using `diff.structuredPatch()` |
| `revertToVersion(bookSlug, filePath, versionId)` | Writes historical content to disk + creates "revert" snapshot |
| `getVersionCount(bookSlug, filePath)` | Returns total version count |
| `pruneVersions(bookSlug, keepCount?)` | Deletes old versions beyond retention limit (default 50) |

**Key behaviors:**
- Only versions `.md` and `.json` files (`isVersionable()` check)
- Rows are keyed by `toStoredBookPath(filePath)` (`/` separators), so `chapters\x\draft.md` and `chapters/x/draft.md` share one history. Disk reads and writes (`snapshotFile`, `revertToVersion`, `getUserEditsSinceAgentBaseline`) use the caller's path
- SHA-256 dedup: skips snapshot when content hash matches latest version
- Exception: `revertToVersion()` always creates a snapshot for auditability
- Diff uses `diff.structuredPatch()` with 3 lines of context, producing `DiffHunk[]` with per-line numbering

### ManuscriptImportService

File: `src/application/ManuscriptImportService.ts`

Dependencies: `IFileSystemService`, `pandocPath: string`

| Method | What It Does |
|--------|-------------|
| `preview(filePath)` | Reads file, converts DOCX via Pandoc if needed, runs chapter detection, returns `ImportPreview` |
| `commit(config)` | Creates book via `IFileSystemService.createBook()`, writes each chapter as `chapters/{slug}/draft.md`, updates status to `first-draft`. A taken title (#79) makes `createBook` throw before any chapter is written |

**Key behaviors:**
- Accepts `.md`, `.markdown`, `.txt` (as markdown) and `.docx` files
- DOCX conversion uses bundled Pandoc binary (`pandoc -f docx -t markdown --wrap=none --sandbox`, minimal environment)
- Imports `child_process` and `fs` directly (same exception as BuildService)
- Chapter slugs: `{NN}-{slugified-title}` (e.g., `01-the-beginning`)

### ChapterDetector

File: `src/application/import/ChapterDetector.ts`

Pure utility — no class, no dependencies. Exports three functions.

| Function | What It Does |
|----------|-------------|
| `detectChapters(markdown)` | Returns `{ chapters, ambiguous }`. Three detection strategies tried in priority order; first to reach ≥3 splits wins, otherwise a single-chapter ambiguous fallback. |
| `detectTitle(markdown)` | Extracts title from first `# Heading` |
| `detectAuthor(markdown)` | Extracts author from "by Author" or "Author: Name" patterns (also italic-only `*Author Name*` lines near the top) |

**Detection strategy (priority order):**

| Strategy | Trigger | Rule |
|----------|---------|------|
| Chapter pattern | ≥3 lines match `Chapter N` / `Prologue` / `Epilogue` / `Part N` / bold-wrapped variants | A label only counts as a split when it is a **standalone heading** — the previous line is blank or it sits at start-of-file. Tail content after the label (`Chapter 3: The Reveal`) is allowed; prose-embedded mentions (`Chapter 3 was her favorite…`) are rejected. |
| Headings | ≥3 `#`/`##` lines | The first H1 is skipped when at least one `##` heading appears later (title-page heuristic). H1-only manuscripts (no H2) keep every H1 as a split. |
| Fallback | otherwise | Entire document returns as one chapter, `ambiguous: true`. |

**Front Matter convention.** When the first detected split is not at line 0, a synthetic `{ index: -1, title: 'Front Matter', startLine: 0, endLine: firstSplit.lineIndex, … }` entry is prepended to the `chapters` array, capturing title-page / byline / copyright / dedication content that would otherwise be dropped. The entry is excluded from ambiguity math (`detectAmbiguity` filters `index >= 0` before the uneven-size and few-chapters-for-long-doc rules). The ImportWizard renders the Front Matter row like any other chapter; users can remove or merge it before importing. `ManuscriptImportService.commit` writes the row to `chapters/00-front-matter/draft.md` (the slug zero-pads `index + 1 = 0`, which sorts before `01-…`).

**Ambiguity detection:** Set `ambiguous = true` if <3 real chapters in a >10K word doc, or if any real chapter is >5× the smallest, or if using fallback. The Front Matter entry (`index: -1`) is filtered out before these checks.

### SeriesImportService

File: `src/application/SeriesImportService.ts`

Dependencies: `IManuscriptImportService`, `ISeriesService`, `IFileSystemService`

| Method | What It Does |
|--------|-------------|
| `preview(filePaths)` | Previews each file via `IManuscriptImportService.preview()`, wraps as `SeriesImportVolume[]`, detects common series name |
| `checkTitles(volumes)` | For each volume in order: a problem when its slug repeats an earlier volume's, else when `IFileSystemService.findTitleConflict()` finds a book. Messages come from `describeBookTitleConflict()` (#79) |
| `commit(config)` | Runs `checkTitles` and throws (`Volume N: …` per line) before creating anything. Then creates/resolves series, imports each volume sequentially via `IManuscriptImportService.commit()`, links to series via `ISeriesService.addVolume()` |

**Key behaviors:**
- Series name detection: longest-common-prefix of detected titles → strip trailing noise (Book/Vol/numbers) → fallback to common parent directory → "Imported Series"
- Sequential import: books created one at a time to avoid filesystem contention
- No rollback on partial failure: previously imported books remain if a later one fails. Title conflicts are caught up front, so they never cause a partial import
- Bypassing `checkTitles`, a taken title still can't overwrite a book: `createBook` refuses it
- Volumes sorted by `volumeNumber` before import to ensure correct series ordering

### DataFolderImportService

File: `src/application/DataFolderImportService.ts`

Dependencies: `IDatabaseService` (target), `ISeriesService`, `OpenSourceDataFolder`, paths `{ userDataPath, booksDir, tmpRoot }`, `defaultAuthorProfile` (bootstrap template)

| Method | What It Does |
|--------|-------------|
| `preview(sourcePath)` | Opens a source snapshot. For each live book folder it reports `about.json` title/author, body-chapter word/chapter counts, conversation count and history bytes. It also flags `folderExists` (slug taken) and `alreadyImported` (conversation ids already here), plus the source's series dirs and non-template author profile. |
| `commit(config)` | For each selected book: resolves the target slug (rename = `slugify(newTitle)`), re-checks clashes, stages it, installs it. Then copies series and the author profile. Returns imported / skipped (with reasons) / warnings. |

**Key behaviors:**
- **Slug taken** means a folder in `books/` or `books/_archived/`, or leftover DB rows under that slug.
- **Stage** (temp dir): copy the source folder and drop any `.claude/` folder in the copy. On rename, rewrite the `about.json` title. Write `.novel-engine/history.sqlite` with `exportBookHistory` on the source copy.
- **Install:**
  1. Copy the staged folder without `.novel-engine/` to `books/_importing-<slug>`.
  2. `importBookHistory` into the target DB.
  3. `rename` to `books/<slug>`.
  - On failure: revert the merged rows and remove the pending folder. A book lands whole or not at all.
- **Links:** the source book and the staged copy are scanned. Anything that is neither a plain file nor a folder (a symbolic link, a socket, a device) makes the book fail with a message naming up to five entries. A series folder with one is skipped with a warning. A linked `author-profile.json` is ignored.
- Only slugs found as live book folders in the source are accepted. That blocks path tricks in renderer input.
- **Series:** copies source series that contain an imported book, if no series with that slug exists here. Volume slugs are mapped through renames. Volumes whose book is neither imported nor already here are dropped with a warning. Calls `series.invalidateCache()`.
- **Author profile:** copied only when the target's is missing, empty or the bootstrap template. Otherwise a warning.
- Never copies `custom-agents/` or `settings.json`.
- Stage and install are the export and import halves that #36's archive/backup zips will reuse.

### SourceGenerationService

File: `src/application/SourceGenerationService.ts`

Dependencies: `ISettingsService`, `IAgentService`, `IDatabaseService`, `IFileSystemService`, `IProviderRegistry`

| Method | What It Does |
|--------|-------------|
| `generate(params)` | Runs 4 sequential agent calls with per-step progress events. `stepIndexes` runs only those steps (retry); `started` then lists just them |

**Steps:**
1. **Spark** → `source/pitch.md`
2. **Verity** → `source/scene-outline.md` + `source/story-bible.md`
3. **Verity** → `source/voice-profile.md`
4. **Verity** → `source/motif-ledger.json`

Each step creates its own conversation. Step errors are caught and reported without aborting remaining steps.

A step is `step-done` only if every expected file was written or changed during that step (compared with a snapshot taken before the call) and is valid: non-empty, and for the ledger parseable JSON with all seven array fields. Otherwise `step-error` carries the reason. Steps run with `unattended: true` (`ContextBuilder` swaps the approval-first write rules and the per-role read guidance for "write directly, read every chapter named") and `maxTurns` = `SOURCE_GENERATION_MAX_TURNS` (80). The ledger prompt asks for empty `flaggedPhrases`; any the agent writes anyway are moved into an `auditLog` observation so imported prose can't create bans.

### HelperService

File: `src/application/HelperService.ts`

Dependencies: `ISettingsService`, `IAgentService`, `IDatabaseService`, `IFileSystemService`, `IProviderRegistry`, `StreamManager`

| Method | What It Does |
|--------|-------------|
| `getOrCreateConversation()` | Returns existing helper conversation or creates one with `HELPER_SLUG` |
| `getMessages(conversationId)` | Delegates to `IDatabaseService.getMessages()` |
| `sendMessage(params)` | Loads agent + user guide → builds system prompt → streams via provider registry |
| `abortStream(conversationId)` | Delegates to `IProviderRegistry.abortStream()` |
| `resetConversation()` | Deletes the existing helper conversation |

Key behaviors:
- Single persistent conversation per app (not per book) using `HELPER_SLUG = '__helper__'`
- System prompt = HELPER.md agent prompt + USER_GUIDE.md content (read from userData)
- Working directory = active book dir if one exists, else the books folder
- Uses `StreamManager` for accumulation/saving/usage recording (same pattern as PitchRoomService)
- No context wrangling, no pipeline awareness, no file watching

### FindReplaceService

File: `src/application/FindReplaceService.ts`

Dependencies: `IFileSystemService`, `IVersionService`

| Method | What It Does |
|--------|-------------|
| `preview(bookSlug, searchTerm, options)` | Lists `chapters/` subdirs → reads each `draft.md` → collects match locations (cap 20/file) → returns sorted preview |
| `apply(params)` | For each selected file: reads content → snapshots (source='user') → replaces all matches → writes updated content |

Key behaviors:
- `buildRegex()` module-level helper: escapes metacharacters in literal mode; validates pattern in regex mode; always uses `g` flag
- `regex.lastIndex` is reset to `0` before every reuse of the same RegExp object
- Zero-length match guard increments `lastIndex` to prevent infinite loops
- Files missing between preview and apply are silently skipped (not counted in result)
- `apply` skips paths that fail `isTextFilePath()` without reading them (the renderer supplies the path list)
- No AI calls, no database writes, no Electron APIs

### QueryService

File: `src/application/QueryService.ts`

Dependencies: `IFileSystemService`, `IChatService`

| Method | What It Does |
|--------|-------------|
| `loadTracker(bookSlug)` | Reads `source/query-tracker.md`, parses `## [Name] — {Status}` sections into `QueryTarget[]`. Returns empty tracker if file missing. |
| `saveTracker(bookSlug, tracker)` | Serializes tracker back to `source/query-tracker.md` with front matter + sections |
| `addTarget(bookSlug, target)` | Generates nanoid, adds to tracker, saves |
| `updateTargetStatus(bookSlug, targetId, status, responseDate?)` | Updates target status; auto-sets `submittedDate` when status becomes 'queried' |
| `removeTarget(bookSlug, targetId)` | Deletes query letter file if present, removes target from tracker |
| `generateQueryLetter(bookSlug, targetId, onEvent)` | Creates Quill conversation (`query-agents` phase), sends personalized prompt, streams via onEvent. Detects letter via `changedFiles` or extracts from assistant message. Writes to `source/query-letters/{slug}.md` |
| `listQueryLetters(bookSlug)` | Lists all `.md` files in `source/query-letters/` |
| `readQueryLetter(bookSlug, targetSlug)` | Reads a specific letter file |
| `saveQueryLetter(bookSlug, targetSlug, content)` | Writes letter file, updates tracker `queryLetterPath` if not set |
| `researchTargets(bookSlug, onEvent)` | Creates Quill conversation (`query-agents` phase), sends research prompt, Quill web-searches agents/publishers and writes targets to `source/query-tracker.md`. Reloads tracker for result. Streams via onEvent. |
| `fillTargetField(bookSlug, targetId, field, onEvent)` | Creates Quill conversation, sends field-specific prompt, Quill researches and updates a single field in `source/query-tracker.md`. Reloads tracker for old/new values. Streams via onEvent. |

Key behaviors:
- Tracker format: YAML front matter (`last_updated`, `total_targets`) + `## [Name] — {status}` sections with `- **Field:** value` bullets
- Parser collects all `## [...]` header positions first, then extracts fields from each section body
- `extractField` regex: case-insensitive match on `- **FieldName:** value`
- `slugify` converts target names to filesystem-safe slugs; `unslugify` reverses for display
- Letter generation reuses `ChatService.sendMessage` — Quill writes via tool-use OR content is extracted from assistant message
- All streaming methods (`generateQueryLetter`, `researchTargets`, `fillTargetField`) forward `onEvent` callbacks that the IPC layer broadcasts on both `query:onStream` (for Query Manager UI) and `chat:streamEvent` (for CLI Activity panel with `source: 'query'`)

### ChapterDraftJobService

File: `src/application/ChapterDraftJobService.ts`

Dependencies: `IChatService`, `IFileSystemService`, `IChapterJobSteps` (`createChapterSteps()` in `src/main/chapterSteps.ts`)

Implements: `IChapterJobService`. "Draft next chapter" for the headless server (#73): one pass of the desktop auto-draft loop, run here so it finishes when a browser closes.

| Method | What It Does |
|--------|-------------|
| `start(bookSlug)` | Refuses when the book's job is running or `chat.isCliIdle(bookSlug)` is false (both checks and the state change happen with no `await` between, so two starts cannot both pass). Returns the running status; the job continues in the background |
| `stop(bookSlug)` | Sets the stop flag and calls `chat.abortStream(conversationId)` |
| `getStatus(bookSlug)` | The current or last status for the book (kept in memory), or `idle` |
| `onChange(listener)` | Status copies, on every step. `composeApp` forwards them as `chapterJob:event` |

Flow: find or create Verity's first-draft conversation → list chapters → `sendChat(AUTO_DRAFT_PROMPT)` → compare chapter slugs and the assistant messages:
- a new chapter folder → drafted;
- no new assistant message → `failed` ("did not respond");
- a reply containing `DRAFT_COMPLETE` → `done`, outcome `book-complete`;
- any other reply → `failed`, quoting the first 300 characters of the reply.

After a drafted chapter: audit (up to `MAX_AUDIT_FIX_RETRIES` tries; only failures containing `timed out`, `aborted`, `network` or `fetch` are retried), fix when the severity is at or above `VERITY_AUDIT_FIX_THRESHOLD`, then the motif audit when `bodyChapterCount()` is a multiple of `MOTIF_AUDIT_CADENCE`. `bodyChapterCount()` leaves out front matter (`00-<n>-…`) and back matter (`z<n>…`). A failed audit, fix or motif audit is a warning and the job still ends `done`. A stop ends the job as `stopped`. The stop flag is checked after the conversation is resolved, after the chapter list is read, before the draft call, after it, and before each later step. `stop()` aborts only the draft conversation, so a stop during the periodic motif audit (its own conversation ID) takes effect when the audit ends; the desktop auto-draft loop has the same limit.

Before each audit, fix and motif audit it waits (up to 30 s) for the CLI to be idle.

---

## Context Assembly

### Token Estimator

File: `src/application/context/TokenEstimator.ts`

Pure utility. Estimates token count from character count using `CHARS_PER_TOKEN` constant (4 chars ≈ 1 token).

### Read Guidance

Per-agent rules from `AGENT_READ_GUIDANCE` in constants:
- `alwaysRead`: files always included in context
- `readIfRelevant`: files included when they exist
- `neverRead`: files explicitly excluded
- `readAfter` (optional): files read only after the agent's main pass, as a check on its findings. Rendered in chat guidance as "**Read only after your main pass is done**". Only Ghostlight uses it (`source/voice-profile.md`).

File: `src/application/context/readRules.ts` — `matchesReadRule(path, rule)` (exact, `dir/` prefix, `*` = one segment), `getReadGuidance`, `isNeverRead`, `filterNeverRead`, `chapterNotesRule(agent)` → `'read' | 'never' | 'unspecified'`, `readAfterRules(agent)`, `isSkippedDuringRead` / `filterForReadStep` (`neverRead` + `readAfter`, for multi-call read steps).

### Multi-Call Step Prompts

`MultiCallOrchestrator.runSingleStep()` picks the system prompt per step:

- **Read steps** (`lightweightPrompt: true`, dynamic chapter batches only): `buildLightweightSystemPrompt(manifest, agent)`. Names the agent and role, lists manifest files minus the agent's `neverRead` and `readAfter` (`filterForReadStep`), and adds a `## Reading Rules` section (never-read list, a "Not in this step" line for `readAfter` files, and the chapter-notes rule). For agents whose `chapterNotesRule` is `'read'` (Lumen, Sable), `computeChapterBatches()` lists each chapter's `notes.md` under its draft when one exists. Ghostlight's batches list drafts only.
- **Analysis and synthesis steps**: full `ContextBuilder.build()` with the agent's system prompt, plus `buildStepInstructions()` as `purposeInstructions`. That section says the step's own file list overrides the agent's standalone reading workflow, that no author is present to approve writes, and names the file the step must write.

Lumen's steps (`LUMEN_MULTI_CALL_STEPS`) use the lens numbers and names from `agents/LUMEN.md`: read batches, then `lumen-lenses-1-3`, `lumen-lenses-4-5`, `lumen-lens-6` (Thematic Coherence), `lumen-lens-7` (Opening & Closing) and `lumen-lens-8` (Phrase & Pattern Audit), then synthesis over all five scratch files (#115). Lens 7 reads the first and last chapter drafts directly; `expandDynamicSteps()` fills `{{FIRST_LAST_CHAPTERS}}` for it. Lens 8 tallies the read trackers' "Repeated phrases and patterns" field and rebuilds `flaggedPhrases` in `source/motif-ledger.json`. `constants.test.ts` reads every `### Lens N: Name` heading in `LUMEN.md` and fails if the steps or the synthesis drift from that set.

Ghostlight's synthesis task reads the batch trackers, settles the reader verdict, then reads `source/voice-profile.md` if it exists and ends the report with a short "Intent vs. experience" section (#25).

`lightweightPrompt` is for read steps only; `src/domain/constants.test.ts` enforces that no synthesis step sets it.

### Multi-Call Runs: Entry and Author Note

`ChatService.sendMessage()` starts `runMultiCall()` only for the first message of a pipeline conversation whose agent has steps AND whose `actionLabel` passes `isFullPassAction()` (#111). Any other first message is a normal chat turn, so the author's text reaches the agent. `authorNote` (text typed after the action's prompt) is appended to every step's prompt under `## Author note`, and is part of `stepsHash`, so a run with a different note starts over instead of resuming.

### Multi-Call Runs: Resume and Archive

`MultiCallOrchestrator.runMultiCall()` keeps a run record at `source/.scratch/<agent>-run.json` (`MultiCallRunRecord`: agent, `stepsHash`, `inputsHash`, `completedSteps`) (#81).

- **Resume** only when the record's `stepsHash` (expanded steps + chapter batches) and `inputsHash` match. `fingerprintInputs()` hashes the content of every file `getProjectManifest()` lists, minus `source/.scratch/`. It is re-taken after each finished step, so the run's own writes don't count as changes. Steps in `completedSteps` whose file still exists are skipped (`(cached)`); synthesis is never skipped.
- **Start over** otherwise: delete this agent's `source/.scratch/<agent>-*` files, archive its earlier output, write a new record. Forge's outputs are the plan, so `archivePlan(..., 'move')` runs. Other agents' outputs (reports) go through `archiveGroup(..., 'copy')`.
- Before each attempt the step's scratch file is deleted. A step whose output file existed before it ran must change that file, or the attempt fails ("left … unchanged").
- After synthesis, the record and the run's scratch files are deleted.

### Conversation Compaction

Dynamic turn budget based on remaining context window:

| Budget Level | Free Window | Turns Kept | Treatment |
|-------------|-------------|------------|-----------|
| Generous | >40% | All | Strip old thinking blocks |
| Moderate | 20-40% | 8 recent | Prepend summary note |
| Tight | 10-20% | 4 recent | Prepend summary note |
| Critical | <10% | 2 (current) | Brief recap only |

### AutoTurnResumer

File: `src/application/AutoTurnResumer.ts`

Dependencies: `IProviderRegistry` (wraps the real `ProviderRegistry`)

Transparent decorator around `IProviderRegistry` that auto-resumes CLI calls when the max-turns limit is reached.

| Method | What It Does |
|--------|-------------|
| `sendMessage(params)` | Intercepts the call — delegates to the inner registry with a wrapped `onEvent` that captures text deltas, consumes `cliSession`, and suppresses terminal events. On `done`/`error` with `isMaxTurns: true`: accumulates tokens + file touches; if the attempt reported a `cliSession`, re-spawns with `resumeCliSessionId` and only the "Continue where you left off" instruction (the CLI keeps the transcript and tool results); otherwise appends partial assistant text + that instruction to the messages; then emits `maxTurnsResume` + `warning` events, and re-spawns with fresh `sessionId` and `maxTurns + 10`. Two safety valves: `MAX_RESUME_ATTEMPTS = 5` hard cap (attempt > cap → emit `warning` + merged `done` `isMaxTurns: true` and return); `NO_PROGRESS_LIMIT = 2` consecutive zero-progress attempts (no new partial text AND no new files touched across attempts → same emit/return). On normal completion: emits a merged `done` with accumulated totals. On genuine error: forwards the error and re-throws. |
| All other methods | Pure delegation to the inner registry |

Key behaviors:
- Turn budget bump: `AUTO_RESUME_EXTRA_TURNS = 10` per attempt (30 → 40 → 50 → …)
- Fresh `sessionId` per attempt (via `nanoid()`) for DB orphan-recovery tracking
- Same provider session across attempts when the provider reports one (Claude CLI `--resume`), so a resume doesn't re-read files; text replay is the fallback for providers without sessions
- `callStart` forwarded only from the first attempt (suppressed on resumes)
- Token usage (`StreamUsage`: input, output, thinking, cache read/write, cost) and `filesTouched` accumulated across all attempts into the final merged `done` event via `addStreamUsage`. A max-turns `error` contributes its `usage`. The merged `costUsd` is kept only when every attempt reported one; otherwise the call is estimated from `MODEL_PRICING`
- Intermediate `done`/`error` events are suppressed (never forwarded to the caller)
- The resolved model (from `modelResolved` or an intermediate `done.model`) is carried onto every merged `done` as `model`
- `MAX_RESUME_ATTEMPTS` and `NO_PROGRESS_LIMIT` are exported constants — tests reference them by name
- Hard cap fires at the top of the loop on entry to attempt `MAX_RESUME_ATTEMPTS + 1` (after `MAX_RESUME_ATTEMPTS` re-spawns)
- No-progress guard compares `partialText.length` and `Object.keys(allFilesTouched).length` against the previous attempt's values; resets to 0 on real progress
- `doneEmitted` flag guards against double-emit on the natural-completion path
- Composition root wraps the real `ProviderRegistry` after all provider registrations; the wrapper is injected into all services
