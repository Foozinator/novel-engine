# Renderer — Stores, Components, Views

> Last updated: 2026-12-19 (#74, #244)

Everything in `src/renderer/`. React + Zustand UI layer. Talks to backend only through `window.novelEngine`, which is the Electron preload on desktop and the web bridge (`bridge/web.ts`) in a browser served by the headless server (#73). `main.tsx` installs the web bridge when `window.novelEngine` is missing, then imports `App`, so no module reads the runtime before it is set.

> **Value Import Exception:** Pure data constants and pure functions from `@domain/constants` and `@domain/statusMessages` may be imported as values (not just types). See [ARCHITECTURE.md](./ARCHITECTURE.md) for criteria.

---

## Stores

### tourStore

File: `stores/tourStore.ts`

| Field | Type | Purpose |
|-------|------|---------|
| `activeTourId` | `TourId \| null` | Currently active tour |
| `completedTours` | `Set<TourId>` | Tours the user has completed (O(1) lookup) |
| `isHydrated` | `boolean` | True after settings loaded |

| Action | What It Does |
|--------|-------------|
| `hydrate(completedTours)` | Called on mount with `settings.completedTours` |
| `startTour(tourId)` | Sets active tour, no-op if another active |
| `completeTour()` | Marks active tour done, persists via `settings:update` |
| `dismissTour()` | Clears active tour without marking complete |
| `resetTour(tourId)` | Removes from completed set, persists |

### helperStore

File: `stores/helperStore.ts`

| Field | Type | Purpose |
|-------|------|---------|
| `isOpen` | `boolean` | Whether the helper chat panel is visible |
| `conversation` | `Conversation \| null` | The persistent helper conversation |
| `messages` | `Message[]` | All messages in the helper conversation |
| `isStreaming` | `boolean` | True during CLI stream |
| `isThinking` | `boolean` | True during thinking block |
| `streamBuffer` | `string` | Accumulating response text |
| `thinkingBuffer` | `string` | Accumulating thinking text |
| `statusMessage` | `string` | Current status (e.g., "Preparing...") |
| `isLoading` | `boolean` | True while initializing conversation |

| Action | What It Does |
|--------|-------------|
| `toggle()` | Opens if closed, closes if open |
| `open()` | Sets isOpen, loads/creates conversation and messages |
| `close()` | Hides panel (blocked while streaming) |
| `sendMessage(content)` | Optimistic UI update, calls bridge, scoped by callId |
| `abort()` | Kills active helper stream |
| `resetConversation()` | Deletes conversation, clears state |
| `initStreamListener()` | Subscribes to `chat:streamEvent` via bridge |
| `destroyStreamListener()` | Unsubscribes cleanup |

Uses `createStreamHandler` with `alwaysCheckConversationId: true`. Stream events flow through the existing `chat:streamEvent` channel, scoped by callId.

### settingsStore

File: `stores/settingsStore.ts`

| Field | Type | Purpose |
|-------|------|---------|
| `settings` | `AppSettings \| null` | Current app settings |
| `loading` | `boolean` | True during initial load |

| Action | What It Does |
|--------|-------------|
| `load()` | Calls `window.novelEngine.settings.load()` |
| `detectClaudeCli()` | Calls `window.novelEngine.settings.detectClaudeCli()`, then reloads settings |
| `detectCodexCli()` | Calls `window.novelEngine.settings.detectCodexCli()`, then reloads settings |
| `update(partial)` | Calls bridge, then reloads |

### bookStore

File: `stores/bookStore.ts`

| Field | Type | Purpose |
|-------|------|---------|
| `books` | `BookSummary[]` | All active books |
| `activeSlug` | `string` | Currently selected book slug |

| Action | What It Does |
|--------|-------------|
| `load()` | Fetches book list + active slug from bridge |
| `setActive(slug)` | Calls bridge, updates local state |
| `create(title)` | Creates book via bridge, sets as active |

### seriesStore

File: `stores/seriesStore.ts`

| Field | Type | Purpose |
|-------|------|---------|
| `seriesList` | `SeriesSummary[]` | All series with summary data |
| `activeSeries` | `SeriesMeta \| null` | Currently selected series for management |
| `bibleContent` | `string` | Series bible markdown content |
| `bibleDirty` | `boolean` | Whether bible editor has unsaved changes |
| `isModalOpen` | `boolean` | Series management modal visibility |
| `modalMode` | `'list' \| 'create' \| 'edit' \| 'bible'` | Current modal view mode |
| `loading` | `boolean` | Async operation in progress |
| `error` | `string \| null` | Last error message |

| Action | What It Does |
|--------|-------------|
| `loadSeries()` | Fetches series list from bridge |
| `createSeries(name, desc?)` | Creates series, refreshes list |
| `updateSeries(slug, partial)` | Updates name/description |
| `deleteSeries(slug)` | Deletes series, clears if active |
| `selectSeries(slug)` | Loads full series + bible |
| `addVolume(bookSlug, vol?)` | Adds book to active series |
| `removeVolume(bookSlug)` | Removes book from active series |
| `reorderVolumes(slugs)` | Reorders volumes |
| `setBibleContent(content)` | Local edit (marks dirty) |
| `saveBible()` | Persists bible to disk |
| `openModal(mode?)` | Opens series management modal |
| `closeModal()` | Closes modal |

### chatStore

File: `stores/chatStore.ts`

| Field | Type | Purpose |
|-------|------|---------|
| `conversations` | `Conversation[]` | Conversations for active book |
| `activeConversation` | `Conversation \| null` | Currently open conversation |
| `messages` | `Message[]` | Messages for active conversation |
| `isStreaming` | `boolean` | True during CLI stream |
| `_streamOrigin` | `'self' \| 'external' \| null` | Discriminates user-initiated (`'self'`) vs background (`'external'`) streams. `switchBook()` only aborts `'self'` streams, preserving background auto-draft/revision streams. Reset to `null` at all 10 terminal points. |
| `streamBuffer` | `string` | Accumulating response text (capped at 50K chars, debatched 100ms flush) |
| `thinkingBuffer` | `string` | Accumulating thinking text (capped at 50K chars, debatched 100ms flush) |
| `progressStage` | `ProgressStage` | Tool-use stage inferred from stream |

| Action | What It Does |
|--------|-------------|
| `loadConversations(bookSlug)` | Fetches conversation list from DB |
| `createConversation(agent, book, phase)` | Creates and opens new conversation |
| `sendMessage(content)` | Sends via bridge, attaches stream listener |
| `abortStream()` | Kills active CLI process |

### providerStore

File: `stores/providerStore.ts`

| Field | Type | Purpose |
|-------|------|---------|
| `providers` | `ProviderConfig[]` | All configured providers |
| `statuses` | `Record<ProviderId, ProviderStatus>` | Cached status per provider |
| `loading` | `boolean` | True during load |

| Action | What It Does |
|--------|-------------|
| `load()` | Calls `window.novelEngine.providers.list()` |
| `addProvider(config)` | Adds via bridge, reloads |
| `updateProvider(id, partial)` | Updates via bridge, reloads |
| `removeProvider(id)` | Removes via bridge, reloads |
| `checkStatus(id)` | Tests connectivity, caches result |
| `setDefault(id)` | Sets active provider via bridge, then reloads providers and settings |

### pipelineStore

File: `stores/pipelineStore.ts`

| Field | Type | Purpose |
|-------|------|---------|
| `phases` | `PipelinePhase[]` | All 15 phases with statuses |
| `plan` | `PlanRun[]` | The run log's plan, empty for a book without a log (#87, PR 4) |

| Action | What It Does |
|--------|-------------|
| `detect(bookSlug)` | Calls `pipeline.detect()` via bridge |
| `markComplete(bookSlug, phaseId)` | Advances phase via bridge |
| `confirmAdvancement(bookSlug, phaseId)` | Confirms pending-completion |
| `revertPhase(bookSlug, phaseId)` | Rolls back phase |
| `addPass(bookSlug, kind)`, `approveRun`, `declineRun` | Call the bridge, then reload |

### viewStore

File: `stores/viewStore.ts`

| Field | Type | Purpose |
|-------|------|---------|
| `currentView` | `ViewId` | Active view identifier |
| `payload` | `ViewPayload` | View-specific parameters (filePath, conversationId, etc.) |

| Action | What It Does |
|--------|-------------|
| `navigate(view, payload?)` | Sets current view and payload, infers file view mode |

Persisted to localStorage via Zustand `persist` middleware.

### versionStore

File: `stores/versionStore.ts`

| Field | Type | Purpose |
|-------|------|---------|
| `activeBookSlug` | `string` | Current book being viewed |
| `activeFilePath` | `string` | Current file being viewed |
| `versions` | `FileVersionSummary[]` | Paginated version list (newest first) |
| `totalCount` | `number` | Total versions for this file |
| `isLoading` | `boolean` | Loading state |
| `selectedVersionId` | `number \| null` | Currently selected version |
| `diff` | `FileDiff \| null` | Computed diff for selected version |
| `isDiffLoading` | `boolean` | Diff computation loading state |
| `error` | `string \| null` | Error message |

| Action | What It Does |
|--------|-------------|
| `loadHistory(bookSlug, filePath)` | Fetches first page + total count |
| `loadMoreHistory()` | Fetches next page (offset pagination) |
| `selectVersion(versionId)` | Computes diff against previous version |
| `clearSelection()` | Clears selected version and diff |
| `revertToVersion(versionId)` | Reverts file, reloads history |
| `reset()` | Clears all state |

### pitchRoomStore

File: `stores/pitchRoomStore.ts`

State and actions for the Pitch Room brainstorming view. Stream listener lifecycle managed via `initStreamListener()` / `destroyStreamListener()` (called from AppLayout's StreamManager component, not from PitchRoomView). Double-registration guard: `if (_cleanupListener) return`.

`promoteActivePitch(title?)` returns `PitchToBookResult`. It checks the title the book would get (`title`, else `bookTitleFromPitch(readContent())`) before calling `pitchRoom:promote`. A taken title (#79) returns `{ ok: false, message, takenTitle }`; `PitchRoomView` then opens `BookTitleModal` and retries with the chosen title.

### pitchShelfStore

File: `stores/pitchShelfStore.ts`

Manages shelved pitches listing, reading, deleting, restoring.

`restorePitch(slug, title?)` returns `PitchToBookResult` (`utils/bookTitle.ts`). It first checks the title the book would get (`title`, else the shelf entry's title, else `pitches.read`) with `findTitleConflictMessage()`. A taken title (#79) returns `{ ok: false, message, takenTitle }` without calling `pitches:restore`; `PitchRail` then opens `BookTitleModal`. Failures return `{ ok: false, message }` instead of throwing.

### revisionQueueStore

File: `stores/revisionQueueStore.ts`

Manages revision plan state, session execution, approval gates. Gate state: `gateSessionId`, `gateText`, `gateKind` (`GateKind`, reset to `'confirm'`). `sendGateMessage(text)` answers with the `reply` action. `resumeSession(sessionId)` continues an `interrupted` session without clearing the visible history. The session panel shows **Resume Session** and **Start Over** for that status; **Start Over** rejects the session and runs it again after a confirm.

### autoDraftStore

File: `stores/autoDraftStore.ts`

Manages auto-drafting state (sequential chapter writing). Tracks `skippedAudits: string[]` — chapters where the audit/fix pass could not complete. The audit/fix block retries transient failures (timeouts, aborts, network blips — matched by `'timed out'`, `'aborted'`, `'network'`, `'fetch'`) up to `MAX_AUDIT_FIX_RETRIES` (3) times before recording the chapter in `skippedAudits` and continuing to the next chapter. Genuine logic errors still pause the loop (using existing pause/resume mechanism) with a diagnostic message. Resume skips the failed audit; stop halts the loop. Skipped chapters are logged in the finally block.

Two safety valves (added 2026-07-23):
- `MAX_AUTO_DRAFT_DURATION_MS = 4h` — checked at the top of every iteration against `session.startedAt`. Exceeding pauses with `Time budget reached (Nh) — resume to continue or stop`. Resume resets `startedAt` so the budget restarts.
- `MAX_NO_PROGRESS_RETRIES = 3` — consecutive iterations in the "prep work" branch (no new chapter, not `DRAFT_COMPLETE`) before the loop pauses with `Verity produced no new chapter after N attempts — the model may be stuck. Resume to retry or stop.`. Counter resets on chapter written or on resume.

`AutoDraftSession` type extended with `startedAt: number | null` and `noProgressCount: number` — all inline session literals must include both fields.

### chapterJobStore (#73)

File: `stores/chapterJobStore.ts`

Mirrors the server-side "Draft next chapter" job. It runs no loop: the job lives on the server and finishes if the page closes.

| Field | Type | Purpose |
|-------|------|---------|
| `statuses` | `Record<string, ChapterJobStatus>` | Last known status per book |

| Action | What It Does |
|--------|-------------|
| `load(bookSlug)` | `chapterJob.status()`: a page that opens reads the job's progress or result. A failed read keeps the old value |
| `start(bookSlug)` | `chapterJob.start()`; rejects with the server's reason when it refuses |
| `stop(bookSlug)` | `chapterJob.stop()` |
| `listen()` | Subscribes to `chapterJob:event` once, however often it is called, and to `window`'s `spur:reconnected` event (fired by `bridge/web.ts` each time the socket comes back): push events sent while offline are lost, so it re-reads the status of every known book. When a running job ends, whether by a push or found by a re-read, it refreshes the pipeline, the file list and word count (open book only), and reloads the open chat if it is the job's conversation (the job's stream events carry a call ID the page never made) |

`usePhaseAction` uses it when `getRuntime().chapterJob` is true (browser only): the first-draft phase shows "Draft next chapter" / "Stop drafting" (two clicks, like Stop Auto Draft) and a progress row (stage, then "Chapter drafted", "Draft complete", "Draft failed" or "Draft stopped"). The row's `detail` line shows a failure reason or a skipped audit; `PipelineSpine` renders it. The desktop keeps Auto Draft.

### streamHandler (utility)

File: `stores/streamHandler.ts`

Shared stream event handler factory used by chatStore, modalChatStore, and pitchRoomStore. Encapsulates:
- `source`-based filter: primary guard uses `source === 'revision'` to skip revision queue events; falls back to `rev:` prefix check when `source` is absent (backwards compat)
- callId matching guard (prevents cross-call bleed)
- Recovery mode guard (when no callId is active)
- Optional `alwaysCheckConversationId` — modalChatStore and pitchRoomStore enable this; chatStore does not (allows mid-stream conversation switching)
- Event type dispatch to store-specific callbacks
- `onMaxTurnsResume?` callback for `maxTurnsResume` events (emitted by `AutoTurnResumer` during auto-resume). Optional — stores that don't wire it still see the `warning` event emitted alongside.

Stores initialize the handler via a lazy IIFE pattern to avoid circular TypeScript type inference.

### cliActivityStore

File: `stores/cliActivityStore.ts`

Tracks active CLI tool usage for the activity panel. Recovery polling uses module-level timer refs (`_activityRecoveryPollTimer`, `_activityRecoveryTimeout`) to prevent duplicate intervals on rapid view switches. `loadDiagnostics()` passes the call's `conversationId` to `context.getLastDiagnostics()` for per-conversation diagnostic lookup. A `modelResolved` event replaces the call's `model`/`modelLabel` (alias → "Opus 5.5" via `formatModelLabel`) and logs one `Model: …` entry. `useActiveCallSummary()` exposes `modelLabel`, which the StatusBar shows after the agent name. Failed and refused calls log `tool-error` entries with the error as detail; a subagent's entries start with `↳`; `CliCall.toolReport` adds the failure count to the `done` entry. `chatStore.toolReport` holds the same report for the reply being streamed, and goes on the error bubble when a run fails.

### quotaStore

File: `stores/quotaStore.ts`

| Field | Type | Purpose |
|-------|------|---------|
| `snapshots` | `QuotaSnapshot[]` | Latest quota per provider |

| Action | What It Does |
|--------|-------------|
| `init()` | Subscribes to `quota.onChanged`, loads `quota.get()`, runs one `refresh()` |
| `refresh()` | `quota.refresh()` — idle probe, no tokens |
| `destroy()` | Unsubscribes |

`StatusBar` calls `init()` on mount and `refresh()` every 10 minutes while no agent call is active. `components/StatusBar/quotaDisplay.ts` (`describeQuota`) turns a snapshot into `5h 30% · wk 29%` parts: amber at 75%, red at 90% or in overage, and `reset` once `resetsAt` has passed (windows with only a text reset label, from the probe, are hidden after 30 minutes without a refresh). Nothing shows for accounts with no quota.

### cliUpdateStore

File: `stores/cliUpdateStore.ts`

Drives the Claude CLI update banner. `initListener()` subscribes to `chat:streamEvent` (all sources); an `error` whose message matches `parseClaudeCliVersionError` sets a `version-required` prompt (with `conversationId` when `source === 'chat'`, enabling retry). `checkReminder()` asks main via `claudeCli:checkUpdateReminder` and shows a `reminder` prompt when due. `runUpdate()` / `checkNow()` (Settings button → `manual` prompt) call `claudeCli:runUpdate` and store the `ClaudeCliUpdateResult`.

### fileChangeStore

File: `stores/fileChangeStore.ts`

Tracks file changes reported by the BookWatcher for UI refresh.

### modalChatStore

File: `stores/modalChatStore.ts`

State for modal chat overlays (e.g., hot-take, ad-hoc revision modal conversations). Has `_closeRequested` flag — when user clicks close during streaming, the modal auto-closes when the stream completes or errors.

### importStore

File: `stores/importStore.ts`

| Field | Type | Purpose |
|-------|------|---------|
| `step` | `'idle' \| 'loading' \| 'preview' \| 'importing' \| 'success' \| 'generating' \| 'generated' \| 'error'` | State machine phase |
| `preview` | `ImportPreview \| null` | Parsed chapter breakdown from file |
| `result` | `ImportResult \| null` | Committed book result |
| `error` | `string \| null` | Error message |
| `titleConflict` | `string` | Why `title` can't be used (#79); `''` when free. Shown under the Title field; Import is disabled while set |
| `generationSteps` | `SourceGenerationStep[]` | Per-step progress for source generation |

| Action | What It Does |
|--------|-------------|
| `startImport()` | Opens file dialog, calls preview, checks the detected title, transitions to `preview` |
| `updateTitle(title)` | Updates preview title, clears `titleConflict` |
| `updateAuthor(author)` | Updates preview author |
| `renameChapter(index, title)` | Renames a detected chapter |
| `mergeWithNext(index)` | Merges chapter with the following one |
| `removeChapter(index)` | Removes a detected chapter |
| `retryFailedGeneration()` | Reruns only the steps in `error`; other steps keep their status |
| `commitImport()` | Ignored while `importing`. Sets `importing`, re-checks the title (back to `preview` with `titleConflict` when taken), commits via bridge, transitions to `success` |
| `startGeneration()` | Starts source doc generation, subscribes to progress events |
| `reset()` | Cleans up generation listener, resets to idle |

### dataFolderImportStore

File: `stores/dataFolderImportStore.ts`

| Field | Type | Purpose |
|-------|------|---------|
| `step` | `'idle' \| 'loading' \| 'preview' \| 'importing' \| 'success' \| 'error'` | State machine phase |
| `preview` | `DataFolderPreview \| null` | Books in the source folder |
| `choices` | `Record<slug, { selected, action: 'import' \| 'rename', newTitle }>` | Per-book choice. Clashes default to unchecked + rename to "<title> (imported)". Already-imported books are locked off. |
| `copyAuthorProfile` / `copySeries` | `boolean` | Default on when the source has them |
| `result` | `DataFolderImportResult \| null` | Commit result |
| `error` | `string` | Error message |

| Action | What It Does |
|--------|-------------|
| `startImport()` | Folder picker → `dataFolderImport.preview` → builds default choices |
| `toggleBook(slug)` / `setAllSelected(bool)` | Selection (blocked books ignored) |
| `setNewTitle(slug, title)` | Edits a clash's new title |
| `commitImport()` | Sends import/rename/skip per book via bridge |
| `reset()` | Back to idle |

### seriesImportStore

File: `stores/seriesImportStore.ts`

| Field | Type | Purpose |
|-------|------|---------|
| `step` | `'idle' \| 'loading' \| 'preview' \| 'importing' \| 'success' \| 'error'` | State machine phase |
| `preview` | `SeriesImportPreview \| null` | All volumes with detected metadata |
| `result` | `SeriesImportResult \| null` | Committed series result |
| `error` | `string` | Error message |
| `seriesName` | `string` | Editable series name |
| `author` | `string` | Author applied to all volumes |
| `volumes` | `SeriesImportVolume[]` | Editable volume list with skip/reorder |
| `existingSeriesSlug` | `string \| null` | If adding to existing series |
| `titleProblems` | `Record<number, string>` | Why a volume's title can't be used (#79), keyed by `SeriesImportVolume.index`. Import is disabled while an included volume has one |

| Action | What It Does |
|--------|-------------|
| `startImport()` | Opens multi-select file dialog, previews all files, detects series name, checks titles |
| `refreshTitleProblems()` | `seriesImport.checkTitles` on the included volumes. A sequence counter drops answers older than the latest check; a failed check counts as no problems. Runs after every title edit, skip and move |
| `updateSeriesName(name)` | Updates the series name |
| `updateAuthor(author)` | Updates the author |
| `updateVolumeTitle(index, title)` | Edits a volume's title |
| `toggleVolumeSkip(index)` | Toggles skip and renumbers active volumes |
| `moveVolumeUp(index)` | Moves volume up and renumbers |
| `moveVolumeDown(index)` | Moves volume down and renumbers |
| `selectExistingSeries(slug)` | Selects existing series to add to |
| `commitImport()` | Ignored while `importing`. Sets `importing`, re-checks titles (back to `preview` on a problem), commits all non-skipped volumes via bridge |
| `reset()` | Resets to idle state |

### motifLedgerStore

File: `stores/motifLedgerStore.ts`

Manages motif ledger loading, saving, and tab state.

| Field | Type | Purpose |
|-------|------|---------|
| `isNormalizing` | `boolean` | True during CLI-based schema normalization |

| Action | What It Does |
|--------|-------------|
| `setNormalizing(val)` | Sets `isNormalizing` state (driven by `motifLedger:normalizing` push events) |

### queryStore

File: `stores/queryStore.ts`

Manages query submission tracker state for the active book. Loads tracker + letter files, handles target CRUD, letter generation streaming, bulk target research, and per-field AI fill.

| Field | Type | Purpose |
|-------|------|---------|
| `tracker` | `QueryTracker \| null` | Tracker for active book (null until loaded) |
| `letters` | `QueryLetter[]` | All query letter files for active book |
| `loading` | `boolean` | True during load |
| `generatingFor` | `string \| null` | Target ID being letter-generated (null when idle) |
| `streamBuffer` | `string` | Accumulating text from letter generation stream |
| `isGenerating` | `boolean` | True during letter generation |
| `isResearching` | `boolean` | True during bulk target research |
| `researchBuffer` | `string` | Accumulating text from research stream |
| `fillingFor` | `string \| null` | Target ID being field-filled (null when idle) |
| `error` | `string \| null` | Last error message |

| Action | What It Does |
|--------|-------------|
| `load(bookSlug)` | Fetches tracker + letters via bridge |
| `addTarget(bookSlug, target)` | Adds target via bridge, reloads |
| `updateTargetStatus(bookSlug, targetId, status, responseDate?)` | Updates status via bridge, reloads |
| `removeTarget(bookSlug, targetId)` | Removes target via bridge, reloads |
| `generateLetter(bookSlug, targetId)` | Generates letter via bridge, streams to `streamBuffer`, reloads |
| `researchTargets()` | Triggers Quill bulk research via bridge, streams to `researchBuffer`, reloads |
| `fillTargetField(targetId, field)` | Triggers Quill per-field fill via bridge, reloads |
| `readLetter(bookSlug, targetSlug)` | Reads letter content via bridge |
| `saveLetter(bookSlug, targetSlug, content)` | Saves letter via bridge, reloads |
| `clear()` | Clears all state (book switch) |
| `initStreamListener()` | Subscribes to `query:onStream` events, routes `textDelta` to `streamBuffer` or `researchBuffer` based on active state, returns cleanup fn |

---

## Views

| View ID | Component | When Active |
|---------|-----------|-------------|
| `onboarding` | `OnboardingWizard` | First run, no CLI detected |
| `chat` | `ChatView` | Default — agent conversations |
| `files` | `FilesView` | File browser/reader/editor |
| `build` | `BuildView` | Manuscript export |
| `settings` | `SettingsView` | App preferences |
| `revision-queue` | `RevisionQueueView` | Revision session management |
| `pitch-room` | `PitchRoomView` | Free brainstorming |
| `motif-ledger` | `MotifLedgerView` | Motif/phrase tracking |
| `query-manager` | `QueryManagerView` | Query/submission tracking |

Routing: `viewStore.currentView` → conditional render in `App.tsx` via `AppLayout`.

Gate: `App.tsx` checks `settings.initialized` — if false, renders `OnboardingWizard` instead of `AppLayout`.

---

## Utilities

### runtime.ts

`getRuntime()` returns what the page may show. The desktop gets `DESKTOP_RUNTIME`. In a browser, `installWebBridge()` sets `window.__spurRuntime` from the server's `GET /api/runtime` before the app renders.

| Field | Browser value | Used by |
|-------|---------------|---------|
| `windowControls` | `false` | `TitleBar` (no window buttons, no traffic-light spacer) |
| `openFolders` | `false` | Open Folder / Open buttons in Settings, build outputs and the Explorer |
| `changeDataFolder` | `false` | Settings → Data Folder (shows `dataDirEnv` note) |
| `updateCli` | `false` | Settings update controls, `CliUpdateBanner` |
| `autoDraft` | `false` | `usePhaseAction` (first-draft primary button) |
| `chapterJob` | `true` | `usePhaseAction`, `chapterJobStore` ("Draft next chapter"). The desktop runtime has `false` and keeps Auto Draft |
| `webFetchLocked` | the server's `SPUR_ALLOW_WEB_FETCH` | Settings → Web Access (read-only when not `null`) |
| `sourceUrl` | the server's `sourceUrl` (`SPUR_SOURCE_URL`, else the project at the build's commit) | `TitleBar` "Source" link and Settings → About line (AGPL section 13, #94). The desktop has `null`: no link |
| `otherProviders` | `false` with `SPUR_CLAUDE_ONLY` (container, #74) | Settings → Providers (Claude CLI only, no Model Providers list), onboarding's backend and summary steps. The desktop has `true` |

### bridge/web.ts

| Export | Purpose |
|--------|---------|
| `WsTransport` | `BridgeTransport` over `/rpc`. Queues calls until the socket is open; reconnects with backoff (0.5 s to 10 s) and sends `resume` for pending calls; shows a "Reconnecting…" banner; reloads to the login page when the upgrade is refused with 401. `call(ch, args, uploads?)` also returns the call's downloads |
| `onReconnect(handler)` | Called each time the socket is back after a drop, not on the first connection. `installWebBridge()` turns it into a `spur:reconnected` event on `window` (`RECONNECTED_EVENT`) |
| `installWebBridge()` | Fetches the runtime, connects, builds `createNovelEngineApi(transport)`, replaces the dialog methods with uploads, downloads and in-page choices, hooks notifications (Web Notification, in-page notice when the constructor throws or permission is not granted) and sets `window.novelEngine` |

### utils/assetUrl.ts

| Export | Purpose |
|--------|---------|
| `coverUrl(slug, cacheBust?)` | `novel-asset://cover/<slug>` on desktop, `/asset/cover/<slug>` in the browser. Every cover link uses it; #100 adds book images here |

### utils/uuid.ts

| Export | Purpose |
|--------|---------|
| `newId()` | `crypto.randomUUID()` when it exists, otherwise a v4 UUID from `crypto.getRandomValues()`. Plain-HTTP pages have no `randomUUID`. Replaces every renderer call |

### utils/markdown.ts

| Export | Purpose |
|--------|---------|
| `renderMarkdown(source)` | `marked.parse` then `sanitizeHtml`. Every component that renders markdown into `dangerouslySetInnerHTML` uses it (chat bubbles, streaming and thinking blocks, chat modal, pitch room, revision panels, pitch preview, author profile, file preview, ProseViewer). |
| `sanitizeHtml(html)` | DOMPurify, HTML profile only; also drops form controls and `<style>`. Keeps `data-*` (ProseViewer's `data-line`). |

### utils/replyLinks.ts, openReference.ts, handleReplyLinkClick.ts

Links from chat replies to book locations (#117). Parses the reply as written; agent output is never rewritten.

| Export | Purpose |
|--------|---------|
| `findReplyReferences(text)` | Finds file paths (`chapters/02-x/draft.md`, with `:40` / `, line 40` / `(line 40)`), chapter + line (`ch 12, line 40`, `Chapter 3 line 7`, `ch12:40`) and `Task N`. Paths need a directory part; URLs, absolute and `..` paths are skipped. |
| `linkifyReplyHtml(html)` | DOM pass over sanitized reply HTML: wraps matches in `<a href="#" data-ne-ref=…>`. Skips `pre` and existing links; links inline `code`. |
| `refFromElement(el)` | Reads the reference back from a clicked link. |
| `chapterSlugForNumber(n, slugs)` | `12` → `12-the-end`; front matter (`00-…`) is never chapter 0. |
| `findTaskLine(content, n)` | 1-based line of `- [ ] **N.` in `project-tasks.md`. |
| `openReference(ref)` | Resolves a reference against `bookStore` and calls `openCompanionLocation()`. `Task N` reads `source/project-tasks.md` first. No-op without an active book. |
| `handleReplyLinkClick(event)` | `onClick` for a rendered reply; `MessageBubble` and `StreamingMessage` use it. Links are added only while a book is active. |

Importing the module sets marked's options once: `gfm`, `breaks`, `async: false`. Components no longer call `marked.setOptions`.

### utils/bookTitle.ts

| Export | Purpose |
|--------|---------|
| `findTitleConflictMessage(title)` | `books.findTitleConflict` → `describeBookTitleConflict()` message, or null when free. A failed lookup returns null (logged); `createBook` refuses a taken title anyway (#79) |
| `ipcErrorMessage(err, fallback?)` | Error message without Electron's `Error invoking remote method '…': Error:` prefix |
| `PitchToBookResult` | `{ ok: true, slug } \| { ok: false, message, takenTitle? }`. Returned by `promoteActivePitch` and `restorePitch` |

## Components

### common/

| File | Purpose |
|------|---------|
| `BookTitleModal.tsx` | Title prompt that stays open with the reason when the title can't be used (#79). Props: `heading`, `submitLabel`, `initialTitle`, `initialError`, `onSubmit(title) → Promise<message \| null>`, `onClose`. Editing clears the message; submit is disabled while one shows. Used for New Book (`LibraryView`) and "Choose another title" (`PitchRoomView`, `PitchRail`) |
| `AutoGrowTextarea.tsx` | Controlled textarea that starts `minLines` tall (default 5), grows with its content up to `maxLines` (default 14) and scrolls past that. Reads line height, padding and border from the computed style; forwards its ref. Used for the three reply boxes in `RevisionSessionPanel` (gate reply, panel chat, verification chat) (#194). |
| `ProseViewer.tsx` | Shared typeset markdown renderer (companion tabs, Manuscript reader) plus `useBookFile()` live file read. Font size from `settings.proseFontSize`; font family from `resolveProseFontStack(settings.proseFont, settings.proseFontCustom)`. `lineNumbers` prop renders via `renderWithLineNumbers()`: each top-level block is tagged `data-line` with its source line (top-level list items too, nested ones not), and `.ne-prose-lines` in `globals.css` draws the gutter. `focusLine={{line, nonce}}` tags lines without the gutter, scrolls to the last block starting at or before `line` and flashes it (`.ne-line-flash`); a module-level nonce stops a remounted viewer replaying an old request. ChapterTab and the Manuscript chapter reader pass `settings.showChapterLineNumbers`. |
| `Tooltip.tsx` | Reusable tooltip with portal rendering, configurable placement/delay, arrow, multi-line support. Suppressed during active tours via `useTourStore`. `aria-describedby` for accessibility. |
| `GuidedTourOverlay.tsx` | Spotlight-based tour overlay with CSS clip-path cutout, keyboard navigation, step popovers. Handles window resize + `ResizeObserver`. Auto-focuses Next button. `aria-modal`, `aria-live="polite"`. |

### Layout/

| File | Purpose |
|------|---------|
| `AppLayout.tsx` | Main shell: sidebar + content area, view routing. Renders `CliUpdateBanner` above `StatusBar`. `StreamManager` component initializes pitchRoomStore and helperStore stream listener lifecycles. Also renders `HelperButton` and `HelperPanel`. |
| `Sidebar.tsx` | Left panel: BookPanel + PitchHistory (pitch-room only) + bottom nav. No file tree — Explorer tab in FilesView replaces it. |
| `TitleBar.tsx` | Custom window title bar (traffic lights on macOS, buttons on Windows/Linux) |
| `ResizeHandle.tsx` | Vertical-edge drag handle (`side: left \| right`). Used by `PipelineSpine` and `RevisionQueueModal`. |

### Helper/

| File | Purpose |
|------|---------|
| `HelperButton.tsx` | Fixed-position floating help button (bottom-right, z-50). Blue-500 circle with question mark / X icon. |
| `HelperPanel.tsx` | Slide-up chat panel (fixed bottom-24 right-6, z-40). Header with reset/close, message list, text input. |
| `HelperMessageList.tsx` | Scrollable message list with auto-scroll. User messages right-aligned (blue-500), assistant left-aligned (zinc-100/800). Streaming with blinking cursor, thinking indicator, bouncing dots waiting state, empty state welcome. |

### Onboarding/

| File | Purpose |
|------|---------|
| `OnboardingWizard.tsx` | First-run wizard: detects Claude CLI/Codex CLI, model selection, author name/profile, initial setup. A taken first-book title (#79) keeps the ready step open with the reason; onboarding is not marked complete until the title is free |

### Settings/

| File | Purpose |
|------|---------|
| `SettingsView.tsx` | Full settings panel: built-in CLI status for Claude/Codex/Ollama, providers, primary/secondary model selection from the same `window.novelEngine.models.getAvailable()` provider groups, thinking, web access (`WebAccessSection` on the Writing tab: an `allowWebFetch` checkbox, on by default), theme, reading (font preset select with custom installed-font name and preview, prose font size stepper, chapter line-number toggle), author profile, usage stats, catalog export, data folder (`DataFolderSection`: current path and source from `dataFolder.get()`, Open/Change…/Use Default Folder; Change and Reset call `dataFolder.change()`/`reset()`, which show native confirms in main and restart the app; disabled under a `--data-dir`/env override), and agent prompts (`AgentPromptsSection`: prompts updated this launch and prompts the user edited, from `agents.promptSync()`, plus Open Prompts Folder). Data Folder and Agent Prompts sit on the Profile tab. About (Appearance tab) shows `APP_NAME` and `v{__APP_VERSION__}` (defined from `package.json` in `vite.renderer.config.ts` and the vitest jsdom project), credits the upstream project, and links to `APP_REPO_URL` and `UPSTREAM_REPO_URL`. UI copy (title bar, onboarding, Helper panel, chat modal) uses the product name Novel Engine Spur. Primary model changes switch the active provider; stale primary selections show a warning and visually fall back to the first available model until updated. Secondary model changes only persist `secondaryModel`. When the Claude CLI is installed and `fable` is not listed, Model Selection shows a "Check for Fable access" button (`FableAccessCheck`) with the last `lastFableProbe` result and a paid-credits warning; it calls `claudeCli.checkFableAccess()`, then reloads settings and models. Nothing probes automatically. Ollama copy points users to `ollama pull model-name` and `ollama list` for local discovery. |
| `ProviderSection.tsx` | Provider management: cards with status dots, active badge, active-provider switch, test connectivity, optional advanced endpoint override for Ollama CLI, endpoint field for llama-server, add/remove/toggle, "Add Provider" form |

### Sidebar/

| File | Purpose |
|------|---------|
| `BookPanel.tsx` | Persistent bookshelf replacing BookSelector dropdown. Icon toolbar (New Book, Shelved Pitches, Archived Books, Manage Series, Import), scrollable book cards with cover/title/status/wordcount/archive, series grouping via SeriesGroup. |
| `ImportChoiceModal.tsx` | Modal: choose between single book import or series wizard import |
| `SeriesGroup.tsx` | Collapsible series group header with volume list, gear icon for management |
| `PipelineTracker.tsx` | Visual 14-phase pipeline with status icons, advance/revert controls |
| `VoiceSetupButton.tsx` | Quick action to start voice profile setup with Verity |
| `HotTakeButton.tsx` | Quick action to launch Ghostlight hot take |
| `AdhocRevisionButton.tsx` | Quick action to start ad-hoc revision with Forge |
| `RevisionQueueButton.tsx` | Navigate to revision queue view |
| `CliActivityButton.tsx` | Toggle CLI activity panel |
| `PitchHistory.tsx` | Shows pitch conversation history |
| `PitchPreviewModal.tsx` | Preview modal for shelved pitches |
| `ShelvedPitchesPanel.tsx` | Lists and manages shelved pitches |

### Series/

| File | Purpose |
|------|---------|
| `SeriesModal.tsx` | Main series management modal — list/create/edit/bible modes |
| `SeriesForm.tsx` | Create/edit series name and description form |
| `VolumeList.tsx` | Volume ordering (up/down arrows), add/remove books, book picker |
| `SeriesBibleEditor.tsx` | Markdown editor with word count, save button, dirty indicator |

### Chat/

| File | Purpose |
|------|---------|
| `ChatView.tsx` | Full chat view with agent header, messages, input |
| `ChatInput.tsx` | Message input with quick actions and thinking budget controls. Optional `prefill: { text, nonce }` prop fills and focuses the textarea on each new nonce (same path as a quick-action pick) |
| `MessageBubble.tsx` | Single message with copy/save-to-file buttons |
| `ToolReport.tsx` | Failed calls, permission denials and subagent outcomes under a reply (`MessageBubble`, `StreamingMessage`) |
| `FileActivity.tsx` | Collapsed **Read n · Wrote n** list under a reply, grouped by folder, from `message.toolReport.files` (`MessageBubble`) |
| `MessageList.tsx` | Scrollable message history with auto-scroll |
| `StreamingMessage.tsx` | Live-updating message during CLI stream |
| `ThinkingBlock.tsx` | Collapsible thinking block display |
| `ThinkingBudgetSlider.tsx` | Per-message thinking budget override control |
| `AgentHeader.tsx` | Agent name, role, and color indicator |
| `ChatTitleBar.tsx` | Conversation title and metadata bar |
| `ConversationList.tsx` | Sidebar panel listing conversations for active book |
| `ChatModal.tsx` | Modal chat overlay for hot-take and ad-hoc revision |
| `QuickActions.tsx` | Pre-built prompt suggestions dropdown. `onSelect(prompt, label?)`: built-in actions pass their label, saved prompts none |

### Workbench/

| File | Purpose |
|------|---------|
| `WorkspaceView.tsx` | Workbench view: phase header plus chat ‖ companion split for the selected phase |
| `PhaseHeader.tsx` | Phase identity, artifact chips, stage quick-action chips (Hot Take / Ad Hoc Revisions / Voice Setup), primary phase action |
| `ChatPane.tsx` | Phase chat: conversation dropdown chip, ad-hoc banner, message list and compact `ChatInput`. Shows `PhaseStarterCard` on a fresh phase |
| `PhaseStarterCard.tsx` | Call-to-action card on a fresh phase (no conversation, or one with no messages): phase label, agent + role, description, and starter buttons from `getPhaseStarterActions()`. A pick fills the chat input like Quick actions and carries the action label (`ChatInput` sends `{ actionLabel, authorNote }` when the prompt is still intact at the start of the text; an edited prompt sends a plain message) (#111); with no conversation, it creates one first. Optional "Start a blank conversation". Hidden on read-only phases, ad-hoc conversations and while streaming |
| `SplitPane.tsx` | Chat ‖ companion split with draggable divider, reset and collapse |
| `CompanionPane.tsx` | Companion tab bar (`companion/` Sources, Chapter, Reports, Drafts, Explorer tabs and the Motif Ledger); `openCompanionDoc()`; `openCompanionLocation(path, line?)` picks the tab from the path (`companionTabForPath`), navigates to the workspace if needed, and queues the request until the pane mounts. `CompanionDocRequest` carries `line`; Chapter, Sources, Reports and Explorer tabs pass it to `ProseViewer.focusLine`. The Reports tab lists each agent's runs from `pipeline.runs` (newest first, labeled by run: "Read 2"; earlier versions open from their `-vN` file) and, below them, any report file no run lists. |
| `companion/DraftsTab.tsx` | Draft snapshots (#87): list with reason, date and size; Compare (chapters that differ from the manuscript or a later draft, each opening a `DiffViewer`); Restore, after a panel naming what is written back and removed. Calls `window.novelEngine.drafts`; re-reads on `fileChangeStore.revision`. No store of its own |
| `companion/ExplorerTab.tsx` | Book folder browser (`FileBrowser`) with breadcrumb and read-only preview. History and Edit (hands off to the manuscript editor) show for text files only; Edit is also hidden for Verity drafts. Non-text files (`isTextFilePath()` false) are never read: the preview shows name, type and size |
| `usePhaseConversations.ts` | Phase-scoped conversation list, auto-activation of the latest, create/select |

### PipelineSpine/

| File | Purpose |
|------|---------|
| `PipelineSpine.tsx` | Workspace's left panel: book header (cover, status, words, progress), phases grouped by `STAGES`, current-phase action card. Resizable (`novel-engine:pipeline-spine-width`). Collapses to a 44px rail of phase nodes (`novel-engine:pipeline-spine-collapsed`); the rail keeps selection, stage gaps and the tour targets, and drops names, the book header and the action card (#87). Rows come from `spineRows.ts`: legacy rows take their state from the plan, added runs sit after the legacy run they follow, finished passes of one kind collapse to one row with a count, proposed runs show **Approve** / **Decline**. **Add a pass** (`AddPassMenu`) sits under the spine when the book has a plan |
| `spineRows.ts`, `PassRows.tsx` | Row building (`stageRows`, `currentPlanRun`) and the pass rows: `CollapsedPassRow`, `ProposedRunRow`, `AddPassMenu` |
| `PhaseNode.tsx` | `PhaseNode`: one spine row (line, node, label, agent chip). `PhaseDot`: the rail's node-only button, named by `aria-label` and hover text. Both share `NodeMark` and the hover text |
| `stages.ts` | `STAGES`: the five stage groups with hardcoded phase IDs; `agentForPhase()` |
| `usePhaseAction.ts` | Shared current-phase action state (primary action, confirm gates, revision queue, auto-draft) for the spine card and `PhaseHeader` |

### Files/

| File | Purpose |
|------|---------|
| `FilesView.tsx` | Container: 5 tabs (Source, Chapters, Agents, Explorer, Motif Ledger). Browser mode renders tab-specific panels. Reader/editor mode overlays file content with tab bar still visible. |
| `FileBrowser.tsx` | Directory browser with grid/list layout, used by Explorer tab. `onFileSelect(path, entry?)` passes the clicked `FileEntry` (absent for the chapter Draft/Notes shortcuts) |
| `FileEditor.tsx` | Markdown editor with save/cancel, History toggle with split-panel `VersionHistoryPanel` |
| `FilesHeader.tsx` | Header with view mode toggles and "⇄ Find & Replace" button (`onFindReplace?` prop) |
| `SourcePanel.tsx` | Source files list, rendered directly in Source tab |
| `ChaptersPanel.tsx` | Chapter list with word counts, add/reorder/delete, rendered in Chapters tab |
| `AgentOutputPanel.tsx` | Agent output files grouped by agent, rendered in Agents tab |
| `DeleteConfirmModal.tsx` | Confirmation dialog for file/folder deletion |
| `FindReplaceModal.tsx` | Three-phase modal (input → preview → result) for bulk find & replace across chapter drafts. All state local — no Zustand store. Calls `window.novelEngine.findReplace.*`. |
| `DiffViewer.tsx` | Renders `FileDiff` as color-coded unified diff (green/red/neutral) |
| `VersionHistoryPanel.tsx` | Slide-over panel: version timeline, diff viewer, revert with confirmation |

### Manuscript/

| File | Purpose |
|------|---------|
| `ManuscriptView.tsx` | Manuscript screen: chapter rail plus Reader (chapter or full book) and Editor modes. Editor opens the selected draft, a chapter's notes, or a `filePath` from Explorer's Edit. A non-text `filePath` is never read or handed to `FileEditor`; the pane says it can't be edited |
| `ChapterRail.tsx` | Chapter rail (front matter, story chapters, back matter) with a per-row menu; `useChapterList()` |
| `UserEditsDiffModal.tsx` | Diff of the author's edits to a Verity draft since the latest agent baseline |

### Build/

| File | Purpose |
|------|---------|
| `BuildView.tsx` | Build progress log, output file listing, export ZIP |

### PitchRoom/

| File | Purpose |
|------|---------|
| `PitchRoomView.tsx` | Free brainstorming with Spark, draft management, promote/shelve/discard. A taken pitch title (#79) opens `BookTitleModal` ("Choose another title") |

### RevisionQueue/

| File | Purpose |
|------|---------|
| `RevisionQueueModal.tsx` | Floating revision queue panel (expanded / minimized bar / other-book badge). Expanded panel is anchored right and resizable from its left edge via `useResizeHandle` (480 px min, viewport − 32 px max, default 600 px, persisted under `novel-engine:revision-queue-width`; double-click resets). |
| `SessionCard.tsx` | Individual revision session display |
| `TaskProgress.tsx` | Task completion progress bar |
| `RevisionSessionPanel.tsx` | Expanded session detail panel. Gate bar: `confirm` → Approve, Approve All, Mark Complete, Skip; `choice` → Mark Complete, Skip, and a typed answer (no quick approvals). The live streaming bubble is hidden at a gate; the saved message shows the reply. |
| `QueueControls.tsx` | Queue mode selector (auto modes answer yes/no stops; choices pause), run/pause buttons |
| `index.ts` | Barrel export |

### MotifLedger/

| File | Purpose |
|------|---------|
| `MotifLedgerView.tsx` | Tabbed view container for motif ledger |
| `EntriesTab.tsx` | Motif entries list and editor |
| `SystemsTab.tsx` | Motif systems overview |
| `ForeshadowTab.tsx` | Foreshadow tracking (planted/paid-off/abandoned) |
| `MinorCharactersTab.tsx` | Minor character motif tracking |
| `FlaggedPhrasesTab.tsx` | Flagged phrase management |
| `StructuralTab.tsx` | Structural devices catalog |
| `AuditLogTab.tsx` | Chapter audit history |

### QueryManager/

| File | Purpose |
|------|---------|
| `QueryManagerView.tsx` | Book-scoped view: loads tracker, stats summary, target list with filters, add-target toggle, "Research Targets" button, ResearchPanel, letter preview modal |
| `TargetCard.tsx` | Single submission target card with status badge, per-field AI fill buttons (`AiFillButton`), inline status dropdown, generate/regenerate/view letter, remove |
| `AddTargetForm.tsx` | Inline form for adding a new target (name, type, contact, method, link, personalization, notes) |
| `ResearchPanel.tsx` | Streaming panel showing Quill's research progress with live text buffer and "Research again" button. Only visible when researching or after research completes. |
| `LetterPreview.tsx` | Modal overlay for viewing/editing a query letter with save support |
| `FilterBar.tsx` | Filter selectors: by method (email/form/QM/other), status (7 states), type (agent/publisher/platform) |

### Import/

| File | Purpose |
|------|---------|
| `ImportWizard.tsx` | Modal wizard for manuscript import. Renders per-step UI: loading spinner, preview (title/author inputs + chapter list), importing spinner, success (stats + "Open Book" / "Generate Source Documents"), generating (step checklist with progress), generated (summary), error (with retry). A taken title (#79) shows under the Title field and disables Import until edited. |
| `ChapterPreviewList.tsx` | Editable chapter list with inline title rename, word count badges, content preview snippets, "Merge ↓" and "×" actions, summary bar. Reads directly from `importStore`. |
| `ImportSeriesWizard.tsx` | Modal wizard for batch series import. Steps: loading, preview (series name/author/existing toggle + volume list), importing, success (per-volume breakdown), error. Import is disabled while an included volume has a title problem (#79). |
| `DataFolderImportWizard.tsx` | Modal wizard for importing books from another Novel Engine data folder (#37). Steps: loading, preview (book checklist with words/chapters/chats/history size, inline rename for clashes, series and author-profile toggles), importing, success (imported/not imported/warnings; Done opens the first imported book), error (with retry). Mounted in `AppLayout` `GlobalBookModals`. |
| `VolumePreviewList.tsx` | Editable volume list with inline title editing, reorder up/down arrows, skip toggles, chapter/word count badges, ambiguity warnings. `titleProblems` prop shows a per-volume reason (#79) under the title, hidden while the volume is skipped. |

### CliActivity/

| File | Purpose |
|------|---------|
| `CliActivityPanel.tsx` | Real-time tool-use activity panel |
| `constants.ts` | Activity display constants |

### CliUpdate/

| File | Purpose |
|------|---------|
| `CliUpdateBanner.tsx` | App-wide banner above the StatusBar, mounted in `AppLayout`. Owns the `cliUpdateStore` listener and runs the reminder check on mount. Buttons: Update Claude CLI / Check for updates, Don't remind me (sets `claudeCliUpdateReminder: false`), Try again (`busy`), Retry message (chat only — resends the conversation's last user message, shown only when the CLI is now at or above the required version), Close. Shows `claude update` output in a collapsible block, and the manual command when the update fails or leaves the CLI below the required version. |

### ErrorBoundary/

| File | Purpose |
|------|---------|
| `ErrorBoundary.tsx` | React error boundary with fallback UI |

---

## Hooks

| File | Purpose |
|------|---------|
| `useResizeHandle.ts` | Horizontal drag-to-resize with min/max clamp and localStorage persistence. Used by `PipelineSpine` and `RevisionQueueModal`. |
| `useVerticalResize.ts` | Vertical drag-to-resize for panels |
| `useRevisionQueueEvents.ts` | Subscribes to revision queue IPC events |
| `useRotatingStatus.ts` | Rotates fun status messages on an interval |
| `useProseZoom.ts` | Ctrl/Cmd + wheel, Ctrl/Cmd + `=`/`-`/`0` adjust `proseFontSize`. Updates `settingsStore` at once and persists debounced (400 ms). Mounted in `App.tsx`. |
| `useTheme.ts` | Syncs Tailwind dark mode class with settings theme |
| `useTooltip.ts` | Tooltip positioning hook — manages show/hide delay, `getBoundingClientRect` positioning, viewport clamping |

## Tours

Directory: `src/renderer/tours/`

| File | Purpose |
|------|---------|
| `tourDefinitions.ts` | `Record<TourId, TourStep[]>` — step arrays for 3 tours: welcome (6 steps), first-book (3 steps), pipeline-intro (7 steps). The pipeline-intro overview step builds its phase count and first/last phase labels from `PIPELINE_PHASES`. `tourDefinitions.test.ts` checks it |

---

## Styling

File: `styles/globals.css`

- Tailwind CSS v4 base import
- Dark theme using zinc scale: 950 (bg), 900 (sidebar), 800 (cards), 700 (borders), 100 (text)
- Blue-500 for interactive elements
- Amber for thinking blocks
- Green for success states
- Red for errors
- Custom scrollbar styles
- Typography plugin for markdown rendering
