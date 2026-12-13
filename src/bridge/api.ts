import type {
  ActiveStreamInfo,
  AgentMeta,
  AgentName,
  AppSettings,
  ApprovalAction,
  AuditResult,
  BookMeta,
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
  DataFolderInfo,
  PromptSyncStatus,
  FileDiff,
  FileEntry,
  FileVersion,
  FileVersionSource,
  FileVersionSummary,
  Message,
  MotifLedger,
  PipelinePhase,
  PipelinePhaseId,
  RunSummary,
  PassKind,
  PlanRun,
  PitchDraft,
  QueryStatus,
  QueryTarget,
  QueryTracker,
  QueryLetter,
  QueryResearchResult,
  QueryFieldFillResult,
  QueryFillableField,
  QueueMode,
  QueueStatus,
  RevisionPlan,
  RevisionQueueEvent,
  SendMessageParams,
  ShelvedPitch,
  ShelvedPitchMeta,
  StreamEvent,
  StreamSessionRecord,
  UsageRecord,
  UsageSummary,
  ModelInfo,
  ProviderConfig,
  ProviderId,
  ProviderStatus,
  ImportPreview,
  ImportCommitConfig,
  ImportResult,
  SeriesImportCommitConfig,
  SeriesImportPreview,
  SeriesImportResult,
  SeriesImportTitleProblem,
  SeriesMeta,
  SeriesSummary,
  SourceGenerationEvent,
  FindReplaceApplyResult,
  FindReplaceOptions,
  FindReplacePreviewResult,
  ManuscriptAssembly,
  BookDashboardData,
  BookStatistics,
  ChapterJobStatus,
  ClaudeCliUpdateReminder,
  ClaudeCliUpdateResult,
  FableProbeResult,
  QuotaSnapshot,
  DraftChapterChange,
  DraftChapterDiff,
  DraftRef,
  DraftRestoreResult,
  DraftSummary,
} from '@domain/types';

/**
 * The channel transport a bridge runs over. Electron's preload implements it
 * with `ipcRenderer`; the browser build implements it with a WebSocket (#73).
 * `on` returns an unsubscribe function.
 */
export interface BridgeTransport {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  invoke(channel: string, ...args: unknown[]): Promise<any>;
  send(channel: string, ...args: unknown[]): void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  on(channel: string, callback: (...args: any[]) => void): () => void;
}

