# Domain — Types, Interfaces, Constants

> Last updated: 2026-12-19 (#162, #244)

Everything in `src/domain/`. Pure TypeScript declarations — zero imports from other layers.

---

## Types

### Agent

| Type | Shape | Used By |
|------|-------|---------|
| `AgentName` | `'Spark' \| 'Verity' \| 'Ghostlight' \| 'Lumen' \| 'Sable' \| 'Forge' \| 'Quill' \| 'Wrangler' \| 'Helper'` | AgentService, ChatService, HelperService, UI |
| `CreativeAgentName` | `Exclude<AgentName, 'Wrangler' \| 'Helper'>` | Pipeline, stores, quick actions |
| `AgentMeta` | `{ name, filename, role, color, thinkingBudget, maxTurns }` | AGENT_REGISTRY |
| `Agent` | `AgentMeta & { systemPrompt }` | AgentService.load() |

### Book

| Type | Shape | Used By |
|------|-------|---------|
| `BookStatus` | `'scaffolded' \| 'outlining' \| 'first-draft' \| 'revision-1' \| 'revision-2' \| 'copy-edit' \| 'final' \| 'published'` | Pipeline, BookSelector |
| `BookMeta` | `{ id, slug, title, author, status, created, coverImage }`. `id` is a UUID in `about.json`, minted once (#148); `slug` is the folder and does not follow the title | FileSystemService |
| `BookSummary` | `BookMeta & { wordCount, isActive }` | Book list UI |
| `BookTitleConflict` | `{ slug, title, archived }` | `IFileSystemService.findTitleConflict()`, `describeBookTitleConflict()`, `books:findTitleConflict` (#79) |

### Series

| Type | Shape | Used By |
|------|-------|---------|
| `SeriesVolume` | `{ bookSlug, volumeNumber }` | SeriesService, VolumeList |
| `SeriesMeta` | `{ slug, name, description, volumes, created, updated }` | SeriesService, seriesStore, UI |
| `SeriesSummary` | `SeriesMeta & { volumeCount, totalWordCount }` | Series list UI |

### Shelved Pitches

| Type | Shape | Used By |
|------|-------|---------|
| `ShelvedPitchMeta` | `{ slug, title, logline, shelvedAt, shelvedFrom }` | ShelvedPitchesPanel |
| `ShelvedPitch` | `ShelvedPitchMeta & { content }` | Pitch restore flow |

### Chapters & Manifest

| Type | Shape | Used By |
|------|-------|---------|
| `ChapterData` | `{ slug, draft, notes }` | Context assembly |
| `FileManifestItem` | `{ path, wordCount }` | ContextBuilder |
| `ProjectManifest` | `{ meta, files, chapterCount, totalWordCount }` | Context assembly |

### Pipeline

| Type | Shape | Used By |
|------|-------|---------|
| `PipelinePhaseId` | `'pitch' \| 'scaffold' \| ... \| 'publish' \| 'query-agents'` (15 values) | PipelineService, PipelineTracker |
| `PhaseStatus` | `'complete' \| 'pending-completion' \| 'active' \| 'locked'` | PipelineTracker UI |
| `PipelinePhase` | `{ id, label, agent, status, description }` | PipelineService.detectPhases() |

### Run log (#87)

A book's pipeline history as an append-only event log, `pipeline-log.jsonl`. The log decides the pipeline from PR 2; see `LogPipelineService` in APPLICATION.md.

| Type | Shape | Used By |
|------|-------|---------|
| `PhaseType` | `'pitch' \| 'scaffold' \| 'draft' \| 'read' \| 'assessment' \| 'revision-plan' \| 'revision' \| 'copy-edit' \| 'fix-plan' \| 'mechanical-fixes' \| 'build' \| 'publish' \| 'query-agents' \| 'readiness'` | `PHASE_TYPES`, runs |
| `RunGate` | `'files' \| 'action'` | `PhaseTypeDef` |
| `PhaseTypeDef` | `{ type, label, agent, outputs, gate, minWords, rewrites }`; `{slug}` in outputs | `PHASE_TYPES` |
| `PassKind` | `'conceive' \| 'draft' \| 'assess' \| 'revision' \| 'copy-edit' \| 'ship' \| 'read' \| 'readiness'` | `PASS_TEMPLATES`, runs |
| `RunState` | `'planned' \| 'proposed' \| 'active' \| 'done' \| 'skipped' \| 'declined'` | `Run` |
| `RunOrigin` | `'template' \| 'author' \| 'agent' \| 'import' \| 'migration'` | `planned` event |
| `RunOutput` | `{ path, sha256, words }`: an output addressed by content | `done` event, `Run.outputs` |
| `RunBaseline` | `Record<path, sha256 \| null>`: output hashes when a run started | `started` event |
| `DraftChapterRef` | `{ slug, sha256, words }` | `snapshot` event |
| `DraftSummary` | `{ draft, reason, takenAt, chapters, words }` | DraftService.list, DraftsTab |
| `DraftRef` | `number \| 'current'` | One side of a draft comparison |
| `DraftChapterChange` | `{ slug, change: 'added' \| 'removed' \| 'changed' \| 'same', fromWords, toWords }` | DraftService.compare |
| `DraftChapterDiff` | `{ hunks, totalAdditions, totalDeletions }` | DraftService.chapterDiff, DiffViewer |
| `DraftRestoreResult` | `{ restored, removed, savedAs }` | DraftService.restore |
| `RunEventBody` | Union on `e`: `migrated` (legacy file hash, confirmed phases, readable, legacy view, batch size; starts an epoch), `planned` (run, type, pass, passKind, after, origin, label?, legacyPhase?, proposedBy?, reason?), `approved`, `declined`, `started` (baseline or null = unknown, draft?), `deferred`, `done` (outputs), `skipped` (reason), `reopened`, `archived` (path, to, sha256), `snapshot` (draft, reason, chapters; folder derived from the number), `legacy-synced` (new hash of pipeline-state.json), `drafted` (run, draft: the draft a rewriting run started from) | `IRunLogService.update` |
| `RunEvent` | `RunEventBody & { v: 1, seq, at }` | One log line |
| `RunEventType` | `RunEventBody['e']` | — |
| `Run` | `{ id, type, pass, passKind, origin, label?, legacyPhase?, proposedBy?, reason?, state, baseline?, outputs, startedAt?, doneAt?, skipReason?, draft? }` | Folded log |
| `RunLogIssue` | `{ line, reason }`: a dropped line | `RunLog.issues` |
| `RunLog` | `{ runs, migrated, legacySha, eventsSinceMigration, archived, drafts, lastSeq, maxRun, maxPass, issues }` | `IRunLogService.load` |
| `RunLogMigration` | `{ outcome: 'migrated' \| 'remigrated' \| 'up-to-date', log, notice }` | `IRunLogService.migrate` |
| `RunReport` | `{ path, words, where: string \| null, edited? }` | RunLogService.listRuns, ReportsTab |
| `RunSummary` | `{ id, type, label, agent, state, outputs: RunReport[] }` | RunLogService.listRuns, ReportsTab |
| `PlanRun` | `{ id, type, label, agent, state, origin, pass, passKind, passLabel, legacyPhase?, alias, proposedBy?, reason? }`. `alias`: the legacy phase whose agent and actions the run uses | LogPipelineService.getPlan, PipelineSpine |

### Chat / Conversation

| Type | Shape | Used By |
|------|-------|---------|
| `MessageRole` | `'user' \| 'assistant'` | Messages, CLI |
| `Message` | `{ id, conversationId, role, content, thinking, timestamp, toolReport? }` | DatabaseService, ChatView |
| `ConversationPurpose` | `'pipeline' \| 'voice-setup' \| 'author-profile' \| 'pitch-room' \| 'hot-take' \| 'adhoc-revision' \| 'helper'` | Conversation creation |
| `PitchDraft` | `{ conversationId, title, hasPitch, createdAt, updatedAt }` | PitchRoom UI |
| `Conversation` | `{ id, bookSlug, agentName, pipelinePhase, purpose, title, runId?, createdAt, updatedAt }` (`runId`: the run log's run a pipeline conversation belongs to, #87) | DatabaseService, ChatView |

### Streaming

| Type | Shape | Used By |
|------|-------|---------|
| `StreamBlockType` | `'thinking' \| 'text' \| 'tool_use' \| 'tool_result'` | Stream processing |
| `ToolUseInfo` | `{ toolName, toolId, filePath?, status, target?, error?, refused?, parentToolId?, label?, outcome? }`. `parentToolId`: the Agent call a subagent's call belongs to | CliActivityPanel, `addToolToReport` |
| `RunToolReport` | `{ failures: ToolFailure[], subagents: SubagentRun[], files?: FileAccess[], readsUnreported? }`. `ToolFailure`: `{ toolId, toolName, target?, error?, refused, parentToolId? }`; `SubagentRun`: `{ toolId, label?, outcome? }`; `SubagentOutcome`: `'completed' \| 'failed' \| 'turn-limit'`; `FileAccess`: `{ toolId, kind: 'read' \| 'write' \| 'supplied', path }`; `FileUse` (display): `{ path, count, supplied }`. Built and summarized by the functions in `src/domain/toolReport.ts`, which also holds `toDisplayPath()` | StreamManager, chatStore, ToolReport, FileActivity, ProviderRegistry |
| `ProgressStage` | `'idle' \| 'reading' \| 'thinking' \| 'drafting' \| 'editing' \| 'reviewing' \| 'complete'` | chatStore, UI indicators |
| `FileTouchMap` | `Record<string, number>` (path → write count) | File change tracking |
| `TimestampedToolUse` | `ToolUseInfo & { startedAt, endedAt?, durationMs? }` | CLI activity panel |
| `ThinkingSummary` | `{ text, fullLengthChars }` | ThinkingBlock UI |
| `PersistedStreamEvent` | `{ id, sessionId, conversationId, sequenceNumber, eventType, payload, timestamp }` | Stream event replay |
| `StreamSessionRecord` | `{ id, conversationId, agentName, model, bookSlug, startedAt, endedAt, finalStage, filesTouched, interrupted }` | Orphan recovery |
| `StreamEventSource` | `'chat' \| 'auto-draft' \| 'hot-take' \| 'adhoc-revision' \| 'revision' \| 'audit' \| 'fix' \| 'motif-audit' \| 'query'` | IPC source discriminator |
| `StreamEvent` | Discriminated union (20 variants: `callStart`, `status`, `modelResolved` (`model` — the concrete model an alias resolved to), `cliSession` (`sessionId` — the Claude CLI session ID from the init event; consumed by `AutoTurnResumer` for `--resume`, not forwarded), `blockStart`, `thinkingDelta`, `textDelta`, `blockEnd`, `toolUse` (`ToolUseInfo`; `displayPath` is `filePath` shortened to the book or data folder), `filesSupplied` (`paths` the app put in the prompt), `readsUnreported`, `filesChanged`, `done` (`StreamUsage` + `filesTouched`, +`isMaxTurns?`, +`model?` resolved model), `progressStage`, `thinkingSummary`, `toolDuration`, `warning`, `error` (+`isMaxTurns?`, +`usage?: StreamUsage` on a max-turns error), `multiCallProgress`, `maxTurnsResume`) | IPC streaming |
| `ActiveStreamInfo` | `{ conversationId, agentName, model, bookSlug, startedAt, sessionId, callId, progressStage, filesTouched, thinkingBuffer, textBuffer, toolReport? }` | Renderer refresh recovery |

### Model Providers

| Type | Shape | Used By |
|------|-------|---------|
| `ProviderId` | `string` | ProviderConfig, IModelProvider, IProviderRegistry |
| `ProviderType` | `'claude-cli' \| 'codex-cli' \| 'ollama-cli' \| 'llama-server' \| 'opencode-cli' \| 'openai-compatible'` | ProviderConfig, infrastructure |
| `ProviderCapability` | `'text-completion' \| 'tool-use' \| 'thinking' \| 'streaming'` | ProviderConfig, IModelProvider |
| `ProviderStatus` | `'available' \| 'unavailable' \| 'unchecked' \| 'error'` | IProviderRegistry.checkProviderStatus |
| `ProviderConfig` | `{ id, type, name, enabled, isBuiltIn, apiKey?, baseUrl?, models, defaultModel?, capabilities }` | Settings, ProviderRegistry |
| `ModelInfo` | `{ id, label, description, providerId, contextWindow?, supportsThinking?, supportsToolUse? }` | ProviderConfig.models, IProviderRegistry.listAllModels |
| `ResolvedModelSelection` | `{ requestedModel, model, providerId, didFallback, reason }` | IProviderRegistry.resolveModelSelection, ChatService, startup reconciliation |

### Settings

| Type | Shape | Used By |
|------|-------|---------|
| `AppSettings` | `{ hasClaudeCli, hasOllamaCli, hasCodexCli, model, secondaryModel, maxTokens, enableThinking, thinkingBudget, overrideThinkingBudget, autoCollapseThinking, enableNotifications, theme, proseFontSize, showChapterLineNumbers, proseFont, proseFontCustom, initialized, authorName, providers, activeProviderId, completedTours, savedPrompts, claudeCliUpdateReminder, lastClaudeCliUpdateCheck, lastFableProbe, allowWebFetch }` | SettingsService, SettingsView, tourStore, ClaudeCliUpdateService, FableAccessService |
| `ProseFontId` | `'fraunces' \| 'classic-serif' \| 'sans' \| 'mono' \| 'custom'` | `AppSettings.proseFont`, ProseViewer, SettingsView |
| `FableProbeStatus` | `'available' \| 'unavailable' \| 'error'` | FableProbe, FableAccessService |
| `QuotaWindow` | `{ utilization (fraction, 0.14 = 14%), resetsAt (epoch s \| null), resetsLabel?, status?, capturedAt (ms) }` | quota.ts, quotaDisplay |
| `QuotaSnapshot` | `{ providerId, fiveHour?, sevenDay?, isUsingOverage, capturedAt (ms), source: 'stream' \| 'usage-probe' }` | QuotaService, quotaStore, StatusBar |
| `FableProbeResult` | `{ status: FableProbeStatus, checkedAt, detail? }` | `AppSettings.lastFableProbe`, `claudeCli:checkFableAccess` |

### Token Usage

| Type | Shape | Used By |
|------|-------|---------|
| `StreamUsage` | `{ inputTokens, outputTokens, thinkingTokens, cacheReadTokens?, cacheWriteTokens?, costUsd? }` | `done` / max-turns `error` events, `streamUsage.ts` helpers. `inputTokens` is uncached input; `costUsd` is the provider-reported cost when there is one |
| `UsageRecord` | `{ conversationId, inputTokens, outputTokens, thinkingTokens, cacheReadTokens, cacheWriteTokens, costUsd: number \| null, model, timestamp }` | UsageService |
| `NewUsageRecord` | `UsageRecord` minus `timestamp`, with cache counts and `costUsd` optional (default 0 / null) | `recordUsage` on IUsageService and IDatabaseService |
| `UsageSummary` | `{ totalInputTokens, totalOutputTokens, totalThinkingTokens, totalCacheReadTokens, totalCacheWriteTokens, conversationCount }` | SettingsView, StatisticsService |
| `ClaudeCliUpdateResult` | `{ status: 'updated' \| 'up-to-date' \| 'failed' \| 'busy' \| 'not-installed', output, versionBefore, versionAfter, manualCommand }` | Claude CLI update flow |
| `ClaudeCliUpdateReminder` | `{ due, version }` | Weekly update offer |
| `UsageCostBasisRow` | `{ agentName, phase, model, reportedCostUsd, unreportedInputTokens, unreportedOutputTokens, unreportedThinkingTokens, unreportedCacheReadTokens, unreportedCacheWriteTokens }` | StatisticsService. Reported costs are summed; token counts cover only rows with no reported cost |

### Revision Queue

| Type | Shape | Used By |
|------|-------|---------|
| `RevisionSessionStatus` | `'pending' \| 'running' \| 'awaiting-approval' \| 'interrupted' \| 'approved' \| 'rejected' \| 'skipped'` | RevisionQueueView |
| `ApprovalAction` | `'approve' \| 'approve-all' \| 'reply' \| 'complete' \| 'skip' \| 'retry'` | Gate handling. `reply` sends the author's typed text; `complete` approves the session with no further call. `approve`/`approve-all` are ignored on a `choice` gate. |
| `GateKind` | `'confirm' \| 'choice'` | `confirm`: a quick reply can answer it. `choice`: options or an open question; only a typed answer can. |
| `QueueMode` | `'manual' \| 'auto-approve' \| 'auto-skip' \| 'selective'` | Queue controls |
| `QueueStatus` | `{ planId, isRunning, activeSessionId }` | Frontend status recovery |
| `RevisionSession` | `{ id, index, title, chapters, taskNumbers, model, prompt, notes, status, conversationId, response }` | RevisionQueueView |
| `RevisionPlanPhase` | `{ number, name, taskCount, completedCount, taskNumbers? }` | Progress display |
| `RevisionPlan` | `{ id, bookSlug, sessions, totalTasks, completedTaskNumbers, phases, mode, createdAt, verificationConversationId }` | RevisionQueueService |
| `RevisionQueueEvent` | Discriminated union (10 variants: `session:status`, `session:chunk`, `session:thinking`, `session:done`, `session:gate`, `session:streamEvent`, `plan:progress`, `plan:loading-step`, `queue:done`, `error`). `session:streamEvent` includes optional `conversationId`. `session:gate` carries `gateText` and `gateKind`. | Event bus |

### Verity Audit

| Type | Shape | Used By |
|------|-------|---------|
| `AuditViolationType` | `'editorial-narration' \| 'flagged-phrase' \| 'anti-pattern' \| 'voice-drift' \| 'continuity-error'` | Audit pipeline |
| `AuditViolation` | `{ type, location, quote, reason, pattern? }` | ChatService.auditChapter |
| `AuditSeverity` | `'clean' \| 'minor' \| 'moderate' \| 'heavy'` | Fix threshold |
| `AuditResult` | `{ chapter, violations, summary }` | Audit/fix flow |

### Build

| Type | Shape | Used By |
|------|-------|---------|
| `BuildFormat` | `'md' \| 'docx' \| 'epub'` | BuildService |
| `BuildResult` | `{ success, formats, wordCount }` | BuildView |

### File System

| Type | Shape | Used By |
|------|-------|---------|
| `FileEntry` | `{ name, path, isDirectory, children?, size? }` (`size` in bytes, files only) | FileBrowser, ExplorerTab |

### Data Folder & Prompt Sync

| Type | Shape | Used By |
|------|-------|---------|
| `DataFolderSource` | `'flag' \| 'env' \| 'pointer' \| 'default'` | dataLocation, Settings → Data Folder |
| `DataFolderKind` | `'empty' \| 'novel-engine' \| 'other'` | `classifyFolder()`, confirm dialogs |
| `DataFolderInfo` | `{ current, defaultDir, source }` | `dataFolder:get`, DataFolderSection |
| `PromptSyncResult` | `{ updated: string[], edited: string[] }` | `ensureAgents()` return, IPC `paths.promptSync` |
| `PromptSyncStatus` | `PromptSyncResult & { agentsDir }` | `agents:promptSync`, AgentPromptsSection |

### Version Control

| Type | Shape | Used By |
|------|-------|---------|
| `FileVersionSource` | `'user' \| 'agent' \| 'revert'` | VersionService, IPC handlers |
| `FileVersion` | `{ id, bookSlug, filePath, content, contentHash, byteSize, source, createdAt }` | VersionService, DatabaseService |
| `FileVersionSummary` | `Omit<FileVersion, 'content'>` | Version history UI |
| `DiffLineType` | `'add' \| 'remove' \| 'context'` | DiffViewer |
| `DiffLine` | `{ type, content, oldLineNumber?, newLineNumber? }` | DiffViewer |
| `DiffHunk` | `{ oldStart, oldLines, newStart, newLines, lines }` | DiffViewer |
| `FileDiff` | `{ oldVersion, newVersion, hunks, totalAdditions, totalDeletions }` | DiffViewer, VersionHistoryPanel |

### IPC Parameters

| Type | Shape | Used By |
|------|-------|---------|
| `SendMessageParams` | `{ agentName, message, conversationId, bookSlug, thinkingBudgetOverride?, callId?, actionLabel?, authorNote? }` | chat:send handler |

### Context Assembly

| Type | Shape | Used By |
|------|-------|---------|
| `AssembledContext` | `{ systemPrompt, conversationMessages, diagnostics }` | ChatService |
| `ContextDiagnostics` | `{ filesAvailable, conversationTurnsSent, conversationTurnsDropped, manifestTokenEstimate }` | Debug UI |

### Motif Ledger

| Type | Shape | Used By |
|------|-------|---------|
| `MotifSystem` | `{ id, name, description, components, arcTrajectory }` | MotifLedgerView |
| `MotifEntry` | `{ id, character, phrase, description, systemId, firstAppearance, occurrences, notes }` | EntriesTab |
| `StructuralDevice` | `{ id, name, deviceType, description, pattern, chapters, notes }` | StructuralTab |
| `ForeshadowStatus` | `'planted' \| 'paid-off' \| 'abandoned'` | ForeshadowTab |
| `ForeshadowEntry` | `{ id, description, plantedIn, expectedPayoff, expectedPayoffIn, status, notes }` | ForeshadowTab |
| `MinorCharacterMotif` | `{ id, character, motifs, notes }` | MinorCharactersTab |
| `FlaggedPhraseCategory` | `'retired' \| 'limited' \| 'crutch' \| 'anti-pattern'` | FlaggedPhrasesTab |
| `FlaggedPhrase` | `{ id, phrase, category, alternatives, limit?, limitChapters?, notes }` | FlaggedPhrasesTab |
| `LedgerAuditRecord` | `{ id, chapterSlug, auditedAt, entriesAdded, entriesUpdated, notes }` | AuditLogTab |
| `MotifLedger` | `{ systems, entries, structuralDevices, foreshadows, minorCharacters, flaggedPhrases, auditLog }` | MotifLedgerService |

### Manuscript Import

| Type | Shape | Used By |
|------|-------|---------|
| `ImportSourceFormat` | `'markdown' \| 'docx'` | ManuscriptImportService |
| `DetectedChapter` | `{ index, title, startLine, endLine, wordCount, content }` | ChapterDetector, ImportWizard |
| `ImportPreview` | `{ sourceFile, sourceFormat, markdownContent, chapters, totalWordCount, detectedTitle, detectedAuthor, ambiguous }` | ImportWizard |
| `ImportCommitConfig` | `{ title, author, chapters }` | ManuscriptImportService.commit() |
| `ImportResult` | `{ bookSlug, title, chapterCount, totalWordCount }` | ImportWizard success step |

### Series Import

| Type | Shape | Used By |
|------|-------|---------|
| `SeriesImportVolume` | `{ index, preview: ImportPreview, volumeNumber, skipped }` | SeriesImportService, seriesImportStore |
| `SeriesImportPreview` | `{ seriesName, volumes, totalWordCount, totalChapterCount }` | ImportSeriesWizard |
| `SeriesImportCommitConfig` | `{ seriesName, existingSeriesSlug, author, volumes[] }` | SeriesImportService.commit() |
| `SeriesImportTitleProblem` | `{ volumeNumber, message }` | SeriesImportService.checkTitles(), seriesImportStore (#79) |
| `SeriesImportResult` | `{ seriesSlug, seriesName, volumeResults, totalBooks, totalChapters, totalWordCount }` | ImportSeriesWizard success step |

### Data Folder Import (#37)

| Type | Shape | Used By |
|------|-------|---------|
| `DataFolderBookSummary` | `{ slug, title, author, wordCount, chapterCount, conversationCount, historyBytes, folderExists, alreadyImported }` | DataFolderImportService.preview(), DataFolderImportWizard |
| `DataFolderPreview` | `{ sourcePath, sourceSchemaVersion, books[], hasAuthorProfile, seriesSlugs[] }` | dataFolderImportStore |
| `DataFolderBookAction` | `'import' \| 'rename' \| 'skip'` | DataFolderImportConfig |
| `DataFolderImportConfig` | `{ sourcePath, books: { slug, action, newTitle? }[], copyAuthorProfile, copySeries }` | DataFolderImportService.commit() |
| `DataFolderImportResult` | `{ imported: { from, to, title, conversations, versions }[], skipped: { slug, reason }[], warnings[] }` | DataFolderImportWizard success step |
| `BookHistoryCounts` | `{ conversations, messages, tokenUsage, fileVersions, wordCountSnapshots }` | IDatabaseService.exportBookHistory/importBookHistory |
| `BookHistoryImportReceipt` | `{ targetSlug, conversationIds, firstFileVersionId, firstWordCountSnapshotId, counts }` | IDatabaseService.revertBookHistoryImport |

### Guided Tour

| Type | Shape | Used By |
|------|-------|---------|
| `TourId` | `'welcome' \| 'first-book' \| 'pipeline-intro'` | tourStore, GuidedTourOverlay |
| `TourStepPlacement` | `'top' \| 'bottom' \| 'left' \| 'right'` | TourStep, Tooltip, useTooltip |
| `TourStep` | `{ id, targetSelector, title, body, placement, requiredView? }` | Tour definitions, GuidedTourOverlay |
| `TourState` | `{ completedTours: TourId[] }` | tourStore |

### Source Document Generation

| Type | Shape | Used By |
|------|-------|---------|
| `SourceGenerationStep` | `{ index, label, agentName, status, error? }` | SourceGenerationService, importStore |
| `SourceGenerationEvent` | discriminated union: `started \| step-started \| step-done \| step-error \| done \| error` | SourceGenerationService, importStore |

### Query Manager

| Type | Shape | Used By |
|------|-------|---------|
| `QueryTargetType` | `'agent' \| 'publisher' \| 'platform'` | QueryService, QueryManagerView |
| `QueryStatus` | `'drafting' \| 'queried' \| 'partial-request' \| 'full-request' \| 'offer' \| 'rejected' \| 'withdrawn'` | QueryService, QueryManagerView |
| `QuerySubmissionMethod` | `'email' \| 'form' \| 'query-manager' \| 'other'` | QueryService, QueryManagerView |
| `QueryTarget` | `{ id, name, type, contact, method, status, queryLetterPath, submittedDate, responseDate, notes, link, personalizationNotes }` | QueryService, queryStore |
| `QueryTracker` | `{ bookSlug, lastUpdated, targets: QueryTarget[] }` | QueryService, queryStore |
| `QueryLetter` | `{ targetName, targetSlug, filePath, content, generatedAt }` | QueryService, queryStore |

### Query Research & Field Fill

| Type | Shape | Used By |
|------|-------|---------|
| `QueryFillableField` | `'contact' \| 'method' \| 'link' \| 'personalizationNotes' \| 'notes'` | QueryService, queryStore, TargetCard |
| `QueryResearchResult` | `{ addedTargets, targetNames, conversationId }` | QueryService, queryStore |
| `QueryFieldFillResult` | `{ targetId, field, oldValue, newValue, conversationId }` | QueryService, queryStore |

### Chapter Job (#73)

| Type | Shape | Used By |
|------|-------|---------|
| `ChapterJobState` | `'idle' \| 'running' \| 'done' \| 'failed' \| 'stopped'` | ChapterDraftJobService, chapterJobStore |
| `ChapterJobStep` | `'drafting' \| 'auditing' \| 'fixing' \| 'motif-audit'` | ChapterDraftJobService |
| `ChapterJobOutcome` | `'drafted' \| 'book-complete'` | ChapterDraftJobService, usePhaseAction |
| `ChapterJobStatus` | `{ bookSlug, state, step, stageLabel, conversationId, chapterSlug, outcome, auditSeverity, fixed, motifAuditRan, warnings, error, startedAt, finishedAt }` | `chapterJob:*` channels, chapterJobStore, usePhaseAction |

---

## Interfaces

### IClaudeCliUpdater

| Method | Signature | Notes |
|--------|-----------|-------|
| `getVersion` | `() => Promise<string \| null>` | Parsed `claude --version`; null when the CLI doesn't answer |
| `update` | `() => Promise<ClaudeCliUpdateResult>` | Runs `claude update`; `busy` while a Claude CLI process is active |

### IClaudeCliUpdateService

| Method | Signature | Notes |
|--------|-----------|-------|
| `checkReminder` | `() => Promise<ClaudeCliUpdateReminder>` | Weekly launch-time offer; records the offer time when due |
| `runUpdate` | `() => Promise<ClaudeCliUpdateResult>` | Runs the update; records the check time unless `busy` |

### IFableProbe

Implemented by: `FableProbe` (`src/infrastructure/claude-cli/`)

| Method | Signature | Notes |
|--------|-----------|-------|
| `probe` | `() => Promise<{ status: FableProbeStatus; detail? }>` | One minimal request to the `fable` alias. Billed when it succeeds. |

### IFableAccessService

Implemented by: `FableAccessService` (`src/application/`)

| Method | Signature | Notes |
|--------|-----------|-------|
| `check` | `() => Promise<FableProbeResult>` | On demand only. Records `lastFableProbe`; on `available` adds `FABLE_MODEL_INFO` to the Claude CLI models. Never removes Fable. |

### IQuotaProbe

Implemented by: `ClaudeQuotaProbe` (`src/infrastructure/claude-cli/quota.ts`)

| Method | Signature | Notes |
|--------|-----------|-------|
| `probe` | `() => Promise<QuotaSnapshot \| null>` | Runs `claude -p /usage`. Null for accounts without a quota or unrecognised output. |

### IQuotaService

Implemented by: `QuotaService` (`src/application/`)

| Method | Signature | Notes |
|--------|-----------|-------|
| `getSnapshots` | `() => QuotaSnapshot[]` | Latest per provider |
| `record` | `(snapshot) => void` | Stores and notifies |
| `refresh` | `() => Promise<QuotaSnapshot[]>` | Idle probe |

### ISettingsService

Implemented by: `SettingsService` (`src/infrastructure/settings/`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `load` | `() => Promise<AppSettings>` | Cached settings merged with defaults |
| `detectClaudeCli` | `() => Promise<boolean>` | Runs `claude --version` |
| `detectCodexCli` | `() => Promise<boolean>` | Runs `codex --version` and updates `hasCodexCli` |
| `detectOllamaCli` | `() => Promise<boolean>` | Runs `ollama --version` and updates `hasOllamaCli` |
| `update` | `(partial: Partial<AppSettings>) => Promise<void>` | Writes + invalidates cache |

### IAgentService

Implemented by: `AgentService` (`src/infrastructure/agents/`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `loadAll` | `() => Promise<Agent[]>` | All agents with system prompts |
| `load` | `(name: AgentName) => Promise<Agent>` | Single agent |
| `loadComposite` | `(baseFilename: string, supplements: string[]) => Promise<string>` | Concatenated prompt string |
| `loadRaw` | `(filename: string) => Promise<string>` | Raw file contents |

### IDatabaseService

Implemented by: `DatabaseService` (`src/infrastructure/database/`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `createConversation` | `(conv) => Conversation` | Created conversation |
| `getConversation` | `(id) => Conversation \| null` | Conversation or null |
| `listConversations` | `(bookSlug) => Conversation[]` | Conversations for book |
| `deleteConversation` | `(id) => void` | — |
| `saveMessage` | `(msg) => Message` | Saved message with ID |
| `getMessages` | `(conversationId) => Message[]` | Ordered messages |
| `recordUsage` | `(record) => void` | — |
| `getUsageSummary` | `(bookSlug?) => UsageSummary` | Aggregated usage |
| `getUsageByConversation` | `(conversationId) => UsageRecord[]` | Usage records |
| `getUsageCostBasis` | `(bookSlug?) => UsageCostBasisRow[]` | Reported cost plus unpriced token totals, grouped by agent, phase (null → `adhoc`) and model |
| `syncBooks` | `(books: {id, folder, title}[]) => string[]` | Rebuilds `books`, backfills `book_id`, returns orphan folders (#148) |
| `hasBookHistory` | `(bookSlug) => boolean` | Any conversation, version or snapshot for the folder |
| `exportBookHistory` | `(bookSlug, destFile) => BookHistoryCounts` | Writes one book's history to a new snapshot file |
| `importBookHistory` | `(srcFile, targetSlug) => BookHistoryImportReceipt` | One-transaction merge; refuses newer schema or id clashes |
| `revertBookHistoryImport` | `(receipt) => void` | Removes the rows a merge inserted |
| `findExistingConversationIds` | `(ids) => string[]` | Ids already present |
| `listConversationIds` | `(bookSlug) => string[]` | A book's conversation ids |
| `getBookHistoryStats` | `(bookSlug) => { conversationCount, historyBytes }` | Version bytes + message text bytes |
| `getSchemaVersion` | `() => number` | Highest applied migration |
| `persistStreamEvent` | `(event) => void` | — |
| `persistStreamEventBatch` | `(events) => void` | Transaction-wrapped bulk insert |
| `getStreamEvents` | `(sessionId) => PersistedStreamEvent[]` | Ordered events |
| `deleteStreamEvents` | `(sessionId) => void` | — |
| `pruneStreamEvents` | `(olderThanDays) => void` | Deletes old events |
| `createStreamSession` | `(session) => void` | — |
| `endStreamSession` | `(sessionId, finalStage, filesTouched) => void` | Marks session ended |
| `getActiveStreamSessions` | `() => StreamSessionRecord[]` | Sessions with null endedAt |
| `markSessionInterrupted` | `(sessionId, lastStage) => void` | Marks as orphaned |
| `insertFileVersion` | `(params: { bookSlug, filePath, content, contentHash, byteSize, source }) => FileVersion` | Insert and return new version |
| `getFileVersion` | `(id) => FileVersion \| null` | Full version with content |
| `getLatestFileVersion` | `(bookSlug, filePath) => FileVersionSummary \| null` | Most recent version (no content) |
| `listFileVersions` | `(bookSlug, filePath, limit, offset) => FileVersionSummary[]` | Paginated version list |
| `countFileVersions` | `(bookSlug, filePath) => number` | Total versions for a file |
| `deleteFileVersionsBeyondLimit` | `(bookSlug, filePath, keepCount) => number` | Prune old versions |
| `getVersionedFilePaths` | `(bookSlug) => string[]` | Distinct tracked file paths |
| `close` | `() => void` | Closes DB connection |

### IFileSystemService

Implemented by: `FileSystemService` (`src/infrastructure/filesystem/`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `getBooksPath` | `() => string` | Absolute books directory path |
| `listBooks` | `() => Promise<BookSummary[]>` | All books with word counts |
| `getActiveBookSlug` | `() => Promise<string>` | Current active book slug |
| `setActiveBook` | `(slug) => Promise<void>` | Writes active-book.json |
| `createBook` | `(title, author?) => Promise<BookMeta>` | Creates book directory. Throws without writing when `findTitleConflict(title)` finds a book |
| `findTitleConflict` | `(title) => Promise<BookTitleConflict \| null>` | Live or archived book with the same folder (any case) or a title that differs only in case or punctuation; null when free |
| `getBookMeta` | `(slug) => Promise<BookMeta>` | Reads about.json |
| `updateBookMeta` | `(slug, partial) => Promise<BookMeta>` | Merges known fields into about.json; keeps all other keys |
| `getProjectManifest` | `(slug) => Promise<ProjectManifest>` | File listing with word counts |
| `readFile` | `(bookSlug, relativePath) => Promise<string>` | File contents |
| `writeFile` | `(bookSlug, relativePath, content) => Promise<void>` | Throws when an existing file that isn't a known text type looks binary; the file is left unchanged |
| `appendFile` | `(bookSlug, relativePath, content) => Promise<void>` | Appends; creates the file and its folders. Same path and binary checks as `writeFile` (#87) |
| `deleteFile` | `(bookSlug, relativePath) => Promise<void>` | — |
| `deletePath` | `(bookSlug, relativePath) => Promise<void>` | Recursive delete |
| `renameFile` | `(bookSlug, oldPath, newPath) => Promise<void>` | — |
| `fileExists` | `(bookSlug, relativePath) => Promise<boolean>` | — |
| `listDirectory` | `(bookSlug, relativePath?) => Promise<FileEntry[]>` | Directory tree; files carry `size` |
| `countWords` | `(bookSlug) => Promise<number>` | Total manuscript words |
| `countWordsPerChapter` | `(bookSlug) => Promise<{slug, wordCount}[]>` | Per-chapter counts |
| `saveCoverImage` | `(bookSlug, sourcePath) => Promise<string>` | Relative path to saved image |
| `getCoverImageAbsolutePath` | `(bookSlug) => Promise<string \| null>` | Absolute path or null (also null when `coverImage` resolves, links included, outside the book) |
| `getAbsolutePath` | `(bookSlug, relativePath) => string` | Absolute in-book path; throws on a bad slug or a path outside the book. No I/O |
| `archiveBook` | `(slug) => Promise<void>` | Moves to _archived/ |
| `unarchiveBook` | `(slug) => Promise<BookMeta>` | Restores from _archived/ |
| `listArchivedBooks` | `() => Promise<BookSummary[]>` | Archived books |
| `ensureBookIds` | `(hasHistory) => Promise<number>` | Mints missing ids, resolves duplicates (#148) |
| `ensureBookId` | `(slug) => Promise<string>` | Returns or mints one book's id |
| `getAuthorProfilePath` | `() => string` | Absolute path |
| `listShelvedPitches` | `() => Promise<ShelvedPitchMeta[]>` | All shelved pitches |
| `readShelvedPitch` | `(slug) => Promise<ShelvedPitch>` | Full pitch content |
| `deleteShelvedPitch` | `(slug) => Promise<void>` | — |
| `shelvePitch` | `(bookSlug, logline?) => Promise<ShelvedPitchMeta>` | Shelves from book |
| `restorePitch` | `(pitchSlug, title?) => Promise<BookMeta>` | Creates book from pitch; `title` overrides the pitch's title |
| `listPitchDrafts` | `() => Promise<PitchDraft[]>` | Pitch Room drafts |
| `getPitchDraft` | `(conversationId) => Promise<PitchDraft \| null>` | Single draft |
| `readPitchDraftContent` | `(conversationId) => Promise<string>` | Draft content |
| `deletePitchDraft` | `(conversationId) => Promise<void>` | — |
| `promotePitchToBook` | `(conversationId, title?) => Promise<BookMeta>` | Creates book from draft; `title` overrides `bookTitleFromPitch()` |
| `shelvePitchDraft` | `(conversationId, logline?) => Promise<ShelvedPitchMeta>` | Shelves pitch room draft |
| `getPitchDraftPath` | `(conversationId) => string` | Absolute path for Spark working dir |

### IClaudeClient (deprecated)

> **Deprecated:** Use `IModelProvider` or `IProviderRegistry` instead. Retained during multi-model migration.

Implemented by: `ClaudeCodeClient` (`src/infrastructure/claude-cli/`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `sendMessage` | `(params) => Promise<void>` | Streams events via onEvent callback. Optional `resumeCliSessionId` continues an earlier provider session (`messages` then holds only the new user turn); only providers that emit `cliSession` honour it |
| `abortStream` | `(conversationId) => void` | SIGTERM then SIGKILL |
| `isAvailable` | `() => Promise<boolean>` | CLI accessible check |
| `invalidateAvailabilityCache` | `() => void` | Forces re-check |
| `hasActiveProcesses` | `() => boolean` | Any CLI running |
| `hasActiveProcessesForBook` | `(bookSlug) => boolean` | CLI running for specific book |

### IModelProvider

The core abstraction for all AI backends. Providers declare capabilities so services can adapt behavior. Optional `reportsFileReads` is true when Read calls arrive as `toolUse` events.

| Method / Property | Signature | Returns |
|-------------------|-----------|---------|
| `providerId` | `readonly ProviderId` | Stable ID matching ProviderConfig.id |
| `capabilities` | `readonly ProviderCapability[]` | What the provider supports |
| `sendMessage` | `(params) => Promise<void>` | Streams events via onEvent callback. Optional `resumeCliSessionId` continues an earlier provider session (`messages` then holds only the new user turn); only providers that emit `cliSession` honour it |
| `abortStream` | `(conversationId) => void` | Kill active stream |
| `isAvailable` | `() => Promise<boolean>` | Backend reachable check |
| `invalidateAvailabilityCache` | `() => void` | Force re-check |
| `hasActiveProcesses` | `() => boolean` | Any active requests |
| `hasActiveProcessesForBook` | `(bookSlug) => boolean` | Active requests for book |

### IProviderRegistry

Router/manager for all configured providers. Services call with a model ID; registry resolves which provider handles it.

| Method | Signature | Returns |
|--------|-----------|---------|
| `registerProvider` | `(provider, config) => void` | — |
| `removeProvider` | `(providerId) => void` | No-op for built-in |
| `getProvider` | `(providerId) => IModelProvider \| null` | — |
| `getDefaultProvider` | `() => IModelProvider` | Active provider |
| `getProviderForModel` | `(modelId) => IModelProvider \| null` | Provider owning model |
| `resolveModelSelection` | `(requestedModel, preferredProviderId?) => ResolvedModelSelection` | Effective model/provider with deterministic fallback |
| `listProviders` | `() => ProviderConfig[]` | All configs |
| `listAllModels` | `() => ModelInfo[]` | All models from enabled providers |
| `checkProviderStatus` | `(providerId) => Promise<ProviderStatus>` | Availability check |
| `getProviderConfig` | `(providerId) => ProviderConfig \| null` | — |
| `updateProviderConfig` | `(providerId, partial) => void` | Update config |
| `sendMessage` | `(params) => Promise<void>` | Routes to correct provider (passes `resumeCliSessionId` through) |
| `abortStream` | `(conversationId) => void` | Checks all providers |
| `hasActiveProcesses` | `() => boolean` | Any provider active |
| `hasActiveProcessesForBook` | `(bookSlug) => boolean` | Any provider active for book |

### IPipelineService

Implemented by: `PipelineService` (`src/application/`), wrapped by `LogPipelineService` in the composition root (#87, PR 2), which projects the 15 rows from the run log. `PipelineService` still writes pipeline-state.json and book status, and builds the first migration.

| Method | Signature | Returns |
|--------|-----------|---------|
| `detectPhases` | `(bookSlug, skipped?: PipelinePhaseId[]) => Promise<PipelinePhase[]>` | All 15 phases with statuses; `skipped` phases count as having their files |
| `getActivePhase` | `(bookSlug) => Promise<PipelinePhase \| null>` | First non-complete phase |
| `getAgentForPhase` | `(phaseId) => AgentName \| null` | Agent assignment |
| `getPlan` | `(bookSlug) => Promise<PlanRun[]>` | The current epoch's runs in order, declined ones left out. [] without a log (#87, PR 4) |
| `addPass` | `(bookSlug, kind: PassKind) => Promise<void>` | Inserts a pass before the current run |
| `approveRun` / `declineRun` | `(bookSlug, runId) => Promise<void>` | Decides a proposed run; throws for any other |
| `markPhaseComplete` | `(bookSlug, phaseId) => Promise<void>` | Advances book status |
| `confirmPhaseAdvancement` | `(bookSlug, phaseId) => Promise<void>` | Confirms pending-completion |
| `completeRevision` | `(bookSlug) => Promise<void>` | Archives the reports and plan under their next version; confirms `revision` |
| `revertPhase` | `(bookSlug, phaseId) => Promise<void>` | Rolls back phase + subsequent |

### IRunLogService

Implemented by: `RunLogService` (`src/application/`) (#87)

| Method | Signature | Returns |
|--------|-----------|---------|
| `load` | `(bookSlug) => Promise<RunLog>` | The log folded into its current plan; a missing log is empty. Bad lines are dropped and listed in `issues` |
| `update` | `(bookSlug, plan: (log) => Promise<RunEventBody[]>) => Promise<RunLog>` | Appends what `plan` returns, one book at a time. Throws, writing nothing, if a new event would be dropped on read |
| `migrate` | `(bookSlug, legacy: PipelinePhase[], skipped?) => Promise<RunLogMigration>` | Builds an epoch from the legacy view when the log is missing or behind pipeline-state.json. Writes only the log |
| `legacyStateHash` | `(bookSlug) => Promise<string \| null>` | sha256 of pipeline-state.json, or null |
| `isReady` | `(bookSlug, run) => Promise<boolean>` | Active run ready to confirm: files gate = outputs exist with `minWords` and one differs from the baseline; action gate = a migrated run that was already waiting, or (Draft, Mechanical Fixes) the book status has moved on |
| `projectLegacy` | `(bookSlug, log) => Promise<Partial<Record<PipelinePhaseId, PhaseStatus>>>` | The legacy view recomputed from the log and the files |
| `listRuns` | `(bookSlug) => Promise<RunSummary[]>` | The runs that have output files, in plan order, numbered by type ("Read 2"), with where each recorded output lives now (live file, archive, or null). An active run lists its live files. [] without a log |
| `runContext` | `(bookSlug, runId) => Promise<string \| null>` | The "This run" block for the system prompt: step N of M and where the inputs are. Null without a log or for an unknown run |
| `addPassEvents` | `(bookSlug, log, kind) => Promise<RunEventBody[]>` | `planned` events for the pass's runs before the current run; a started current run is `deferred` and the pass's first run `started` |
| `skipEvents` | `(bookSlug, log, runId, reason) => Promise<RunEventBody[]>` | `skipped` with the reason, then `started` for the next planned run. Writes no file |
| `doneEvents` | `(bookSlug, log, runId) => Promise<RunEventBody[]>` | `done` with today's outputs, then `started` for the next planned run with today's hashes as baseline |

### IDraftService

Implemented by: `DraftService` (`src/application/`) (#87)

| Method | Signature | Returns |
|--------|-----------|---------|
| `list` | `(bookSlug) => Promise<DraftSummary[]>` | Newest first |
| `take` | `(bookSlug, reason) => Promise<number \| null>` | The draft now holding the manuscript; null with no chapter text |
| `ensureRunDraft` | `(bookSlug, runId) => Promise<void>` | Records the draft a rewriting run started from, taking it if needed. No-op for other runs or once recorded |
| `ensureDraftForRewriteFrom` | `(bookSlug, runId) => Promise<void>` | The same for the first revision or mechanical-fixes run at or after `runId` |
| `compare` | `(bookSlug, from, to: DraftRef) => Promise<DraftChapterChange[]>` | Every chapter on either side |
| `chapterDiff` | `(bookSlug, from, to, chapterSlug) => Promise<DraftChapterDiff>` | One chapter's hunks |
| `restore` | `(bookSlug, draft) => Promise<DraftRestoreResult>` | Writes the draft's chapters back after saving the current text |

### IBuildService

Implemented by: `BuildService` (`src/application/`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `build` | `(bookSlug, onProgress) => Promise<BuildResult>` | Build output paths |
| `isPandocAvailable` | `() => Promise<boolean>` | Pandoc binary check |

### IRevisionQueueService

Implemented by: `RevisionQueueService` (`src/application/`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `loadPlan` | `(bookSlug) => Promise<RevisionPlan>` | Parsed revision plan |
| `clearCache` | `(bookSlug) => Promise<void>` | Forces re-parse |
| `runSession` | `(planId, sessionId) => Promise<void>` | Executes one session |
| `resumeSession` | `(planId, sessionId) => Promise<void>` | Continues an interrupted session in its saved conversation |
| `runAll` | `(planId, selectedSessionIds?) => Promise<void>` | Runs all pending sessions |
| `respondToGate` | `(planId, sessionId, action, message?) => void` | Author decision |
| `approveSession` | `(planId, sessionId) => Promise<void>` | Marks tasks done |
| `rejectSession` | `(planId, sessionId) => Promise<void>` | Allows re-run |
| `skipSession` | `(planId, sessionId) => Promise<void>` | Tasks stay incomplete |
| `pause` | `(planId) => void` | Stops after current session |
| `setMode` | `(planId, mode) => void` | Changes queue mode |
| `getPlan` | `(planId) => RevisionPlan \| null` | In-memory plan |
| `getQueueStatus` | `(bookSlug) => QueueStatus` | Live running status |
| `startVerification` | `(planId) => Promise<string>` | Returns conversation ID |
| `onEvent` | `(callback) => () => void` | Event subscription with cleanup |

### IMotifLedgerService

Implemented by: `MotifLedgerService` (`src/application/`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `load` | `(bookSlug) => Promise<MotifLedger>` | Ledger from JSON file |
| `save` | `(bookSlug, ledger) => Promise<void>` | Writes JSON file |
| `getUnauditedChapters` | `(bookSlug) => Promise<string[]>` | Chapters missing audit |

### IChapterValidator

Implemented by: `ChapterValidator` (`src/application/`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `validateAndCorrect` | `(bookSlug) => Promise<string[]>` | List of corrected file paths |

### IUsageService

Implemented by: `UsageService` (`src/application/`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `recordUsage` | `(params: { conversationId, inputTokens, outputTokens, thinkingTokens, model }) => void` | Records token usage |
| `getSummary` | `(bookSlug?) => UsageSummary` | Aggregated usage stats |
| `getByConversation` | `(conversationId) => UsageRecord[]` | Usage records for a conversation |

### IChatService

Implemented by: `ChatService` (`src/application/`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `sendMessage` | `(params: { agentName, message, conversationId, bookSlug, thinkingBudgetOverride?, callId?, onEvent }) => Promise<{ changedFiles: string[] }>` | Streams agent response; returns changed files |
| `createConversation` | `(params: { bookSlug, agentName, pipelinePhase, purpose? }) => Promise<Conversation>` | New conversation |
| `getConversations` | `(bookSlug) => Promise<Conversation[]>` | Conversations for a book |
| `getMessages` | `(conversationId) => Promise<Message[]>` | Messages in a conversation |
| `abortStream` | `(conversationId) => void` | Kill active CLI stream |
| `getActiveStream` | `() => ActiveStreamInfo \| null` | First active stream |
| `getActiveStreamForBook` | `(bookSlug) => ActiveStreamInfo \| null` | Active stream for a book |
| `getLastDiagnostics` | `(conversationId?) => ContextDiagnostics \| null` | Context diagnostics keyed by conversationId |
| `isCliIdle` | `(bookSlug?) => boolean` | Whether CLI has no active processes |
| `recoverOrphanedSessions` | `() => Promise<StreamSessionRecord[]>` | Recover interrupted sessions |
| `getRecoveredOrphans` | `() => StreamSessionRecord[]` | Cached recovered orphans |
| `auditChapter` | `(params: { bookSlug, chapterSlug, conversationId?, onEvent? }) => Promise<AuditResult \| null>` | Run audit pass |
| `fixChapter` | `(params: { bookSlug, chapterSlug, auditResult, conversationId, sessionId, onEvent }) => Promise<void>` | Run fix pass |
| `runMotifAudit` | `(params: { bookSlug, appSettings, onEvent, sessionId }) => Promise<void>` | Run motif/phrase audit |

### IVersionService

Implemented by: `VersionService` (`src/application/`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `snapshotFile` | `(bookSlug, filePath, source) => Promise<FileVersion \| null>` | New version or null (dedup) |
| `snapshotContent` | `(bookSlug, filePath, content, source) => Promise<FileVersion \| null>` | New version or null (dedup) |
| `getHistory` | `(bookSlug, filePath, limit?, offset?) => Promise<FileVersionSummary[]>` | Newest-first summaries |
| `getVersion` | `(versionId) => Promise<FileVersion \| null>` | Full version with content |
| `getDiff` | `(oldVersionId, newVersionId) => Promise<FileDiff>` | Structured diff |
| `revertToVersion` | `(bookSlug, filePath, versionId) => Promise<FileVersion>` | New revert snapshot |
| `getVersionCount` | `(bookSlug, filePath) => Promise<number>` | Total version count |
| `pruneVersions` | `(bookSlug, keepCount?) => Promise<number>` | Number deleted |

### IManuscriptImportService

Implemented by: `ManuscriptImportService` (`src/application/`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `preview` | `(filePath: string) => Promise<ImportPreview>` | Chapter detection results + metadata |
| `commit` | `(config: ImportCommitConfig) => Promise<ImportResult>` | Creates book, writes chapters, sets status to first-draft |

### IDataFolderImportService

Implemented by: `DataFolderImportService` (`src/application/`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `preview` | `(sourcePath: string) => Promise<DataFolderPreview>` | Books in another data folder, with clash and re-import flags. Never writes to the source. |
| `commit` | `(config: DataFolderImportConfig) => Promise<DataFolderImportResult>` | Copies books (folder + DB history), all-or-nothing per book; optional series and author profile |

### ISourceDataFolder / OpenSourceDataFolder

Implemented by: `makeSourceDataFolderOpener(ownUserDataPath, tmpRoot)` (`src/infrastructure/database/SourceDataFolder.ts`)

`OpenSourceDataFolder = (dataFolder) => Promise<ISourceDataFolder>`. `ISourceDataFolder` is `{ rootDir, booksDir, db: IDatabaseService, schemaVersion, close() }`, where `db` is a migrated temp copy of the source DB and `schemaVersion` is the source version before migration.

### ISourceGenerationService

Implemented by: `SourceGenerationService` (`src/application/`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `generate` | `(params: { bookSlug, onProgress, onStreamEvent, stepIndexes? }) => Promise<void>` | Runs 4 sequential agent calls (Spark pitch, Verity outline+bible, Verity voice, Verity motif) |

### ISeriesService

Implemented by: `SeriesService` (`src/infrastructure/series/`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `listSeries` | `() => Promise<SeriesSummary[]>` | All series with computed summary fields |
| `getSeries` | `(slug: string) => Promise<SeriesMeta \| null>` | Single series by slug |
| `createSeries` | `(name: string, description?: string) => Promise<SeriesMeta>` | Creates new series directory |
| `updateSeries` | `(slug, partial) => Promise<SeriesMeta>` | Updates name/description |
| `deleteSeries` | `(slug: string) => Promise<void>` | Removes series directory |
| `addVolume` | `(seriesSlug, bookSlug, volumeNumber?) => Promise<SeriesMeta>` | Adds book at position |
| `removeVolume` | `(seriesSlug, bookSlug) => Promise<SeriesMeta>` | Removes and renumbers |
| `reorderVolumes` | `(seriesSlug, orderedSlugs) => Promise<SeriesMeta>` | Reorders volumes |
| `getSeriesForBook` | `(bookSlug: string) => Promise<SeriesMeta \| null>` | Reverse lookup with cache |
| `readSeriesBible` | `(seriesSlug: string) => Promise<string>` | Reads series-bible.md |
| `writeSeriesBible` | `(seriesSlug, content) => Promise<void>` | Writes series-bible.md |
| `getSeriesBiblePath` | `(bookSlug: string) => Promise<string \| null>` | Absolute path for context building |
| `invalidateCache` | `() => void` | Clears reverse-lookup cache |

### ISeriesImportService

Implemented by: `SeriesImportService` (`src/application/`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `preview` | `(filePaths: string[]) => Promise<SeriesImportPreview>` | Batch-preview multiple files, detect series name |
| `checkTitles` | `(volumes: { volumeNumber, title }[]) => Promise<SeriesImportTitleProblem[]>` | Volumes whose title matches a live or archived book, or an earlier volume (#79) |
| `commit` | `(config: SeriesImportCommitConfig) => Promise<SeriesImportResult>` | Throws before creating anything when `checkTitles` reports a problem; otherwise creates books sequentially, creates/attaches the series, links volumes |

### IHelperService

Implemented by: `HelperService` (`src/application/HelperService.ts`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `sendMessage` | `(params: { message, conversationId, onEvent, sessionId?, callId? }) => Promise<void>` | Loads agent + user guide, streams via CLI |
| `getOrCreateConversation` | `() => Promise<Conversation>` | Returns or creates the single persistent helper conversation |
| `getMessages` | `(conversationId: string) => Promise<Message[]>` | Message history |
| `abortStream` | `(conversationId: string) => void` | Kill active CLI process |
| `resetConversation` | `() => Promise<void>` | Delete helper conversation |

### IFindReplaceService

Implemented by: `FindReplaceService` (`src/application/FindReplaceService.ts`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `preview` | `(bookSlug, searchTerm, options) => Promise<FindReplacePreviewResult>` | Match scan across all `chapters/*/draft.md`; up to 20 locations per file; sorted by match count desc |
| `apply` | `(params: { bookSlug, searchTerm, replacement, filePaths, options }) => Promise<FindReplaceApplyResult>` | Snapshots each file (source='user'), replaces all matches, writes updated content |

### IQueryService

Implemented by: `QueryService` (`src/application/QueryService.ts`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `loadTracker` | `(bookSlug) => Promise<QueryTracker>` | Parsed tracker from `source/query-tracker.md`; empty tracker if file missing |
| `saveTracker` | `(bookSlug, tracker) => Promise<void>` | Writes tracker back to `source/query-tracker.md` |
| `addTarget` | `(bookSlug, target) => Promise<QueryTarget>` | Adds target to tracker, generates ID |
| `updateTargetStatus` | `(bookSlug, targetId, status, responseDate?) => Promise<void>` | Updates target status, re-writes tracker |
| `removeTarget` | `(bookSlug, targetId) => Promise<void>` | Removes target + deletes query letter if present |
| `generateQueryLetter` | `(bookSlug, targetId, onEvent) => Promise<QueryLetter>` | AI-generates personalized query letter via Quill, streams via onEvent |
| `listQueryLetters` | `(bookSlug) => Promise<QueryLetter[]>` | Lists all `source/query-letters/*.md` files |
| `readQueryLetter` | `(bookSlug, targetSlug) => Promise<string>` | Reads a specific query letter file |
| `saveQueryLetter` | `(bookSlug, targetSlug, content) => Promise<void>` | Saves manually edited query letter |
| `researchTargets` | `(bookSlug, onEvent) => Promise<QueryResearchResult>` | Quill researches targets via web search, writes to tracker, streams response |
| `fillTargetField` | `(bookSlug, targetId, field, onEvent) => Promise<QueryFieldFillResult>` | Quill researches and fills a single field on an existing target |

### IChapterJobService

Implemented by: `ChapterDraftJobService` (`src/application/ChapterDraftJobService.ts`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `start` | `(bookSlug) => Promise<ChapterJobStatus>` | The running status. Throws when the book already has a running job, or an agent is already working on it |
| `stop` | `(bookSlug) => void` | Stops the running job and aborts its agent call |
| `getStatus` | `(bookSlug) => ChapterJobStatus` | The current or last job, or an `idle` status |
| `onChange` | `(listener) => () => void` | Subscribes to status changes (copies) |

### IChapterJobSteps

Implemented by: `createChapterSteps()` (`src/main/chapterSteps.ts`)

| Method | Signature | Returns |
|--------|-----------|---------|
| `sendChat` | `(params: SendMessageParams) => Promise<void>` | Streams, notifies, announces and snapshots changed files, like `chat:send` |
| `auditChapter` | `({ bookSlug, chapterSlug, conversationId, callId }) => Promise<AuditResult \| null>` | Like `verity:auditChapter` |
| `fixChapter` | `({ bookSlug, chapterSlug, conversationId, auditResult, callId }) => Promise<void>` | Like `verity:fixChapterWithAudit` |
| `runMotifAudit` | `({ bookSlug, callId }) => Promise<void>` | Like `verity:runMotifAudit` |

---

## Constants

### Product Identity

| Constant | Value | Used By |
|----------|-------|---------|
| `APP_NAME` | `'Novel Engine Spur'` (must match `package.json` `productName`) | dataFolderDialogs, Settings → About |
| `APP_REPO_URL` | `'https://github.com/Foozinator/novel-engine'` | Settings → About |
| `UPSTREAM_REPO_URL` | `'https://github.com/john-paul-ruf/novel-engine'` | Settings → About credit |

### Push channels (`src/domain/channels.ts`)

| Export | Shape | Used By |
|--------|-------|---------|
| `PUSH_CHANNELS` | `readonly ['books:changed', 'import:generationProgress', 'chat:streamEvent', 'chat:filesChanged', 'build:progress', 'revision:event', 'motifLedger:normalizing', 'window:maximized', 'window:unmaximized', 'query:onStream']` | `EventSink.broadcast`, preload subscription check in `handlers.test.ts` |
| `PushChannel` | `(typeof PUSH_CHANNELS)[number]` | `EventSink`, `CallContext.reply`, `ElectronEventSink` |

### AGENT_REGISTRY

`Record<AgentName, Omit<AgentMeta, 'name'>>` — metadata for all 9 agents.

| Agent | Filename | Role | Color | Thinking Budget | Max Turns |
|-------|----------|------|-------|----------------|-----------|
| Spark | SPARK.md | Story Pitch | #F59E0B | 4000 | 5 |
| Verity | VERITY-CORE.md | Ghostwriter | #8B5CF6 | 10000 | 60 |
| Ghostlight | GHOSTLIGHT.md | First Reader | #06B6D4 | 6000 | 15 |
| Lumen | LUMEN.md | Developmental Editor | #10B981 | 16000 | 15 |
| Sable | SABLE.md | Copy Editor | #EF4444 | 4000 | 20 |
| Forge | FORGE.md | Task Master | #F97316 | 8000 | 10 |
| Quill | QUILL.md | Publisher | #6366F1 | 4000 | 8 |
| Wrangler | WRANGLER.md | Revision Plan Parser | #71717A | 4000 | 3 |
| Helper | HELPER.md | Help & FAQ | #3B82F6 | 2000 | 5 |

### PIPELINE_PHASES

15-phase pipeline in order. See [Application](./APPLICATION.md) for detection logic.

### Run log constants (#87)

| Export | Shape | Purpose |
|--------|-------|---------|
| `RUN_LOG_FILE` | `'pipeline-log.jsonl'` | The run log, in the book folder |
| `PIPELINE_STATE_FILE` | `'pipeline-state.json'` | The legacy confirmation state the log migrates from |
| `PHASE_TYPES` | `Record<PhaseType, PhaseTypeDef>` | Label, agent, live outputs, gate, minimum words, rewrites chapters. `draft`, `revision` and `mechanical-fixes` are action-gated with no outputs; `build` outputs `dist/{slug}.md` with `minWords` 0; `readiness` (#89) outputs `source/readiness-report.md` |
| `phaseTypeOutputs(type, bookSlug)` | `string[]` | A type's outputs with `{slug}` filled in |
| `PASS_TEMPLATES` | `Record<PassKind, { label, types }>` | Runs each pass adds: revision = plan, revision, read, assessment; copy-edit = copy edit, fix plan, mechanical fixes; and so on |
| `DEFAULT_PLAN` | `PassKind[]` | conceive, draft, assess, revision, copy-edit, ship: 15 runs |
| `LEGACY_PHASE_SLOTS` | `{ legacyPhase, type, passKind, passIndex }[]` | `PIPELINE_PHASES[i]` ↔ run `i` of the default plan |

| Legacy phase | Type | Pass |
|---|---|---|
| pitch, scaffold | pitch, scaffold | conceive |
| first-draft | draft | draft |
| first-read, first-assessment | read, assessment | assess |
| revision-plan-1, revision, second-read, second-assessment | revision-plan, revision, read, assessment | revision |
| copy-edit, revision-plan-2, mechanical-fixes | copy-edit, fix-plan, mechanical-fixes | copy-edit |
| build, publish, query-agents | build, publish, query-agents | ship |

### AGENT_READ_GUIDANCE

`Record<CreativeAgentName, ReadGuidance>` — per-agent file access rules (alwaysRead, readIfRelevant, neverRead, optional readAfter). `readAfter` files are read only after the agent's main pass; multi-call read steps treat them as never-read. Ghostlight: `readAfter: ['source/voice-profile.md']` (the author's stated intent, compared against the reader experience after the read). Every creative agent except Ghostlight lists `series-bible.md` in `readIfRelevant`; Ghostlight's `readIfRelevant` is empty, so its read of a series book stays cold (#61). Entries are exact paths, directory prefixes (trailing `/`), or `*` single-segment patterns. Every agent lists `drafts/` in `neverRead`.

`DRAFTS_DIR` (`'drafts'`) and `draftDir(n)` (`drafts/draft-NN`) name the draft snapshot folders.

`CHAPTER_NOTES_PATTERN` (`'chapters/*/notes.md'`) — per-chapter author notes. In Ghostlight's `neverRead` (a cold reader never sees them); in Lumen's and Sable's `readIfRelevant`. The multi-call read steps use it to decide whether to list each chapter's notes next to its draft.

### AGENT_QUICK_ACTIONS

`Record<CreativeAgentName, QuickAction[]>` — pre-built prompt suggestions per agent. `QuickAction` is `{ label, prompt, fullPass? }`. `fullPass: true` marks the actions that mean a whole multi-call pass (Read the manuscript, Full assessment, Copy edit, Create revision plan, Plan copy fixes) (#111). `isFullPassAction(agent, label)` looks the label up; unknown labels and non-creative agents → `false`.

### PHASE_STARTER_ACTIONS / getPhaseStarterActions

`Partial<Record<PipelinePhaseId, string[]>>` — curated starter labels per phase for the workbench phase starter card. Values are labels from the phase agent's `AGENT_QUICK_ACTIONS`, so prompts live in one place. Excludes Hot Take (PhaseHeader has a chip) and the granular-pass fallbacks. Every agent phase has an entry; `build` has none.

`getPhaseStarterActions(phaseId, agent): QuickAction[]` — resolves the labels to actions in listed order, skipping unknown labels. A phase with no entry gets the agent's full list. No agent, Wrangler or Helper → `[]`.

### Context Budget Constants

| Constant | Value | Purpose |
|----------|-------|---------|
| `CHARS_PER_TOKEN` | 4 | Token estimation ratio |
| `MAX_CONTEXT_TOKENS` | 200,000 | Opus context window |
| `CONTEXT_RESERVE_TOKENS` | 14,000 | Response + system prompt overhead |
| `TURN_BUDGET_THRESHOLDS` | `{ generous: 0.40, moderate: 0.20, tight: 0.10 }` | Conversation compaction triggers |
| `TURN_KEEP_COUNTS` | `{ moderate: 8, tight: 4, critical: 2 }` | Turns kept per compaction level |

### Other Constants

| Constant | Value | Purpose |
|----------|-------|---------|
| `PITCH_ROOM_SLUG` | `'__pitch-room__'` | Reserved book slug for pitch room |
| `REVISION_SESSION_COMPLETE_MARKER` | `'<!-- session-complete -->'` | Verity's last line when a revision-queue session is finished. The queue completes a session only on this marker. |
| `REVISION_QUEUE_PROTOCOL` | `string` | Appended to Verity's system prompt for every revision-queue session. Tells her when to emit the marker. |
| `MAX_AUTO_GATE_REPLIES` | `8` | Quick replies the queue sends on its own (auto modes, Approve All) per session run before it pauses for the author |
| `HELPER_SLUG` | `'__helper__'` | Reserved book slug for helper conversations |
| `BOOK_HISTORY_DIR` | `'.novel-engine'` | History dir inside a *staged* book folder (never in a live one) |
| `BOOK_HISTORY_FILE` | `'history.sqlite'` | Per-book history snapshot file name |
| `toStoredBookPath(relativePath)` | `(string) => string` | Stored form of a book-relative path: every `\` becomes `/`. `VersionService` keys `file_versions` rows by it |
| `isBodyChapterSlug(slug)` | `(string) => boolean` | True for `NN-slug` with number 01 or higher. False for `00-N-…` front matter and `zN-…` back matter. Used by `VersionService`, `BuildService` |
| `isVerityDraftPath(path)` | `(string) => boolean` | True for `chapters/<body chapter>/draft.md`. Decides tracked-edit UI in `ManuscriptView` and the Explorer's Edit button |
| `CREATIVE_AGENT_NAMES` | 7-element array | UI agent lists (excludes Wrangler) |
| `WRANGLER_MODEL` | `'claude-sonnet-4-20250514'` | Model for plan parsing |
| `AGENT_RESPONSE_BUFFER` | `Record<AgentName, number>` | Per-agent expected response sizes |
| `DEFAULT_SETTINGS` | `AppSettings` | Default values for all settings (includes `providers` and `activeProviderId`) |
| `AVAILABLE_MODELS` | 3-element array | **(deprecated)** `opus`, `sonnet`, `haiku` aliases. Use `BUILT_IN_PROVIDER_CONFIGS[0].models` or `IProviderRegistry.listAllModels()` |
| `CLAUDE_CLI_PROVIDER_ID` | `'claude-cli'` | Built-in Claude CLI provider ID |
| `CLAUDE_CLI_AGENT_TOOLS` | `readonly string[]` (`Read`, `Write`, `Edit`, `Grep`, `Glob`, `Agent`, `ToolSearch`, `WebSearch`, `TodoWrite`) | `--tools` value: every built-in tool an agent has, before the optional `WebFetch` |
| `CLAUDE_CLI_BOOK_TOOLS_SERVER` | `'book'` | MCP server name of the book file tools |
| `CLAUDE_CLI_BOOK_TOOLS` | `['move', 'trash', 'word_count']` | Tools that server offers |
| `buildClaudeCliAllowedTools(options)` | `({ scopes: string[]; webFetch: boolean; bookTools?: boolean }) => string` | `--allowedTools` value. `Read`/`Write`/`Edit`/`Grep`/`Glob` once per scope (absolute path, `/**` for a tree), never bare; `WebSearch Task TodoWrite`; `WebFetch` only when `webFetch`; `mcp__book__*` only when `bookTools`. Replaces `CLAUDE_CLI_ALLOWED_TOOLS`. |
| `toClaudeCliRulePath(absPath)` | `(string) => string` | Absolute path in CLI permission-rule form: `//home/u/…`, Windows `C:\…` → `//c/…` (a single leading slash is project-relative) |
| `isSafePathSegment(value)` | `(unknown) => value is string` | True for one folder/file name: non-empty, not only dots and spaces, no `/` `\` `:` or NUL. Used for book, series and pitch slugs and draft IDs |
| `slugifyBookTitle(title)` | `(string) => string` | Book folder name: lowercase ASCII letters and digits, other runs → `-`, trimmed. Titles that differ only in case or punctuation share a folder (#79). Used by `FileSystemService.slugify()`, `SeriesImportService.checkTitles()` |
| `describeBookTitleConflict(newTitle, conflict)` | `(string, BookTitleConflict) => string` | User-facing refusal, e.g. `A book titled "X" already exists. Choose another title.` Adds the case/punctuation note when the titles differ. Shared by `createBook`, rename, series import and the renderer |
| `bookTitleFromPitch(content)` | `(string) => string` | First `# ` heading of a Pitch Room draft, else `'Untitled Book'`. Used by `promotePitchToBook` and `pitchRoomStore` |
| `TEXT_FILE_EXTENSIONS` | `ReadonlySet<string>` (`.md .markdown .txt .json .yaml .yml .csv .tsv .html .htm .xml .css`) | Extensions opened as text by the Files preview, the editor and find-and-replace |
| `isTextFilePath(filePath)` | `(string) => boolean` | True when the extension (any case) is in `TEXT_FILE_EXTENSIONS`. No extension or a bare dotfile is not text. Used by ExplorerTab, ManuscriptView, FindReplaceService and `FileSystemService.writeFile` |
| `CLAUDE_CLI_AGENT_ENV` | `Record` of six env overrides | For agent runs: `@path` stays plain text; no auto memory, account connectors, git instructions or background subagents; Windows child lookups skip the working directory |
| `CLAUDE_PROJECT_CONFIG_DIR` | `'.claude'` | Claude CLI project-config folder; removed from books on unarchive and data-folder import |
| `OPENCODE_CLI_PROVIDER_ID` | `'opencode-cli'` | Reserved for future OpenCode CLI provider |
| `OLLAMA_CLI_PROVIDER_ID` | `'ollama-cli'` | Built-in Ollama provider ID |
| `LLAMA_SERVER_PROVIDER_ID` | `'llama-server'` | Built-in llama-server provider ID |
| `CODEX_CLI_PROVIDER_ID` | `'codex-cli'` | Built-in Codex CLI provider ID |
| `CODEX_CLI_ENABLED` | `true` | Codex provider switch. Off, the composition root doesn't register the provider and `settings:detectCodexCli` returns `false` |
| `CLAUDE_CLI_ALIAS_MODELS` | `ModelInfo[]` (3 elements) | Claude CLI aliases `opus`, `sonnet`, `haiku`. The CLI resolves each to the current recommended model. `best` is deliberately excluded (it resolves to Fable). |
| `BUILT_IN_PROVIDER_CONFIGS` | `ProviderConfig[]` (4 elements) | Built-in Claude, Ollama, llama-server, and Codex configs. Claude ships `CLAUDE_CLI_ALIAS_MODELS` with `defaultModel: 'opus'`. Codex includes fallback `gpt-5.3-codex`. |
| `FABLE_MODEL_ID` | `'fable'` | CLI alias. Added to the Claude model list only after the on-demand Settings check succeeds. Never a default; never probed at launch. |
| `FABLE_MODEL_INFO` | `ModelInfo` | The Fable entry `FableAccessService` adds to the `claude-cli` provider. |
| `LEGACY_CLAUDE_CLI_MODEL_IDS` | `readonly string[]` | Dated IDs shipped by earlier releases (`claude-opus-4-20250514`, `claude-sonnet-4-20250514`, `claude-fable-5`). Replaced on load by `migrateClaudeModelAliases`. |
| `CLAUDE_CLI_PRIMARY_MODEL` | `'opus'` | Derived from the Claude config's `defaultModel` |
| `CLAUDE_CLI_SECONDARY_MODEL` | `'sonnet'` | First Claude model that differs from the primary |
| `MODEL_PRICING` | `Record<string, ModelPricing>` | USD per 1M tokens. Alias entries first (`opus` $4/$20, `sonnet` $2/$10, `haiku` $0.10/$0.50, `fable` $10/$50, as of 2026-10), then the full IDs they resolved to (`claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`, `claude-fable-5-1`), then legacy dated IDs. The first entry is the fallback price. |
| `getModelPricing(modelId)` | `(string) => ModelPricing` | Exact entry → family alias for an unlisted `claude-<family>-N[-M]` ID → first entry. Used by `StatisticsService`. |
| `CACHE_READ_PRICE_MULTIPLIER` | `number` (0.1) | Cache-read price as a multiple of input price. Only for usage with no reported cost. |
| `CACHE_WRITE_PRICE_MULTIPLIER` | `number` (1.25) | Cache-write price as a multiple of input price (5-minute rate; 1-hour writes cost 2×, so a lower bound). Only for usage with no reported cost. |
| `PROSE_FONT_SIZE_DEFAULT` / `_MIN` / `_MAX` / `_STEP` | `number` | Reading font size for `ProseViewer`: 16.5 px default, 12–28 px range, 1 px step |
| `clampProseFontSize(size)` | `(number) => number` | Clamps to the range, rounds to 0.5 px; non-finite → default |
| `PROSE_FONTS` | `ReadonlyArray<{ id, label, stack }>` | Reading font presets: Fraunces (default), Classic serif (Georgia), Sans (Inter), Monospace (JetBrains Mono) |
| `sanitizeFontFamilyName(name)` | `(string) => string` | Keeps letters, digits, space, `_ . -`; collapses spaces; max 64 chars |
| `resolveProseFontStack(font, custom?)` | `(ProseFontId \| undefined, string?) => string` | CSS `font-family` for a reading-font setting. Custom names are sanitised, quoted and followed by the Fraunces stack; empty or unknown → Fraunces stack |
| `CLAUDE_CLI_UPDATE_CHECK_INTERVAL_MS` | `number` | 7 days — minimum gap between launch-time update offers |
| `CLAUDE_CLI_MANUAL_UPDATE_COMMAND` | `'claude update'` | Shown when the in-app update can't update the install |
| `parseClaudeCliVersion(output)` | `(string) => string \| null` | Version from `claude --version` output |
| `parseClaudeCliVersionError(message)` | `(string) => { currentVersion, requiredVersion } \| null` | Recognises "… does not support this model; version X or newer is required" |
| `isVersionAtLeast(version, minimum)` | `(string, string) => boolean` | Numeric dotted-version comparison |
| `formatModelLabel(modelId)` | `(string) => string` | `claude-opus-5-5` → "Opus 5.5", `claude-opus-4-20250514` → "Opus 4"; anything else unchanged. Renderer-safe (pure). |
| `FILE_MANIFEST_KEYS` | 13-element array | Canonical file paths for context |
| `VERITY_PHASE_FILES` | Partial record | Maps pipeline phases to Verity sub-prompt filenames |
| `VERITY_AUDIT_MODEL` | `CLAUDE_CLI_SECONDARY_MODEL` (`'sonnet'`) | Model for audit pass |
| `VERITY_AUDIT_FIX_THRESHOLD` | `'moderate'` | Severity threshold for auto-fix |
| `MOTIF_AUDIT_CADENCE` | 3 | Run motif/phrase audit every N chapters |
| `AUTO_DRAFT_PROMPT` | string | The message that asks Verity for the next chapter, or `DRAFT_COMPLETE`. Used by the desktop auto-draft loop and the chapter job (#73) |
| `MAX_AUDIT_FIX_RETRIES` | 3 | Retries for a drafted chapter's audit/fix pass after a transient failure |

### Prompt Templates (Extracted to Agent Files)

Prompt templates formerly in constants.ts have been extracted to `agents/*.md` files, loaded at runtime via `AgentService.loadRaw()`:

| Agent File | Purpose | Loaded By |
|-----------|---------|-----------|
| `VOICE-SETUP.md` | Voice profile interview | ChatService |
| `AUTHOR-PROFILE.md` | Author profile creation | ChatService |
| `PITCH-ROOM.md` | Pitch room brainstorming (uses `{{BOOKS_PATH}}` placeholder) | ChatService |
| `HOT-TAKE.md` | Informal manuscript assessment | ChatService |
| `MOTIF-AUDIT.md` | Scoped phrase & motif audit (Lens 8) | ChatService |
| `ADHOC-REVISION.md` | Direct feedback revision mode | ChatService |
| `REVISION-VERIFICATION.md` | Post-revision verification | ChatService |
| `VERITY-FIX.md` | Audit fix pass (audit JSON appended at runtime) | ChatService |
| `WRANGLER-PARSE.md` | Revision plan JSON parsing | RevisionQueueService |

### Status Message Pools — `src/domain/statusMessages.ts`

Extracted to a separate file. Zero imports — pure functions over static arrays.

- `randomPreparingStatus()` — 45+ messages for context preparation phase
- `randomWaitingStatus()` — 45+ messages for waiting phase
- `randomRespondingStatus()` — 45+ messages for response streaming phase
- `randomPitchRoomFlavor()` — 16 messages for Pitch Room empty state

### Find & Replace

| Type | Shape | Used By |
|------|-------|---------|
| `FindReplaceOptions` | `{ caseSensitive: boolean, useRegex: boolean }` | `IFindReplaceService`, preload, modal |
| `FindReplaceMatchLocation` | `{ lineNumber, lineText, matchStart, matchEnd }` | `FindReplacePreviewItem.matches[]` |
| `FindReplacePreviewItem` | `{ filePath, matchCount, matches: FindReplaceMatchLocation[] }` | `FindReplacePreviewResult.items[]` |
| `FindReplacePreviewResult` | `{ items, totalMatchCount, searchTerm, options }` | `IFindReplaceService.preview()` return |
| `FindReplaceApplyResult` | `{ filesChanged, totalReplacements, details: { filePath, replacements }[] }` | `IFindReplaceService.apply()` return |

---

## Pipeline Phases Table

| Phase ID | Label | Agent | Complete When |
|----------|-------|-------|---------------|
| `pitch` | Story Pitch | Spark | `source/pitch.md` exists |
| `scaffold` | Story Scaffold | Verity | `source/scene-outline.md` exists |
| `first-draft` | First Draft | Verity | Chapters exist with >1000 total words + book status advanced |
| `first-read` | First Read | Ghostlight | `source/reader-report.md` exists |
| `first-assessment` | Structural Assessment | Lumen | `source/dev-report.md` exists |
| `revision-plan-1` | Revision Plan | Forge | `project-tasks.md` + `revision-prompts.md` exist, or a plan archive (`project-tasks-vN.md` / `revision-prompts-vN.md`) exists |
| `revision` | Revision | Verity | A `reader-report-vN.md` archive exists. Action-gated: never `pending-completion`; completed by Complete Revision |
| `second-read` | Second Read | Ghostlight | `reader-report.md` differs (word count) from the newest `reader-report-vN.md` |
| `second-assessment` | Second Assessment | Lumen | `dev-report.md` differs (word count) from the newest `dev-report-vN.md` |
| `copy-edit` | Copy Edit | Sable | `source/audit-report.md` exists |
| `revision-plan-2` | Fix Planning | Forge | Live plan + `audit-report.md` + a plan archive exist, and the live plan differs from the newest archived plan |

Archives (`-vN`) are written by the app (`src/application/archives.ts`), never by agents, and are never overwritten or deleted (#81).
| `mechanical-fixes` | Mechanical Fixes | Verity | `audit-report.md` exists AND book status >= 'copy-edit' |
| `build` | Build | (none) | `dist/output.md` exists |
| `publish` | Publish & Audit | Quill | `source/metadata.md` exists |
| `query-agents` | Query Agents | Quill | `source/query-tracker.md` exists |
