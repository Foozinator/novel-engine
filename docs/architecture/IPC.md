# IPC — Channels, Preload Bridge, Handler Registry

> Last updated: 2026-12-19 (#74, #162)

Everything in `src/main/ipc/`, `src/preload/`, `src/bridge/` and `src/server/`. Thin adapter layer between application services and the renderer. Two transports carry the same channels: Electron IPC (desktop) and a WebSocket (headless server, #73).

**Sender check:** `registerIpcHandlers(services, paths, hooks)` takes `paths.isAppUrl` (from `createAppUrlMatcher`, `src/main/appUrl.ts`). Every channel below is registered through a local `handle()` wrapper that throws `Refused <channel>: the call did not come from the app window` unless `event.senderFrame.url` is the app's entry page (packaged: the exact `index.html`, compared as a decoded file path; dev: the Vite server origin).

---

## Channels

### settings:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `settings:load` | invoke | `settingsService.load()` | `AppSettings` |
| `settings:detectClaudeCli` | invoke | `settingsService.detectClaudeCli()` | `boolean` |
| `settings:detectCodexCli` | invoke | `settingsService.detectCodexCli()`; `false` without running it if `CODEX_CLI_ENABLED` is off | `boolean` |
| `settings:detectOllamaCli` | invoke | `settingsService.detectOllamaCli()` | `boolean` |
| `settings:update` | invoke | `settingsService.update(partial)` + syncs `nativeTheme.themeSource` | `void` |
| `settings:getAvailableModels` | invoke | `providerRegistry.listAllModels()` | `ModelInfo[]` |
| `settings:saveAuthorProfile` | invoke | `fs.writeFile(profilePath, content)` | `void` |
| `settings:loadAuthorProfile` | invoke | `fs.readFile(profilePath)` | `string` |

### claudeCli:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `claudeCli:checkUpdateReminder` | invoke | `claudeCliUpdate.checkReminder()` — due when the reminder is on, the CLI is installed, and the last offer was ≥ 7 days ago (records the offer time) | `ClaudeCliUpdateReminder` |
| `claudeCli:runUpdate` | invoke | `claudeCliUpdate.runUpdate()` — runs `claude update` unless a Claude CLI process is active (`busy`) | `ClaudeCliUpdateResult` |
| `claudeCli:checkFableAccess` | invoke | `fableAccess.check()` — on-demand Fable probe (billed when it succeeds); adds Fable to the Claude CLI models when available | `FableProbeResult` |

### quota:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `quota:get` | invoke | `quota.getSnapshots()` | `QuotaSnapshot[]` |
| `quota:refresh` | invoke | `quota.refresh()` — runs `claude -p /usage`; no model call, no tokens | `QuotaSnapshot[]` |

### providers:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `providers:list` | invoke | `providerRegistry.listProviders()` | `ProviderConfig[]` |
| `providers:getConfig` | invoke | `providerRegistry.getProviderConfig(providerId)` | `ProviderConfig \| null` |
| `providers:add` | invoke | Creates `OpenAiCompatibleProvider`, registers with registry | `void` |
| `providers:update` | invoke | `providerRegistry.updateProviderConfig(providerId, partial)` | `void` |
| `providers:remove` | invoke | `providerRegistry.removeProvider(providerId)` | `void` |
| `providers:checkStatus` | invoke | `providerRegistry.checkProviderStatus(providerId)` | `ProviderStatus` |
| `providers:setDefault` | invoke | `registry.setDefaultProvider(providerId)` + `settings.update({ activeProviderId })` | `void` |

### agents:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `agents:list` | invoke | `agentService.loadAll()` → strips systemPrompt | `AgentMeta[]` |
| `agents:get` | invoke | `agentService.load(name)` → strips systemPrompt | `AgentMeta` |
| `agents:promptSync` | invoke | `paths.promptSync` from this launch's `ensureAgents()` + `custom-agents` path | `PromptSyncStatus` |

### drafts:* (#87)

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `drafts:list` | invoke | `drafts.list(bookSlug)` | `DraftSummary[]` |
| `drafts:compare` | invoke | `drafts.compare(bookSlug, from, to)` (`from` a positive integer, `to` one or `'current'`) | `DraftChapterChange[]` |
| `drafts:diff` | invoke | `drafts.chapterDiff(bookSlug, from, to, chapterSlug)` | `DraftChapterDiff` |
| `drafts:restore` | invoke | `drafts.restore(bookSlug, draft)`. Rejects while an agent works on the book | `DraftRestoreResult` |

### dataFolder:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `dataFolder:get` | invoke | `paths.dataFolder` | `DataFolderInfo` |
| `dataFolder:change` | invoke | `chooseDataFolder()` (picker + native confirm) → writes pointer → `relaunch()`. Refused (`false`) under a flag/env override | `boolean` (false = cancelled) |
| `dataFolder:reset` | invoke | `resetDataFolder()` (native confirm) → pointer `dataDir: null` → `relaunch()`. Only when source is `pointer` | `boolean` (false = cancelled) |

### books:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `books:list` | invoke | `fs.listBooks()` | `BookSummary[]` |
| `books:getActiveSlug` | invoke | `fs.getActiveBookSlug()` | `string` |
| `books:setActive` | invoke | `fs.setActiveBook(slug)` + triggers watcher switch | `void` |
| `books:create` | invoke | `fs.createBook(title, authorName)` + triggers watcher switch. Rejects a taken title (#79) | `BookMeta` |
| `books:findTitleConflict` | invoke | `fs.findTitleConflict(title)` | `BookTitleConflict \| null` |
| `books:getMeta` | invoke | `fs.getBookMeta(slug)` | `BookMeta` |
| `books:updateMeta` | invoke | `fs.updateBookMeta(slug, partial)` | `BookMeta` |
| `books:wordCount` | invoke | `fs.countWordsPerChapter(slug)` | `{slug, wordCount}[]` |
| `books:uploadCover` | invoke | `dialog.showOpenDialog()` → `fs.saveCoverImage()` | `string \| null` |
| `books:getCoverImagePath` | invoke | `fs.getCoverImageAbsolutePath(slug)` | `string \| null` |
| `books:getAbsolutePath` | invoke | `fs.getAbsolutePath(bookSlug, relativePath)` — throws on a bad slug or a path outside the book | `string` |
| `books:archive` | invoke | `fs.archiveBook(slug)` | `void` |
| `books:unarchive` | invoke | `fs.unarchiveBook(slug)` + triggers watcher switch | `BookMeta` |
| `books:listArchived` | invoke | `fs.listArchivedBooks()` | `BookSummary[]` |

### import:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `import:selectFile` | invoke | `dialog.showOpenDialog()` — file picker for .md/.markdown/.docx | `string \| null` |
| `import:preview` | invoke | `manuscriptImport.preview(filePath)` | `ImportPreview` |
| `import:commit` | invoke | `manuscriptImport.commit(config)` + triggers `onActiveBookChanged` | `ImportResult` |
| `import:generateSources` | invoke (`bookSlug, stepIndexes?`) | `sourceGeneration.generate()` — broadcasts progress via `import:generationProgress` | `void` |
| `import:selectFiles` | invoke | `dialog.showOpenDialog()` — multi-select file picker for .md/.markdown/.docx | `string[] \| null` |
| `import:seriesPreview` | invoke | `seriesImport.preview(filePaths)` | `SeriesImportPreview` |
| `import:seriesCheckTitles` | invoke | `seriesImport.checkTitles(volumes)` | `SeriesImportTitleProblem[]` |
| `import:seriesCommit` | invoke | `seriesImport.commit(config)` + triggers `onActiveBookChanged` for first volume. Rejects the batch when a title is taken (#79) | `SeriesImportResult` |
| `import:selectDataFolder` | invoke | `dialog.showOpenDialog({ properties: ['openDirectory'] })` | `string \| null` |
| `import:dataFolderPreview` | invoke | `dataFolderImport.preview(sourcePath)` | `DataFolderPreview` |
| `import:dataFolderCommit` | invoke | `dataFolderImport.commit(config)` | `DataFolderImportResult` |

### files:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `files:read` | invoke | `fs.readFile(bookSlug, path)` | `string` |
| `files:write` | invoke | `fs.writeFile(bookSlug, path, content)` + auto-snapshot via `version.snapshotContent(source='user')`. Rejects, with no snapshot, when the target is an existing binary file | `void` |
| `files:exists` | invoke | `fs.fileExists(bookSlug, path)` | `boolean` |
| `files:listDir` | invoke | `fs.listDirectory(bookSlug, path?)` | `FileEntry[]` (files include `size`) |
| `files:delete` | invoke | `fs.deletePath(bookSlug, relativePath)` | `void` |

### versions:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `versions:getHistory` | invoke | `version.getHistory(bookSlug, filePath, limit, offset)` | `FileVersionSummary[]` |
| `versions:getVersion` | invoke | `version.getVersion(versionId)` | `FileVersion \| null` |
| `versions:getDiff` | invoke | `version.getDiff(oldVersionId, newVersionId)` | `FileDiff` |
| `versions:revert` | invoke | `version.revertToVersion(bookSlug, filePath, versionId)` + broadcasts `chat:filesChanged` | `FileVersion` |
| `versions:getCount` | invoke | `version.getVersionCount(bookSlug, filePath)` | `number` |
| `versions:snapshot` | invoke | `version.snapshotFile(bookSlug, filePath, source)` | `FileVersion \| null` |

### chat:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `chat:createConversation` | invoke | `chatService.createConversation(params)` | `Conversation` |
| `chat:getConversations` | invoke | `chatService.getConversations(bookSlug)` | `Conversation[]` |
| `chat:getMessages` | invoke | `chatService.getMessages(conversationId)` | `Message[]` |
| `chat:deleteConversation` | invoke | `db.deleteConversation(conversationId)` | `void` |
| `chat:send` | invoke | `chatService.sendMessage(params)` → streams events via broadcast | `void` |
| `chat:abort` | invoke | `chatService.abortStream(conversationId)` | `void` |
| `chat:isCliIdle` | invoke | `chatService.isCliIdle(bookSlug?)` | `boolean` |
| `chat:getActiveStream` | invoke | `chatService.getActiveStream()` | `ActiveStreamInfo \| null` |
| `chat:getActiveStreamForBook` | invoke | `chatService.getActiveStreamForBook(bookSlug)` | `ActiveStreamInfo \| null` |
| `chat:getOrphanedSessions` | invoke | `chatService.getRecoveredOrphans()` | `StreamSessionRecord[]` |

### pipeline:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `pipeline:detect` | invoke | `pipeline.detectPhases(bookSlug)` | `PipelinePhase[]` |
| `pipeline:runs` | invoke | `runLog.listRuns(bookSlug)` | `RunSummary[]` |
| `pipeline:plan` | invoke | `pipeline.getPlan(bookSlug)` | `PlanRun[]` |
| `pipeline:addPass` | invoke | `pipeline.addPass(bookSlug, kind)` (kind must be in `ADDABLE_PASS_KINDS`) | `void` |
| `pipeline:approveRun` | invoke | `pipeline.approveRun(bookSlug, runId)` | `void` |
| `pipeline:declineRun` | invoke | `pipeline.declineRun(bookSlug, runId)` | `void` |
| `pipeline:getActive` | invoke | `pipeline.getActivePhase(bookSlug)` | `PipelinePhase \| null` |
| `pipeline:markPhaseComplete` | invoke | `pipeline.markPhaseComplete(bookSlug, phaseId)` | `void` |
| `pipeline:completeRevision` | invoke | `pipeline.completeRevision(bookSlug)` | `void` |
| `pipeline:confirmAdvancement` | invoke | `pipeline.confirmPhaseAdvancement(bookSlug, phaseId)` | `void` |
| `pipeline:revertPhase` | invoke | `pipeline.revertPhase(bookSlug, phaseId)` | `void` |

### build:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `build:run` | invoke | `build.build(bookSlug, progressCallback)` + fires OS notification | `BuildResult` |
| `build:isPandocAvailable` | invoke | `build.isPandocAvailable()` | `boolean` |
| `build:exportZip` | invoke | `dialog.showSaveDialog()` → creates ZIP of dist/ | `string \| null` |

### catalog:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `catalog:exportZip` | invoke | `dialog.showSaveDialog()` → creates ZIP of entire books/ directory | `string \| null` |

### usage:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `usage:summary` | invoke | `usage.getSummary(bookSlug?)` | `UsageSummary` |
| `usage:byConversation` | invoke | `usage.getByConversation(conversationId)` | `UsageRecord[]` |

### context:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `context:getLastDiagnostics` | invoke | `chatService.getLastDiagnostics(conversationId?)` | `ContextDiagnostics \| null` |

### verity:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `verity:auditChapter` | invoke | `chatService.auditChapter(params)` | `AuditResult \| null` |
| `verity:fixChapter` | invoke | `chatService.fixChapter(params)` | `void` |
| `verity:fixChapterWithAudit` | invoke | `chatService.fixChapter(params)` with parsed audit result | `void` |
| `verity:runMotifAudit` | invoke | `chatService.runMotifAudit(params)` | `void` |

### chapterJob:* (#73)

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `chapterJob:start` | invoke | `chapterJob.start(bookSlug)`. Rejects when a job is running or an agent is working on the book | `ChapterJobStatus` (running) |
| `chapterJob:status` | invoke | `chapterJob.getStatus(bookSlug)` | `ChapterJobStatus` |
| `chapterJob:stop` | invoke | `chapterJob.stop(bookSlug)` | `void` |

`chat:send` and the `verity:*` channels run through `createChapterSteps()` (`src/main/chapterSteps.ts`), the same code the job uses for its agent calls.

### hot-take:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `hot-take:start` | invoke | Creates Ghostlight conversation → fires `sendMessage` in background | `{ conversationId, callId }` |

### adhoc-revision:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `adhoc-revision:start` | invoke | Creates Forge conversation → fires `sendMessage` in background | `{ conversationId, callId }` |

### pitches:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `pitches:list` | invoke | `fs.listShelvedPitches()` | `ShelvedPitchMeta[]` |
| `pitches:read` | invoke | `fs.readShelvedPitch(slug)` | `ShelvedPitch` |
| `pitches:delete` | invoke | `fs.deleteShelvedPitch(slug)` | `void` |
| `pitches:shelve` | invoke | `fs.shelvePitch(bookSlug, logline?)` | `ShelvedPitchMeta` |
| `pitches:restore` | invoke | `fs.restorePitch(pitchSlug, title?)` + triggers watcher switch. A non-string `title` is dropped | `BookMeta` |

### pitchRoom:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `pitchRoom:listDrafts` | invoke | `fs.listPitchDrafts()` | `PitchDraft[]` |
| `pitchRoom:getDraft` | invoke | `fs.getPitchDraft(convId)` | `PitchDraft \| null` |
| `pitchRoom:readContent` | invoke | `fs.readPitchDraftContent(convId)` | `string` |
| `pitchRoom:promote` | invoke | `fs.promotePitchToBook(convId, title?)` + triggers watcher switch. A non-string `title` is dropped | `BookMeta` |
| `pitchRoom:shelve` | invoke | `fs.shelvePitchDraft(convId, logline?)` | `ShelvedPitchMeta` |
| `pitchRoom:discard` | invoke | `fs.deletePitchDraft(convId)` + `db.deleteConversation(convId)` | `void` |

### revision:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `revision:loadPlan` | invoke | `revisionQueue.loadPlan(bookSlug)` | `RevisionPlan` |
| `revision:clearCache` | invoke | `revisionQueue.clearCache(bookSlug)` | `void` |
| `revision:runSession` | invoke | `revisionQueue.runSession(planId, sessionId)` | `void` |
| `revision:resumeSession` | invoke | `revisionQueue.resumeSession(planId, sessionId)` | `void` |
| `revision:runAll` | invoke | `revisionQueue.runAll(planId, selectedIds?)` | `void` |
| `revision:respondToGate` | invoke | `revisionQueue.respondToGate(planId, sessionId, action, message?)` — `action`: `approve`, `approve-all`, `reply`, `complete`, `skip`, `retry` | `void` |
| `revision:approveSession` | invoke | `revisionQueue.approveSession(planId, sessionId)` | `void` |
| `revision:rejectSession` | invoke | `revisionQueue.rejectSession(planId, sessionId)` | `void` |
| `revision:skipSession` | invoke | `revisionQueue.skipSession(planId, sessionId)` | `void` |
| `revision:pause` | invoke | `revisionQueue.pause(planId)` | `void` |
| `revision:setMode` | invoke | `revisionQueue.setMode(planId, mode)` | `void` |
| `revision:getPlan` | invoke | `revisionQueue.getPlan(planId)` | `RevisionPlan \| null` |
| `revision:getQueueStatus` | invoke | `revisionQueue.getQueueStatus(bookSlug)` | `QueueStatus` |
| `revision:startVerification` | invoke | `revisionQueue.startVerification(planId)` | `string` |

### motifLedger:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `motifLedger:load` | invoke | `motifLedger.load(bookSlug)` | `MotifLedger` |
| `motifLedger:save` | invoke | `motifLedger.save(bookSlug, ledger)` | `void` |
| `motifLedger:getUnauditedChapters` | invoke | `motifLedger.getUnauditedChapters(bookSlug)` | `string[]` |

### shell:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `shell:openExternal` | invoke | `host.openExternal(url)` for `https:` and `mailto:` URLs; throws otherwise | `void` |
| `shell:openPath` | invoke | `host.openPath(absolutePath)` for an absolute path in the books folder, or a file saved through the `build:exportZip`/`catalog:exportZip` save dialog this session; throws otherwise | `string` |

### window:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `window:minimize` | send (fire-and-forget) | `host.windowControl('minimize', ctx)` | — |
| `window:maximize` | send (fire-and-forget) | `host.windowControl('maximize', ctx)` (toggles) | — |
| `window:close` | send (fire-and-forget) | `host.windowControl('close', ctx)` | — |
| `window:isMaximized` | invoke | `host.isWindowMaximized(ctx)` | `boolean` |

### series:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `series:list` | invoke | `seriesService.listSeries()` | `SeriesSummary[]` |
| `series:get` | invoke | `seriesService.getSeries(slug)` | `SeriesMeta \| null` |
| `series:create` | invoke | `seriesService.createSeries(name, description?)` | `SeriesMeta` |
| `series:update` | invoke | `seriesService.updateSeries(slug, partial)` | `SeriesMeta` |
| `series:delete` | invoke | `seriesService.deleteSeries(slug)` | `void` |
| `series:addVolume` | invoke | `seriesService.addVolume(seriesSlug, bookSlug, volumeNumber?)` | `SeriesMeta` |
| `series:removeVolume` | invoke | `seriesService.removeVolume(seriesSlug, bookSlug)` | `SeriesMeta` |
| `series:reorderVolumes` | invoke | `seriesService.reorderVolumes(seriesSlug, orderedSlugs)` | `SeriesMeta` |
| `series:getForBook` | invoke | `seriesService.getSeriesForBook(bookSlug)` | `SeriesMeta \| null` |
| `series:readBible` | invoke | `seriesService.readSeriesBible(seriesSlug)` | `string` |
| `series:writeBible` | invoke | `seriesService.writeSeriesBible(seriesSlug, content)` | `void` |

### helper:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `helper:getOrCreateConversation` | invoke | `helperService.getOrCreateConversation()` | `Conversation` |
| `helper:getMessages` | invoke | `helperService.getMessages(conversationId)` | `Message[]` |
| `helper:send` | invoke | `helperService.sendMessage({ message, conversationId, callId })` | `void` (streams via `chat:streamEvent`) |
| `helper:abort` | invoke | `helperService.abortStream(conversationId)` | `void` |
| `helper:reset` | invoke | `helperService.resetConversation()` | `void` |

### findReplace:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `findReplace:preview` | invoke | `findReplaceService.preview(bookSlug, searchTerm, options)` | `FindReplacePreviewResult` |
| `findReplace:apply` | invoke | `findReplaceService.apply(params)` | `FindReplaceApplyResult` |

### query:*

| Channel | Direction | Handler | Returns |
|---------|-----------|---------|---------|
| `query:loadTracker` | invoke | `queryService.loadTracker(bookSlug)` | `QueryTracker` |
| `query:saveTracker` | invoke | `queryService.saveTracker(bookSlug, tracker)` | `void` |
| `query:addTarget` | invoke | `queryService.addTarget(bookSlug, target)` | `QueryTarget` |
| `query:updateTargetStatus` | invoke | `queryService.updateTargetStatus(bookSlug, targetId, status, responseDate?)` | `void` |
| `query:removeTarget` | invoke | `queryService.removeTarget(bookSlug, targetId)` | `void` |
| `query:generateLetter` | invoke | `queryService.generateQueryLetter(bookSlug, targetId, onEvent)` — streams via `query:onStream` + `chat:streamEvent` | `QueryLetter` |
| `query:listLetters` | invoke | `queryService.listQueryLetters(bookSlug)` | `QueryLetter[]` |
| `query:readLetter` | invoke | `queryService.readQueryLetter(bookSlug, targetSlug)` | `string` |
| `query:saveLetter` | invoke | `queryService.saveQueryLetter(bookSlug, targetSlug, content)` | `void` |
| `query:researchTargets` | invoke | `queryService.researchTargets(bookSlug, onStream)` | `QueryResearchResult` (streams via `query:onStream` + `chat:streamEvent`) |
| `query:fillTargetField` | invoke | `queryService.fillTargetField(bookSlug, targetId, field, onStream)` | `QueryFieldFillResult` (streams via `query:onStream` + `chat:streamEvent`) |

---

## Push Events

Events from main → renderer (not request/response).

| Event | Payload | Emitter |
|-------|---------|---------|
| `chat:streamEvent` | `StreamEvent & { callId, conversationId, source?: StreamEventSource }` | ChatService during CLI streaming — broadcast to all windows via `isWebContentsAlive()` guard (skips disposed render frames). `source` discriminates origin (`'chat'`, `'auto-draft'`, `'hot-take'`, `'adhoc-revision'`, `'revision'`, `'audit'`, `'fix'`, `'motif-audit'`, `'query'`). |
| `chat:filesChanged` | `string[], bookSlug?` | BookWatcher on file change, or post-sendMessage |
| `books:changed` | (none) | BooksDirWatcher on folder add/remove |
| `quota:changed` | `QuotaSnapshot[]` | QuotaService when a call's `rate_limit_event` or an idle refresh records a snapshot |
| `build:progress` | `string` | BuildService during Pandoc execution |
| `revision:event` | `RevisionQueueEvent` | RevisionQueueService during queue processing |
| `window:maximized` | (none) | Main window maximize event |
| `window:unmaximized` | (none) | Main window unmaximize event |
| `import:generationProgress` | `SourceGenerationEvent` | SourceGenerationService during multi-agent source generation |
| `motifLedger:normalizing` | `status: 'started' \| 'done' \| 'error', error?: string` | MotifLedgerService during CLI schema normalization |
| `chapterJob:event` | `ChapterJobStatus` | ChapterDraftJobService on every status change (via `composeApp`), to every client |
| `query:onStream` | `StreamEvent` | QueryService during Quill streaming (letter generation, target research, field fill) — sent to all windows. Also broadcast on `chat:streamEvent` with `source: 'query'` for CLI Activity panel visibility. |

---

## Preload Bridge Shape

`createNovelEngineApi(transport)` in `src/bridge/api.ts` builds the object. `src/preload/index.ts` passes it an `ipcRenderer` transport and exposes the result as `window.novelEngine` via `contextBridge.exposeInMainWorld`; the browser build (`src/renderer/bridge/web.ts`) passes it a WebSocket transport. A `BridgeTransport` is `{ invoke(channel, ...args), send(channel, ...args), on(channel, cb) → unsubscribe }`. The shape below is identical on both:

```typescript
window.novelEngine: {
  settings: {
    load(): Promise<AppSettings>
    detectClaudeCli(): Promise<boolean>
    detectCodexCli(): Promise<boolean>
    detectOllamaCli(): Promise<boolean>
    update(partial: Partial<AppSettings>): Promise<void>
    saveAuthorProfile(content: string): Promise<void>
    loadAuthorProfile(): Promise<string>
  }

  claudeCli: {
    checkUpdateReminder(): Promise<ClaudeCliUpdateReminder>
    runUpdate(): Promise<ClaudeCliUpdateResult>
    checkFableAccess(): Promise<FableProbeResult>
  }

  quota: {
    get(): Promise<QuotaSnapshot[]>
    refresh(): Promise<QuotaSnapshot[]>
    onChanged(cb: (snapshots: QuotaSnapshot[]) => void): () => void
  }

  agents: {
    list(): Promise<AgentMeta[]>
    get(name: AgentName): Promise<AgentMeta>
    promptSync(): Promise<PromptSyncStatus>
  }

  drafts: {
    list(bookSlug): Promise<DraftSummary[]>;
    compare(bookSlug, from, to): Promise<DraftChapterChange[]>;
    diff(bookSlug, from, to, chapterSlug): Promise<DraftChapterDiff>;
    restore(bookSlug, draft): Promise<DraftRestoreResult>;
  };
  dataFolder: {
    get(): Promise<DataFolderInfo>
    change(): Promise<boolean>   // restarts the app on success
    reset(): Promise<boolean>    // restarts the app on success
  }

  books: {
    list(): Promise<BookSummary[]>
    getActiveSlug(): Promise<string>
    setActive(slug: string): Promise<void>
    create(title: string): Promise<BookMeta>
    findTitleConflict(title: string): Promise<BookTitleConflict | null>
    getMeta(slug: string): Promise<BookMeta>
    updateMeta(slug: string, partial: Partial<BookMeta>): Promise<BookMeta>
    wordCount(slug: string): Promise<{slug: string, wordCount: number}[]>
    uploadCover(bookSlug: string): Promise<string | null>
    getCoverImagePath(bookSlug: string): Promise<string | null>
    getAbsolutePath(bookSlug: string, relativePath: string): Promise<string>
    archive(slug: string): Promise<void>
    unarchive(slug: string): Promise<BookMeta>
    listArchived(): Promise<BookSummary[]>
    onChanged(callback: () => void): () => void   // returns cleanup fn
  }

  import: {
    selectFile(): Promise<string | null>
    preview(filePath: string): Promise<ImportPreview>
    commit(config: ImportCommitConfig): Promise<ImportResult>
    generateSources(bookSlug: string): Promise<void>
    onGenerationProgress(callback: (event: SourceGenerationEvent) => void): () => void
  }

  dataFolderImport: {
    selectFolder(): Promise<string | null>
    preview(sourcePath: string): Promise<DataFolderPreview>
    commit(config: DataFolderImportConfig): Promise<DataFolderImportResult>
  }

  seriesImport: {
    selectFiles(): Promise<string[] | null>
    preview(filePaths: string[]): Promise<SeriesImportPreview>
    checkTitles(volumes: { volumeNumber: number; title: string }[]): Promise<SeriesImportTitleProblem[]>
    commit(config: SeriesImportCommitConfig): Promise<SeriesImportResult>
  }

  files: {
    read(bookSlug: string, path: string): Promise<string>
    write(bookSlug: string, path: string, content: string): Promise<void>
    exists(bookSlug: string, path: string): Promise<boolean>
    listDir(bookSlug: string, path?: string): Promise<FileEntry[]>
    delete(bookSlug: string, relativePath: string): Promise<void>
  }

  versions: {
    getHistory(bookSlug: string, filePath: string, limit?: number, offset?: number): Promise<FileVersionSummary[]>
    getVersion(versionId: number): Promise<FileVersion | null>
    getDiff(oldVersionId: number | null, newVersionId: number): Promise<FileDiff>
    revert(bookSlug: string, filePath: string, versionId: number): Promise<FileVersion>
    getCount(bookSlug: string, filePath: string): Promise<number>
    snapshot(bookSlug: string, filePath: string, source: FileVersionSource): Promise<FileVersion | null>
  }

  chat: {
    createConversation(params): Promise<Conversation>
    getConversations(bookSlug: string): Promise<Conversation[]>
    getMessages(conversationId: string): Promise<Message[]>
    deleteConversation(conversationId: string): Promise<void>
    send(params: SendMessageParams): Promise<void>
    abort(conversationId: string): Promise<void>
    isCliIdle(bookSlug?: string): Promise<boolean>
    getActiveStream(): Promise<ActiveStreamInfo | null>
    getActiveStreamForBook(bookSlug: string): Promise<ActiveStreamInfo | null>
    getOrphanedSessions(): Promise<StreamSessionRecord[]>
    onStreamEvent(callback): () => void            // returns cleanup fn
    onFilesChanged(callback): () => void           // returns cleanup fn
  }

  pipeline: {
    detect(bookSlug: string): Promise<PipelinePhase[]>
    getActive(bookSlug: string): Promise<PipelinePhase | null>
    runs(bookSlug: string): Promise<RunSummary[]>
    plan(bookSlug: string): Promise<PlanRun[]>
    addPass(bookSlug: string, kind: PassKind): Promise<void>
    approveRun(bookSlug: string, runId: string): Promise<void>
    declineRun(bookSlug: string, runId: string): Promise<void>
    markPhaseComplete(bookSlug: string, phaseId: PipelinePhaseId): Promise<void>
    completeRevision(bookSlug: string): Promise<void>
    confirmAdvancement(bookSlug: string, phaseId: PipelinePhaseId): Promise<void>
    revertPhase(bookSlug: string, phaseId: PipelinePhaseId): Promise<void>
  }

  build: {
    run(bookSlug: string): Promise<BuildResult>
    isPandocAvailable(): Promise<boolean>
    onProgress(callback): () => void               // returns cleanup fn
    exportZip(bookSlug: string): Promise<string | null>
  }

  catalog: {
    exportZip(): Promise<string | null>
  }

  pitches: {
    list(): Promise<ShelvedPitchMeta[]>
    read(slug: string): Promise<ShelvedPitch>
    delete(slug: string): Promise<void>
    shelve(bookSlug: string, logline?: string): Promise<ShelvedPitchMeta>
    restore(pitchSlug: string, title?: string): Promise<BookMeta>
  }

  pitchRoom: {
    listDrafts(): Promise<PitchDraft[]>
    getDraft(conversationId: string): Promise<PitchDraft | null>
    readContent(conversationId: string): Promise<string>
    promote(conversationId: string, title?: string): Promise<BookMeta>
    shelve(conversationId: string, logline?: string): Promise<ShelvedPitchMeta>
    discard(conversationId: string): Promise<void>
  }

  verity: {
    auditChapter(bookSlug, chapterSlug, opts?): Promise<AuditResult | null>
    fixChapter(bookSlug, chapterSlug, conversationId, auditResult?, callId?): Promise<void>
    runMotifAudit(bookSlug: string, callId?: string): Promise<void>
  }

  chapterJob: {
    start(bookSlug: string): Promise<ChapterJobStatus>
    status(bookSlug: string): Promise<ChapterJobStatus>
    stop(bookSlug: string): Promise<void>
    onEvent(callback: (status: ChapterJobStatus) => void): () => void
  }

  hotTake: {
    start(bookSlug: string): Promise<{conversationId, callId}>
  }

  adhocRevision: {
    start(bookSlug, description): Promise<{conversationId, callId}>
  }

  usage: {
    summary(bookSlug?: string): Promise<UsageSummary>
    byConversation(conversationId: string): Promise<UsageRecord[]>
  }

  revision: {
    loadPlan(bookSlug: string): Promise<RevisionPlan>
    clearCache(bookSlug: string): Promise<void>
    runSession(planId, sessionId): Promise<void>
    resumeSession(planId, sessionId): Promise<void>
    runAll(planId, selectedIds?): Promise<void>
    respondToGate(planId, sessionId, action, message?): Promise<void>
    approveSession(planId, sessionId): Promise<void>
    rejectSession(planId, sessionId): Promise<void>
    skipSession(planId, sessionId): Promise<void>
    pause(planId): Promise<void>
    setMode(planId, mode): Promise<void>
    getPlan(planId): Promise<RevisionPlan | null>
    getQueueStatus(bookSlug): Promise<QueueStatus>
    startVerification(planId): Promise<string>
    onEvent(callback): () => void                  // returns cleanup fn
  }

  motifLedger: {
    load(bookSlug: string): Promise<MotifLedger>
    save(bookSlug: string, ledger: MotifLedger): Promise<void>
    getUnauditedChapters(bookSlug: string): Promise<string[]>
    onNormalizing(callback): () => void            // returns cleanup fn
  }

  context: {
    getLastDiagnostics(conversationId?: string): Promise<ContextDiagnostics | null>
  }

  shell: {
    openPath(absolutePath: string): Promise<string>
    openExternal(url: string): Promise<void>
  }

  window: {
    minimize(): void
    maximize(): void
    close(): void
    isMaximized(): Promise<boolean>
    onMaximizeChange(callback): () => void         // returns cleanup fn
  }

  models: {
    getAvailable(): Promise<ModelInfo[]>
  }

  providers: {
    list(): Promise<ProviderConfig[]>
    getConfig(providerId): Promise<ProviderConfig | null>
    add(config): Promise<void>
    update(providerId, partial): Promise<void>
    remove(providerId): Promise<void>
    checkStatus(providerId): Promise<ProviderStatus>
    setDefault(providerId): Promise<void>
  }

  helper: {
    getOrCreateConversation(): Promise<Conversation>
    getMessages(conversationId: string): Promise<Message[]>
    send(params: { message, conversationId, callId? }): Promise<void>
    abort(conversationId: string): Promise<void>
    reset(): Promise<void>
  }

  findReplace: {
    preview(bookSlug: string, searchTerm: string, options: FindReplaceOptions): Promise<FindReplacePreviewResult>
    apply(params: { bookSlug, searchTerm, replacement, filePaths, options }): Promise<FindReplaceApplyResult>
  }

  query: {
    loadTracker(bookSlug: string): Promise<QueryTracker>
    saveTracker(bookSlug: string, tracker: QueryTracker): Promise<void>
    addTarget(bookSlug: string, target: Omit<QueryTarget, 'id' | 'queryLetterPath' | 'submittedDate' | 'responseDate'>): Promise<QueryTarget>
    updateTargetStatus(bookSlug: string, targetId: string, status: QueryStatus, responseDate?: string): Promise<void>
    removeTarget(bookSlug: string, targetId: string): Promise<void>
    generateLetter(bookSlug: string, targetId: string): Promise<QueryLetter>
    listLetters(bookSlug: string): Promise<QueryLetter[]>
    readLetter(bookSlug: string, targetSlug: string): Promise<string>
    saveLetter(bookSlug: string, targetSlug: string, content: string): Promise<void>
    researchTargets(bookSlug: string): Promise<QueryResearchResult>
    fillTargetField(bookSlug: string, targetId: string, field: QueryFillableField): Promise<QueryFieldFillResult>
    onStream(callback: (event: StreamEvent) => void): () => void
  }
}
```

---

## Handler Registration

`registerIpcHandlers(router, host, events, services, paths, hooks?)` in `src/main/ipc/handlers.ts`. Electron-free (#72):

- **router**: an `IpcRouter` (`handle` for request/response, `on` for fire-and-forget). `ChannelRouter` (`src/main/ipc/router.ts`) is the implementation. `table()` lists `{ channel, kind }`; `dispatch(channel, ctx, args)` runs a handler.
- **host**: `HostAdapter` (`src/main/host.ts`): `pickFiles`, `saveFile`, `confirm`, `showError`, `openExternal`, `openPath`, `notify`, `isFocused`, `notificationsSupported`, `focusApp`, `setTheme`, `relaunch`, `exit`, `windowControl`, `isWindowMaximized`.

File dialog start folders (#44): handlers set `remember: DialogKind` (`cover`, `manuscript-import`, `data-folder-import`, `export`) and optionally `fallbackDir` on the `pickFiles`/`saveFile` options. `ElectronHost` opens in that kind's last used folder, else `fallbackDir`, else Documents, and joins a save dialog's `defaultPath` filename onto it. `DialogFolders` (`src/main/electron/dialogFolders.ts`) keeps the folders in `{userData}/dialog-folders.json`. `WebHost` ignores both options.
- **events**: `EventSink.broadcast(channel, ...args)`. `channel` is a `PushChannel` from `PUSH_CHANNELS` (`src/domain/channels.ts`). The sink skips dead windows.
- **services**: `IpcServices`, the object `composeApp()` returns as `services`.
- **paths**: `{ userDataPath, booksDir, dataFolder: DataFolderInfo, promptSync: PromptSyncResult }`
- **hooks**: `{ onActiveBookChanged(slug) }` — triggers BookWatcher switch

Handlers receive `(ctx: CallContext, ...args)`. `ctx.sender` is opaque to handlers (Electron: the sender's `WebContents`); `ctx.reply(channel, ...args)` pushes to the caller only (`build:progress`). Dialogs take `ctx` so the host can parent them to the caller's window.

### Electron binding

`bindRouterToIpcMain(router, isAppUrl)` in `src/main/electron/ipcBinding.ts` walks `router.table()` and registers each channel on `ipcMain.handle` or `ipcMain.on`. It refuses any call whose `senderFrame.url` is not the app's page (invoke throws; send logs and drops). `src/main/electron/main.ts` calls it after `registerIpcHandlers`.

### Channel table checks

`handlers.test.ts` fails when the router's invoke routes differ from the `t.invoke` channels in `src/bridge/api.ts`, when its send routes differ from `t.send`, or when the `t.on` channels differ from `PUSH_CHANNELS`. The browser bridge uses the same factory, so it cannot drift. `electronIsolation.test.ts` fails when a file outside `src/main/electron/` and `src/preload/` imports `electron`.

Revision queue events are forwarded to renderer via `revisionQueue.onEvent()` listener registered at the bottom of `registerIpcHandlers`. Also forwards `session:streamEvent` sub-events to `chat:streamEvent` channel with `rev:` prefixed callId, `conversationId` (falls back to `sessionId` if absent), and `source: 'revision'`.

All broadcast sites inject a `source: StreamEventSource` discriminator into stream events so the renderer can filter by origin without fragile string-prefix conventions. The `rev:` prefix on callId is retained for backwards compatibility but `source` is the primary routing signal.

Verity pipeline handlers (`verity:auditChapter`, `verity:fixChapter`, `verity:fixChapterWithAudit`, `verity:runMotifAudit`) emit synthetic `callStart` events via `emitVerityCallStart()` so audit/fix calls appear correctly in the CLI Activity Monitor.

---

## Web Transport (headless server, #73)

`src/server/rpc.ts` binds the same `ChannelRouter` to a WebSocket at `/rpc`. The upgrade needs a valid session cookie and an allowed `Origin`. Frames are JSON (`src/bridge/protocol.ts`):

| Direction | Frame | Meaning |
|-----------|-------|---------|
| client → server | `{ t: 'invoke', id, ch, args, uploads? }` | Request/response channel. `uploads` are IDs from `POST /upload` the call may use |
| client → server | `{ t: 'send', ch, args }` | Fire-and-forget channel |
| client → server | `{ t: 'resume', ids }` | After a reconnect: results the page still waits for |
| client → server | `{ t: 'visibility', visible }` | Page on screen; the server skips notifications when any page is |
| server → client | `{ t: 'ready' }` | Sent after the upgrade |
| server → client | `{ t: 'result', id, ok, value \| error, downloads }` | Reply to an invoke. `downloads` lists files the call made (`{ id, name }`, fetched from `/download/:id/:name`) |
| server → client | `{ t: 'event', ch, args }` | A push channel from `PUSH_CHANNELS`, to every socket. `ctx.reply()` goes to the caller's session only |
| server → client | `{ t: 'notify', title, body }` | `HostAdapter.notify`; the page shows a Web Notification or an in-page notice |

Behaviour:
- A call keeps running when its socket closes. The result is kept for 10 minutes (200 per session) under the login session; `resume` replays it, and a call still running is delivered to the session's new socket when it finishes. An unknown ID gets an error saying the result is unknown. Push events sent while a page was disconnected are not replayed: pages re-sync from `chat:getActiveStream` and the other status channels.
- A socket is closed (code 4401) when its login session ends: on `POST /logout`, or when the session is found revoked or expired on a frame or a 30-second heartbeat.
- Results are JSON: `undefined` becomes `null` and Dates arrive as strings.
- `ChannelRouter.kind(channel)` rejects an invoke on a send channel and the reverse.
- `channelGuard.ts` runs before dispatch (see ARCHITECTURE → Security). Refused channels return an error frame. The refused set includes `books:getAbsolutePath` and `books:getCoverImagePath`, which return absolute server paths that only `shell:openPath` consumed (also refused). Browsers load covers from `/asset/cover/:slug`.
- With `SPUR_CLAUDE_ONLY` (the container, #74) the guard also refuses `providers:add|update|remove` and `providers:setDefault` for another provider, and drops `providers` and a non-Claude `activeProviderId` from `settings:update`. `GET /api/runtime` then reports `otherProviders: false`. It also reports `sourceUrl`, the link to the source of the running version (AGPL section 13, #94).
- Dialogs: `WebHost.pickFiles()` returns the call's uploaded files (`ctx.sender` is a `WebCallState { uploads, downloads }`); `saveFile()` returns a new path in `{state}/downloads/<id>/` and records it in `downloads`. The browser bridge replaces `books.uploadCover`, `import.selectFile`, `seriesImport.selectFiles`, `dataFolderImport.selectFolder`, `build.exportZip`, `catalog.exportZip`, `shell.openExternal` and `shell.openPath` accordingly; the first four upload before calling or return the uploaded path.

HTTP routes (`src/server/http.ts`): `GET /login`, `POST /login`, `POST /logout`, `GET /api/runtime`, `GET /api/import-dirs`, `GET /asset/cover/:slug`, `POST /upload` (raw body, `X-Filename` header), `GET /download/:id/:name`, and the web renderer for any other path.

---

## Main Process Extras

### NotificationManager

File: `src/main/notifications.ts`

Fires OS-level notifications through `HostAdapter.notify()` (Electron: the `Notification` API). It asks the host `notificationsSupported()` and `isFocused()` first. Fires when:
1. Agent call completes (if window unfocused + notifications enabled)
2. Agent call errors
3. Revision session completes
4. Revision queue finishes
5. Build completes

Clicking a notification brings the window to front (`ElectronHost.focusApp()`).

### Bootstrap

File: `src/main/bootstrap.ts`

First-run initialization:
1. Creates `books/` and `custom-agents/` directories
2. Syncs bundled agent `.md` files via `ensureAgents`
3. Creates template `author-profile.md`
4. Creates `active-book.json`
5. Writes `.initialized` flag

`ensureAgents(agentsDir, agentsSourceDir): Promise<PromptSyncResult>` runs on every startup:
- Copies missing prompts.
- Replaces a prompt the user hasn't edited when the bundled version changes. "Unedited" means its hash matches `custom-agents/.bundled-manifest.json` (`{ version: 1, files: { [filename]: sha256 } }`). For files with no manifest entry (installs from before the manifest), it means the hash appears in the bundled `agents/prompt-history.json`.
- Leaves edited prompts alone and returns them in `edited`. An edited file without a manifest entry gets no baseline recorded.
- Hashes are SHA-256 of the content with CRLF normalised to LF (`hashPrompt()`).
- `agents/prompt-history.json` is generated by `npm run agent-hashes` (`scripts/agent-hashes.js`) from git history plus the working tree. A test fails if a current prompt is missing from it.

### Data Folder

Files: `src/main/dataLocation.ts`, `src/main/dataFolderDialogs.ts`

- `resolveDataDir({ defaultDir, argv, env })` runs at module top level in `src/main/electron/main.ts`, before `whenReady`. Priority: `--data-dir=` › `NOVEL_ENGINE_DATA_DIR` › pointer `data-location.json` in the default folder › default. Returns `{ dir, source, confirmed, problem?, requested? }`. On a problem, `dir` is the default.
- `runStartupDataFolderChecks(host, defaultDir, legacyDir, resolved)` runs first in `initializeApp()`. An unusable folder gets [Choose another folder… / Use default folder this session / Quit] (no choice under a flag/env override). First launch with app data only in the pre-rename `{appData}/Novel Engine` folder (`needsLegacyImport()`) gets [Copy it here / Use the old folder in place / Start fresh]. Copy runs `copyAppData()` (skips Chromium profile entries, `Singleton*` and the pointer; never overwrites; removes partial copies on failure, then offers Try again / Start fresh / Quit). Every answer writes the pointer, so the question is asked once. Returns `true` when relaunching or quitting.
- `chooseDataFolder(host, ctx, defaultDir, currentDir)` and `resetDataFolder(host, ctx, defaultDir)` show their dialogs through the `HostAdapter`. `chooseDataFolder()` classifies the picked folder (`empty` / `novel-engine` / `other`) for the confirm text, then writes the pointer atomically. Nothing is copied or moved.
- `acquireFolderLockOrAsk(host, defaultDir, dir)` (`src/main/dataFolderLock.ts`) runs next in `initializeApp()`, once the folder is final. If another instance holds the folder lock (`src/infrastructure/lock/`), it shows [Use another folder… / Quit] through the `HostAdapter`. Choosing a folder writes the pointer and relaunches. Returns the release function, called from `before-quit`, or `null` when quitting or relaunching.

### Custom Protocol

`novel-asset://` scheme registered for serving local files to renderer:
- `novel-asset://cover/{bookSlug}` — serves book cover images from disk