/** Build `window.novelEngine` over any transport. One definition, so the desktop and browser bridges cannot drift. */
export function createNovelEngineApi(t: BridgeTransport) {
  return {  // Settings
  settings: {
    load: (): Promise<AppSettings> => t.invoke('settings:load'),
    detectClaudeCli: (): Promise<boolean> => t.invoke('settings:detectClaudeCli'),
    detectCodexCli: (): Promise<boolean> => t.invoke('settings:detectCodexCli'),
    detectOllamaCli: (): Promise<boolean> => t.invoke('settings:detectOllamaCli'),
    update: (partial: Partial<AppSettings>): Promise<void> => t.invoke('settings:update', partial),
    saveAuthorProfile: (content: string): Promise<void> =>
      t.invoke('settings:saveAuthorProfile', content),
    loadAuthorProfile: (): Promise<string> =>
      t.invoke('settings:loadAuthorProfile'),
  },

  // Claude CLI updates
  claudeCli: {
    checkUpdateReminder: (): Promise<ClaudeCliUpdateReminder> => t.invoke('claudeCli:checkUpdateReminder'),
    runUpdate: (): Promise<ClaudeCliUpdateResult> => t.invoke('claudeCli:runUpdate'),
    checkFableAccess: (): Promise<FableProbeResult> => t.invoke('claudeCli:checkFableAccess'),
  },

  // Quota (subscription accounts)
  quota: {
    get: (): Promise<QuotaSnapshot[]> => t.invoke('quota:get'),
    refresh: (): Promise<QuotaSnapshot[]> => t.invoke('quota:refresh'),
    /** Subscribe to `quota:changed`. Returns a cleanup function. */
    onChanged: (callback: (snapshots: QuotaSnapshot[]) => void): (() => void) =>
      t.on('quota:changed', (snapshots: QuotaSnapshot[]) => callback(snapshots)),
  },

  // Agents
  agents: {
    list: (): Promise<AgentMeta[]> => t.invoke('agents:list'),
    get: (name: AgentName): Promise<AgentMeta> => t.invoke('agents:get', name),
    promptSync: (): Promise<PromptSyncStatus> => t.invoke('agents:promptSync'),
  },

  // Data folder (#39) — change/reset restart the app on success
  dataFolder: {
    get: (): Promise<DataFolderInfo> => t.invoke('dataFolder:get'),
    change: (): Promise<boolean> => t.invoke('dataFolder:change'),
    reset: (): Promise<boolean> => t.invoke('dataFolder:reset'),
  },

  // Books
  books: {
    list: (): Promise<BookSummary[]> => t.invoke('books:list'),
    getActiveSlug: (): Promise<string> => t.invoke('books:getActiveSlug'),
    setActive: (slug: string): Promise<void> => t.invoke('books:setActive', slug),
    create: (title: string): Promise<BookMeta> => t.invoke('books:create', title),
    findTitleConflict: (title: string): Promise<BookTitleConflict | null> =>
      t.invoke('books:findTitleConflict', title),
    getMeta: (slug: string): Promise<BookMeta> => t.invoke('books:getMeta', slug),
    updateMeta: (slug: string, partial: Partial<BookMeta>): Promise<BookMeta> =>
      t.invoke('books:updateMeta', slug, partial),
    wordCount: (slug: string): Promise<{ slug: string; wordCount: number }[]> =>
      t.invoke('books:wordCount', slug),
    uploadCover: (bookSlug: string): Promise<string | null> =>
      t.invoke('books:uploadCover', bookSlug),
    getCoverImagePath: (bookSlug: string): Promise<string | null> =>
      t.invoke('books:getCoverImagePath', bookSlug),
    getAbsolutePath: (bookSlug: string, relativePath: string): Promise<string> =>
      t.invoke('books:getAbsolutePath', bookSlug, relativePath),

    archive: (slug: string): Promise<void> =>
      t.invoke('books:archive', slug),
    unarchive: (slug: string): Promise<BookMeta> =>
      t.invoke('books:unarchive', slug),
    listArchived: (): Promise<BookSummary[]> =>
      t.invoke('books:listArchived'),
    assembleManuscript: (bookSlug: string): Promise<ManuscriptAssembly> =>
      t.invoke('books:assembleManuscript', bookSlug),

    /**
     * Subscribe to `books:changed` — fired by the main process when a new
     * book directory is detected in (or removed from) the books folder at runtime.
     * Returns a cleanup function; call it in useEffect's return to unsubscribe.
     */
    onChanged: (callback: () => void): (() => void) => {
      return t.on('books:changed', () => callback());
    },
  },

  // Manuscript Import
  import: {
    selectFile: (): Promise<string | null> =>
      t.invoke('import:selectFile'),
    preview: (filePath: string): Promise<ImportPreview> =>
      t.invoke('import:preview', filePath),
    commit: (config: ImportCommitConfig): Promise<ImportResult> =>
      t.invoke('import:commit', config),
    generateSources: (bookSlug: string, stepIndexes?: number[]): Promise<void> =>
      t.invoke('import:generateSources', bookSlug, stepIndexes),
    onGenerationProgress: (callback: (event: SourceGenerationEvent) => void) => {
      return t.on('import:generationProgress', (event: SourceGenerationEvent) => callback(event));
    },
  },

  // Import from another Novel Engine data folder (#37)
  dataFolderImport: {
    selectFolder: (): Promise<string | null> =>
      t.invoke('import:selectDataFolder'),
    preview: (sourcePath: string): Promise<DataFolderPreview> =>
      t.invoke('import:dataFolderPreview', sourcePath),
    commit: (config: DataFolderImportConfig): Promise<DataFolderImportResult> =>
      t.invoke('import:dataFolderCommit', config),
  },

  // Series Import
  seriesImport: {
    selectFiles: (): Promise<string[] | null> =>
      t.invoke('import:selectFiles'),
    preview: (filePaths: string[]): Promise<SeriesImportPreview> =>
      t.invoke('import:seriesPreview', filePaths),
    checkTitles: (volumes: Array<{ volumeNumber: number; title: string }>): Promise<SeriesImportTitleProblem[]> =>
      t.invoke('import:seriesCheckTitles', volumes),
    commit: (config: SeriesImportCommitConfig): Promise<SeriesImportResult> =>
      t.invoke('import:seriesCommit', config),
  },

  // Files
  files: {
    read: (bookSlug: string, path: string): Promise<string> =>
      t.invoke('files:read', bookSlug, path),
    write: (bookSlug: string, path: string, content: string): Promise<void> =>
      t.invoke('files:write', bookSlug, path, content),
    exists: (bookSlug: string, path: string): Promise<boolean> =>
      t.invoke('files:exists', bookSlug, path),
    listDir: (bookSlug: string, path?: string): Promise<FileEntry[]> =>
      t.invoke('files:listDir', bookSlug, path),
    delete: (bookSlug: string, relativePath: string): Promise<void> =>
      t.invoke('files:delete', bookSlug, relativePath),
  },

  // Versions (file history)
  versions: {
    getHistory: (bookSlug: string, filePath: string, limit?: number, offset?: number): Promise<FileVersionSummary[]> =>
      t.invoke('versions:getHistory', bookSlug, filePath, limit, offset),
    getVersion: (versionId: number): Promise<FileVersion | null> =>
      t.invoke('versions:getVersion', versionId),
    getDiff: (oldVersionId: number | null, newVersionId: number): Promise<FileDiff> =>
      t.invoke('versions:getDiff', oldVersionId, newVersionId),
    revert: (bookSlug: string, filePath: string, versionId: number): Promise<FileVersion> =>
      t.invoke('versions:revert', bookSlug, filePath, versionId),
    getCount: (bookSlug: string, filePath: string): Promise<number> =>
      t.invoke('versions:getCount', bookSlug, filePath),
    snapshot: (bookSlug: string, filePath: string, source: FileVersionSource): Promise<FileVersion | null> =>
      t.invoke('versions:snapshot', bookSlug, filePath, source),
    getUserEdits: (bookSlug: string, filePath: string): Promise<FileDiff | null> =>
      t.invoke('versions:getUserEdits', bookSlug, filePath),
    getChapterEditStatuses: (bookSlug: string): Promise<ChapterEditStatus[]> =>
      t.invoke('versions:getChapterEditStatuses', bookSlug),
  },

  // Chat
  chat: {
    createConversation: (params: {
      bookSlug: string;
      agentName: AgentName;
      pipelinePhase: PipelinePhaseId | null;
      purpose?: ConversationPurpose;
    }): Promise<Conversation> =>
      t.invoke('chat:createConversation', params),
    getConversations: (bookSlug: string): Promise<Conversation[]> =>
      t.invoke('chat:getConversations', bookSlug),
    getMessages: (conversationId: string): Promise<Message[]> =>
      t.invoke('chat:getMessages', conversationId),
    deleteConversation: (conversationId: string): Promise<void> =>
      t.invoke('chat:deleteConversation', conversationId),
    send: (params: SendMessageParams): Promise<void> =>
      t.invoke('chat:send', params),
    abort: (conversationId: string): Promise<void> =>
      t.invoke('chat:abort', conversationId),
    isCliIdle: (bookSlug?: string): Promise<boolean> =>
      t.invoke('chat:isCliIdle', bookSlug),
    getActiveStream: (): Promise<ActiveStreamInfo | null> =>
      t.invoke('chat:getActiveStream'),
    getActiveStreamForBook: (bookSlug: string): Promise<ActiveStreamInfo | null> =>
      t.invoke('chat:getActiveStreamForBook', bookSlug),
    getOrphanedSessions: (): Promise<StreamSessionRecord[]> =>
      t.invoke('chat:getOrphanedSessions'),
    deepDive: (params: { bookSlug: string; chapterSlug: string; conversationId?: string; callId?: string }): Promise<{ conversationId: string }> =>
      t.invoke('chat:deepDive', params),
    onStreamEvent: (callback: (event: StreamEvent) => void) => {
      return t.on('chat:streamEvent', (event: StreamEvent) => callback(event));
    },
    onFilesChanged: (callback: (paths: string[], bookSlug?: string) => void) => {
      return t.on('chat:filesChanged', (paths: string[], bookSlug?: string) => callback(paths, bookSlug));
    },
  },

  // Pipeline
  drafts: {
    /** Draft snapshots of the manuscript, newest first (#87). */
    list: (bookSlug: string): Promise<DraftSummary[]> =>
      t.invoke('drafts:list', bookSlug),
    compare: (bookSlug: string, from: number, to: DraftRef): Promise<DraftChapterChange[]> =>
      t.invoke('drafts:compare', bookSlug, from, to),
    diff: (bookSlug: string, from: number, to: DraftRef, chapterSlug: string): Promise<DraftChapterDiff> =>
      t.invoke('drafts:diff', bookSlug, from, to, chapterSlug),
    /** Put a draft's chapters back; the current text is snapshotted first. */
    restore: (bookSlug: string, draft: number): Promise<DraftRestoreResult> =>
      t.invoke('drafts:restore', bookSlug, draft),
  },

  pipeline: {
    detect: (bookSlug: string): Promise<PipelinePhase[]> =>
      t.invoke('pipeline:detect', bookSlug),
    getActive: (bookSlug: string): Promise<PipelinePhase | null> =>
      t.invoke('pipeline:getActive', bookSlug),
    /** The runs that have output files, with where each output lives now (#87). */
    runs: (bookSlug: string): Promise<RunSummary[]> =>
      t.invoke('pipeline:runs', bookSlug),
    /** Every run of the book's plan, in order (#87). Empty for a book without a log. */
    plan: (bookSlug: string): Promise<PlanRun[]> =>
      t.invoke('pipeline:plan', bookSlug),
    /** Insert a pass before the current run. */
    addPass: (bookSlug: string, kind: PassKind): Promise<void> =>
      t.invoke('pipeline:addPass', bookSlug, kind),
    approveRun: (bookSlug: string, runId: string): Promise<void> =>
      t.invoke('pipeline:approveRun', bookSlug, runId),
    declineRun: (bookSlug: string, runId: string): Promise<void> =>
      t.invoke('pipeline:declineRun', bookSlug, runId),
    markPhaseComplete: (bookSlug: string, phaseId: PipelinePhaseId): Promise<void> =>
      t.invoke('pipeline:markPhaseComplete', bookSlug, phaseId),
    completeRevision: (bookSlug: string): Promise<void> =>
      t.invoke('pipeline:completeRevision', bookSlug),
    /**
     * Confirm that a phase's work is accepted and the pipeline should advance.
     * Transitions a 'pending-completion' phase to 'complete' and unlocks the
     * next phase. Idempotent — safe to call on already-confirmed phases.
     */
    confirmAdvancement: (bookSlug: string, phaseId: PipelinePhaseId): Promise<void> =>
      t.invoke('pipeline:confirmAdvancement', bookSlug, phaseId),
    /**
     * Revert a completed phase, moving it back to pending-completion or active.
     * Also reverts all subsequent phases to locked. Non-destructive for
     * file-existence phases — agent output files remain on disk.
     */
    revertPhase: (bookSlug: string, phaseId: PipelinePhaseId): Promise<void> =>
      t.invoke('pipeline:revertPhase', bookSlug, phaseId),
  },

  // Build
  build: {
    run: (bookSlug: string): Promise<BuildResult> =>
      t.invoke('build:run', bookSlug),
    isPandocAvailable: (): Promise<boolean> =>
      t.invoke('build:isPandocAvailable'),
    onProgress: (callback: (message: string) => void) => {
      return t.on('build:progress', (msg: string) => callback(msg));
    },
    exportZip: (bookSlug: string): Promise<string | null> =>
      t.invoke('build:exportZip', bookSlug),
  },

  // Catalog Export
  catalog: {
    exportZip: (): Promise<string | null> =>
      t.invoke('catalog:exportZip'),
  },

  // Shelved Pitches
  pitches: {
    list: (): Promise<ShelvedPitchMeta[]> => t.invoke('pitches:list'),
    read: (slug: string): Promise<ShelvedPitch> => t.invoke('pitches:read', slug),
    delete: (slug: string): Promise<void> => t.invoke('pitches:delete', slug),
    shelve: (bookSlug: string, logline?: string): Promise<ShelvedPitchMeta> =>
      t.invoke('pitches:shelve', bookSlug, logline),
    restore: (pitchSlug: string, title?: string): Promise<BookMeta> =>
      t.invoke('pitches:restore', pitchSlug, title),
  },

  // Pitch Room
  pitchRoom: {
    listDrafts: (): Promise<PitchDraft[]> =>
      t.invoke('pitchRoom:listDrafts'),
    getDraft: (conversationId: string): Promise<PitchDraft | null> =>
      t.invoke('pitchRoom:getDraft', conversationId),
    readContent: (conversationId: string): Promise<string> =>
      t.invoke('pitchRoom:readContent', conversationId),
    promote: (conversationId: string, title?: string): Promise<BookMeta> =>
      t.invoke('pitchRoom:promote', conversationId, title),
    shelve: (conversationId: string, logline?: string): Promise<ShelvedPitchMeta> =>
      t.invoke('pitchRoom:shelve', conversationId, logline),
    discard: (conversationId: string): Promise<void> =>
      t.invoke('pitchRoom:discard', conversationId),
  },

  // Verity Pipeline (audit/fix)
  verity: {
    auditChapter: (bookSlug: string, chapterSlug: string, opts?: { callId?: string; conversationId?: string }): Promise<AuditResult | null> =>
      t.invoke('verity:auditChapter', bookSlug, chapterSlug, opts?.callId, opts?.conversationId),
    fixChapter: (bookSlug: string, chapterSlug: string, conversationId: string, auditResult?: AuditResult, callId?: string): Promise<void> =>
      auditResult
        ? t.invoke('verity:fixChapterWithAudit', bookSlug, chapterSlug, conversationId, JSON.stringify(auditResult), callId)
        : t.invoke('verity:fixChapter', bookSlug, chapterSlug, conversationId, callId),
    runMotifAudit: (bookSlug: string, callId?: string): Promise<void> =>
      t.invoke('verity:runMotifAudit', bookSlug, callId),
  },

  // Chapter job: "Draft next chapter" run on the server (#73)
  chapterJob: {
    start: (bookSlug: string): Promise<ChapterJobStatus> => t.invoke('chapterJob:start', bookSlug),
    status: (bookSlug: string): Promise<ChapterJobStatus> => t.invoke('chapterJob:status', bookSlug),
    stop: (bookSlug: string): Promise<void> => t.invoke('chapterJob:stop', bookSlug),
    onEvent: (callback: (status: ChapterJobStatus) => void) => {
      return t.on('chapterJob:event', (status: ChapterJobStatus) => callback(status));
    },
  },

  // Hot Take
  hotTake: {
    start: (bookSlug: string): Promise<{ conversationId: string; callId: string }> =>
      t.invoke('hot-take:start', bookSlug),
  },

  // Ad Hoc Revision
  adhocRevision: {
    start: (bookSlug: string, description: string): Promise<{ conversationId: string; callId: string }> =>
      t.invoke('adhoc-revision:start', bookSlug, description),
  },

  // Usage
  usage: {
    summary: (bookSlug?: string): Promise<UsageSummary> =>
      t.invoke('usage:summary', bookSlug),
    byConversation: (conversationId: string): Promise<UsageRecord[]> =>
      t.invoke('usage:byConversation', conversationId),
  },

  // Revision Queue
  revision: {
    loadPlan: (bookSlug: string): Promise<RevisionPlan> =>
      t.invoke('revision:loadPlan', bookSlug),
    clearCache: (bookSlug: string): Promise<void> =>
      t.invoke('revision:clearCache', bookSlug),
    runSession: (planId: string, sessionId: string): Promise<void> =>
      t.invoke('revision:runSession', planId, sessionId),
    resumeSession: (planId: string, sessionId: string): Promise<void> =>
      t.invoke('revision:resumeSession', planId, sessionId),
    runAll: (planId: string, selectedSessionIds?: string[]): Promise<void> =>
      t.invoke('revision:runAll', planId, selectedSessionIds),
    respondToGate: (planId: string, sessionId: string, action: ApprovalAction, message?: string): Promise<void> =>
      t.invoke('revision:respondToGate', planId, sessionId, action, message),
    approveSession: (planId: string, sessionId: string): Promise<void> =>
      t.invoke('revision:approveSession', planId, sessionId),
    rejectSession: (planId: string, sessionId: string): Promise<void> =>
      t.invoke('revision:rejectSession', planId, sessionId),
    skipSession: (planId: string, sessionId: string): Promise<void> =>
      t.invoke('revision:skipSession', planId, sessionId),
    pause: (planId: string): Promise<void> =>
      t.invoke('revision:pause', planId),
    setMode: (planId: string, mode: QueueMode): Promise<void> =>
      t.invoke('revision:setMode', planId, mode),
    getPlan: (planId: string): Promise<RevisionPlan | null> =>
      t.invoke('revision:getPlan', planId),
    getQueueStatus: (bookSlug: string): Promise<QueueStatus> =>
      t.invoke('revision:getQueueStatus', bookSlug),
    startVerification: (planId: string): Promise<string> =>
      t.invoke('revision:startVerification', planId),
    onEvent: (callback: (event: RevisionQueueEvent) => void) => {
      return t.on('revision:event', (event: RevisionQueueEvent) => callback(event));
    },
  },

  // Motif Ledger
  motifLedger: {
    load: (bookSlug: string): Promise<MotifLedger> =>
      t.invoke('motifLedger:load', bookSlug),
    save: (bookSlug: string, ledger: MotifLedger): Promise<void> =>
      t.invoke('motifLedger:save', bookSlug, ledger),
    getUnauditedChapters: (bookSlug: string): Promise<string[]> =>
      t.invoke('motifLedger:getUnauditedChapters', bookSlug),
    onNormalizing: (callback: (status: 'started' | 'done' | 'error', error?: string) => void) => {
      return t.on('motifLedger:normalizing', (status: 'started' | 'done' | 'error', error?: string) =>
        callback(status, error));
    },
  },

  // Context Diagnostics
  context: {
    getLastDiagnostics: (conversationId?: string): Promise<ContextDiagnostics | null> =>
      t.invoke('context:getLastDiagnostics', conversationId),
  },

  // Shell (external links, file opening)
  shell: {
    openPath: (absolutePath: string): Promise<string> =>
      t.invoke('shell:openPath', absolutePath),
    openExternal: (url: string): Promise<void> =>
      t.invoke('shell:openExternal', url),
  },

  // Window controls (custom title bar on Windows/Linux)
  window: {
    minimize: (): void => t.send('window:minimize'),
    maximize: (): void => t.send('window:maximize'),
    close: (): void => t.send('window:close'),
    isMaximized: (): Promise<boolean> => t.invoke('window:isMaximized'),
    onMaximizeChange: (callback: (isMaximized: boolean) => void) => {
      const offMax = t.on('window:maximized', () => callback(true));
      const offUnmax = t.on('window:unmaximized', () => callback(false));
      return () => {
        offMax();
        offUnmax();
      };
    },
  },

  // Models (from all enabled providers via registry)
  models: {
    getAvailable: (): Promise<ModelInfo[]> =>
      t.invoke('settings:getAvailableModels'),
  },

  // Providers
  providers: {
    list: (): Promise<ProviderConfig[]> => t.invoke('providers:list'),
    getConfig: (providerId: ProviderId): Promise<ProviderConfig | null> =>
      t.invoke('providers:getConfig', providerId),
    add: (config: ProviderConfig): Promise<void> => t.invoke('providers:add', config),
    update: (providerId: ProviderId, partial: Partial<ProviderConfig>): Promise<void> =>
      t.invoke('providers:update', providerId, partial),
    remove: (providerId: ProviderId): Promise<void> => t.invoke('providers:remove', providerId),
    checkStatus: (providerId: ProviderId): Promise<ProviderStatus> =>
      t.invoke('providers:checkStatus', providerId),
    setDefault: (providerId: ProviderId): Promise<void> =>
      t.invoke('providers:setDefault', providerId),
  },

  // Series
  series: {
    list: (): Promise<SeriesSummary[]> => t.invoke('series:list'),
    get: (slug: string): Promise<SeriesMeta | null> => t.invoke('series:get', slug),
    create: (name: string, description?: string): Promise<SeriesMeta> =>
      t.invoke('series:create', name, description),
    update: (slug: string, partial: Partial<Pick<SeriesMeta, 'name' | 'description'>>): Promise<SeriesMeta> =>
      t.invoke('series:update', slug, partial),
    delete: (slug: string): Promise<void> => t.invoke('series:delete', slug),
    addVolume: (seriesSlug: string, bookSlug: string, volumeNumber?: number): Promise<SeriesMeta> =>
      t.invoke('series:addVolume', seriesSlug, bookSlug, volumeNumber),
    removeVolume: (seriesSlug: string, bookSlug: string): Promise<SeriesMeta> =>
      t.invoke('series:removeVolume', seriesSlug, bookSlug),
    reorderVolumes: (seriesSlug: string, orderedSlugs: string[]): Promise<SeriesMeta> =>
      t.invoke('series:reorderVolumes', seriesSlug, orderedSlugs),
    getForBook: (bookSlug: string): Promise<SeriesMeta | null> =>
      t.invoke('series:getForBook', bookSlug),
    readBible: (seriesSlug: string): Promise<string> =>
      t.invoke('series:readBible', seriesSlug),
    writeBible: (seriesSlug: string, content: string): Promise<void> =>
      t.invoke('series:writeBible', seriesSlug, content),
  },

  // Find & Replace
  findReplace: {
    preview: (
      bookSlug: string,
      searchTerm: string,
      options: FindReplaceOptions,
    ): Promise<FindReplacePreviewResult> =>
      t.invoke('findReplace:preview', bookSlug, searchTerm, options),

    apply: (params: {
      bookSlug: string;
      searchTerm: string;
      replacement: string;
      filePaths: string[];
      options: FindReplaceOptions;
    }): Promise<FindReplaceApplyResult> =>
      t.invoke('findReplace:apply', params),
  },

  // Dashboard
  dashboard: {
    getData: (bookSlug: string): Promise<BookDashboardData> =>
      t.invoke('dashboard:getData', bookSlug),
  },

  // Statistics
  statistics: {
    get: (bookSlug?: string): Promise<BookStatistics> =>
      t.invoke('statistics:get', bookSlug),
    recordSnapshot: (bookSlug: string): Promise<void> =>
      t.invoke('statistics:recordSnapshot', bookSlug),
  },

  // Helper Agent
  helper: {
    getOrCreateConversation: (): Promise<Conversation> =>
      t.invoke('helper:getOrCreateConversation'),
    getMessages: (conversationId: string): Promise<Message[]> =>
      t.invoke('helper:getMessages', conversationId),
    send: (params: { message: string; conversationId: string; callId?: string }): Promise<void> =>
      t.invoke('helper:send', params),
    abort: (conversationId: string): Promise<void> =>
      t.invoke('helper:abort', conversationId),
    reset: (): Promise<void> =>
      t.invoke('helper:reset'),
  },

  // Query Manager
  query: {
    loadTracker: (bookSlug: string): Promise<QueryTracker> =>
      t.invoke('query:loadTracker', bookSlug),
    saveTracker: (bookSlug: string, tracker: QueryTracker): Promise<void> =>
      t.invoke('query:saveTracker', bookSlug, tracker),
    addTarget: (bookSlug: string, target: Omit<QueryTarget, 'id' | 'queryLetterPath' | 'submittedDate' | 'responseDate'>): Promise<QueryTarget> =>
      t.invoke('query:addTarget', bookSlug, target),
    updateTargetStatus: (bookSlug: string, targetId: string, status: QueryStatus, responseDate?: string): Promise<void> =>
      t.invoke('query:updateTargetStatus', bookSlug, targetId, status, responseDate),
    removeTarget: (bookSlug: string, targetId: string): Promise<void> =>
      t.invoke('query:removeTarget', bookSlug, targetId),
    generateLetter: (bookSlug: string, targetId: string): Promise<QueryLetter> =>
      t.invoke('query:generateLetter', bookSlug, targetId),
    listLetters: (bookSlug: string): Promise<QueryLetter[]> =>
      t.invoke('query:listLetters', bookSlug),
    readLetter: (bookSlug: string, targetSlug: string): Promise<string> =>
      t.invoke('query:readLetter', bookSlug, targetSlug),
    saveLetter: (bookSlug: string, targetSlug: string, content: string): Promise<void> =>
      t.invoke('query:saveLetter', bookSlug, targetSlug, content),
    researchTargets: (bookSlug: string): Promise<QueryResearchResult> =>
      t.invoke('query:researchTargets', bookSlug),
    fillTargetField: (bookSlug: string, targetId: string, field: QueryFillableField): Promise<QueryFieldFillResult> =>
      t.invoke('query:fillTargetField', bookSlug, targetId, field),
    onStream: (callback: (event: StreamEvent) => void) => {
      return t.on('query:onStream', (event: StreamEvent) => callback(event));
    },
  },

  };
}

export type NovelEngineAPI = ReturnType<typeof createNovelEngineApi>;

declare global {
  interface Window {
    novelEngine: NovelEngineAPI;
  }
}
