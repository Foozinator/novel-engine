# Architecture — Novel Engine Spur

> Last updated: 2026-12-19 (#74, #162, #244)

Electron + React 18 + TypeScript 5 + Tailwind v4 + Zustand + better-sqlite3 + Claude Code CLI + Codex CLI + Ollama CLI + Pandoc

See domain-specific docs:
- [Domain](./DOMAIN.md) — Types, interfaces, constants
- [Infrastructure](./INFRASTRUCTURE.md) — Database, filesystem, CLI, settings, agents, Pandoc
- [Application](./APPLICATION.md) — Services and orchestration
- [IPC](./IPC.md) — Channels, preload bridge, handler registry
- [Renderer](./RENDERER.md) — Stores, components, views

---

## Layers

```
DOMAIN ← INFRASTRUCTURE ← APPLICATION ← IPC/MAIN ← RENDERER
```

- **Domain** (`src/domain/`) — Pure types. Zero imports. Everything depends on this.
- **Infrastructure** (`src/infrastructure/`) — Implements domain interfaces. Isolated modules.
- **Application** (`src/application/`) — Orchestrates infrastructure through injected interfaces.
- **Main/IPC** (`src/main/`, `src/preload/`) — Composition root + thin IPC adapters.
- **Server** (`src/server/`) — Headless entry point (#73). Calls the same composition root and handlers, serves the renderer over HTTP and carries IPC over a WebSocket.
- **Bridge** (`src/bridge/`) — `window.novelEngine` built once over a transport. Shared by the preload, the browser and the server's frame types.
- **Renderer** (`src/renderer/`) — React + Zustand. Talks to backend only through preload bridge.

---

## Source Tree

```
src/
├── domain/                                  # LAYER 1: Pure types, zero imports
│   ├── types.ts                             # All shared type definitions
│   ├── interfaces.ts                        # Service contracts (ports)
│   ├── constants.ts                         # Agent registry, pipeline phases, defaults, quick actions, status messages
│   ├── toolReport.ts                        # Failed/refused tool calls and subagents of a run
│   └── index.ts                             # Barrel export
│
├── infrastructure/                          # LAYER 2: Implements domain interfaces
│   ├── settings/
│   │   ├── SettingsService.ts               # CLI detection, preferences, JSON persistence
│   │   ├── claudeModelMigration.ts          # One-time dated-ID → CLI alias settings migration
│   │   └── index.ts
│   ├── lock/
│   │   ├── DataFolderLock.ts                # acquireDataFolderLock(): exclusive SQLite transaction on {dataDir}/instance.lock
│   │   └── index.ts
│   ├── database/
│   │   ├── schema.ts                        # SQLite CREATE TABLE statements, WAL mode, foreign keys
│   │   ├── DatabaseService.ts               # Conversations, messages, usage, stream events repos
│   │   ├── migrations.ts                    # Forward-only schema migrations, APP_SCHEMA_VERSION
│   │   ├── backup.ts                        # Pre-migration DB snapshot + pruning (#58)
│   │   ├── bookHistory.ts                   # Per-book history snapshot export/merge (#37, #36 seam)
│   │   ├── SourceDataFolder.ts              # Opens another data folder via a migrated temp DB copy
│   │   └── index.ts
│   ├── agents/
│   │   ├── AgentService.ts                  # Reads agent .md files from disk, composite loading
│   │   └── index.ts
│   ├── filesystem/
│   │   ├── FileSystemService.ts             # Book CRUD, file I/O, shelved pitches, pitch room
│   │   ├── bookPaths.ts                     # resolveBookPath(): book-relative paths that stay in the book
│   │   ├── BookWatcher.ts                   # Watches active book dir for file changes
│   │   ├── BooksDirWatcher.ts               # Watches books/ root for new/deleted books
│   │   └── index.ts
│   ├── claude-cli/
│   │   ├── ClaudeCodeClient.ts              # Spawns `claude` process, streams NDJSON, lifecycle
│   │   ├── agentRun.ts                      # Settings, environment and executable for an agent run
│   │   ├── toolResults.ts                   # Reads targets, errors and subagent outcomes from CLI events
│   │   ├── bookFileTools.ts                 # move / trash / word count, bound to one book
│   │   ├── bookToolsServer.ts               # Per-run loopback MCP server for the book tools
│   │   ├── StreamSessionTracker.ts          # Tracks active stream sessions for orphan recovery
│   │   ├── ClaudeCliUpdater.ts              # `claude --version` / `claude update` (refused while busy)
│   │   ├── FableProbe.ts                    # On-demand minimal request to the `fable` alias
│   │   ├── quota.ts                         # `rate_limit_event` + `/usage` parsers; ClaudeQuotaProbe (idle, no tokens)
│   │   └── index.ts
│   ├── codex-cli/
│   │   ├── CodexCliClient.ts                # Spawns `codex exec --json`, streams events, lifecycle
│   │   ├── codexRun.ts                      # Permissions profile, args, environment allow-list, executable lookup for agent runs
│   │   └── index.ts
│   ├── ollama-cli/
│   │   ├── OllamaCodeClient.ts              # Uses Ollama `/api/chat` for streaming and tool-use loops
│   │   ├── OllamaCliRunner.ts               # Wraps `ollama` detection, list/show, serve, and smoke tests
│   │   ├── ToolExecutor.ts                  # Executes Ollama tool calls (Read/Write/Edit/LS/Bash/WebSearch)
│   │   ├── WebSearcher.ts                  # DuckDuckGo HTML web search for Ollama/llama-server agents
│   │   ├── contextCompactor.ts              # Compacts long Ollama tool context
│   │   ├── tools.ts                         # Ollama tool schemas and types (includes WebSearch)
│   │   └── index.ts
│   ├── llama-server/
│   │   ├── LlamaServerClient.ts             # OpenAI-compatible llama-server provider
│   │   └── index.ts
│   ├── providers/
│   │   ├── ProviderRegistry.ts              # Provider registration, routing, and persistence
│   │   ├── OpenAiCompatibleProvider.ts      # Generic OpenAI-compatible streaming provider
│   │   └── index.ts
│   ├── pandoc/
│   │   └── index.ts                         # Pandoc binary path resolution (dev vs packaged)
│   └── series/
│       ├── SeriesService.ts                 # File-based series CRUD, reverse-lookup cache
│       └── index.ts
│
├── application/                             # LAYER 3: Business logic, depends on interfaces
│   ├── ContextBuilder.ts                    # Assembles context per agent read guidance + conversation compaction
│   ├── ChatService.ts                       # Full send→stream→save orchestration (via CLI)
│   ├── ChapterValidator.ts                  # Validates/corrects chapter file placement
│   ├── PipelineService.ts                   # Phase detection from file existence + book status
│   ├── runPlan.ts                           # Plan view, add-a-pass events, run-context block (#87, PR 4)
│   ├── LogPipelineService.ts                # The pipeline on the run log: projects the 15 rows, records actions; wraps PipelineService (#87)
│   ├── RunLogService.ts                     # Run log I/O: per-book appends, migration, readiness, legacy projection (#87)
│   ├── runArchive.ts                        # Keep earlier outputs before a run overwrites them; note archives in the run log (#87)
│   ├── runLog.ts                            # Run log format: validate and fold pipeline-log.jsonl (#87)
│   ├── DraftService.ts                      # Draft snapshots of the manuscript in drafts/draft-NN/: take, list, compare, restore (#87)
│   ├── diffHunks.ts                         # Text diff into DiffHunk rows (version history and drafts)
│   ├── archives.ts                          # Versioned -vN archives of reports and plans (#81)
│   ├── BuildService.ts                      # Pandoc execution for DOCX/EPUB
│   ├── build/
│   │   ├── pandocRun.ts                     # Pandoc sandbox flag, environment, export identifier and date
│   │   └── zipEntries.ts                    # Edit one text entry in a DOCX/EPUB
│   ├── UsageService.ts                      # Token tracking, cost estimation
│   ├── RevisionQueueService.ts              # Parses Forge output, executes revision sessions
│   ├── revisionGate.ts                      # Revision-queue completion marker check + gate classification
│   ├── MotifLedgerService.ts                # Motif ledger CRUD from JSON on disk
│   ├── VersionService.ts                   # File versioning: snapshot, diff, revert, prune
│   ├── ManuscriptImportService.ts           # DOCX/MD import, chapter detection, book creation
│   ├── SeriesImportService.ts              # Batch import + series creation orchestration
│   ├── DataFolderImportService.ts           # Import books + history from another data folder
│   ├── SourceGenerationService.ts           # Multi-agent source document generation
│   ├── HelperService.ts                     # In-app help assistant (user guide as context)
│   ├── FindReplaceService.ts               # Bulk find & replace across chapter drafts; safe revert via snapshots
│   ├── AutoTurnResumer.ts                  # Decorator: auto-resumes provider calls on max-turns exhaustion
│   ├── streamUsage.ts                      # StreamUsage helpers: add across attempts, pick fields for recording
│   ├── ClaudeCliUpdateService.ts           # Weekly Claude CLI update reminder + runs the update
│   ├── FableAccessService.ts               # On-demand Fable access check; adds Fable to Claude models
│   ├── QuotaService.ts                    # Latest quota snapshot per provider; idle refresh via probe
│   ├── QueryService.ts                    # Query tracker I/O, target CRUD, AI query letter generation via Quill
│   ├── ChapterDraftJobService.ts          # "Draft next chapter": draft, audit, fix, motif audit as one server-side job (#73)
│   ├── import/
│   │   └── ChapterDetector.ts               # Pure chapter break detection utility
│   ├── context/
│   │   ├── readAuthorProfile.ts             # Reads the author profile for inlining ('' if missing)
│   │   ├── readRules.ts                     # AGENT_READ_GUIDANCE path matching (never-read and read-step filters, chapter-notes rule)
│   │   └── TokenEstimator.ts                # Pure token counting utility
│   └── index.ts                             # Barrel export
│
├── main/                                    # LAYER 4: Electron main process
│   ├── index.ts                             # Electron entry point: imports electron/main
│   ├── composition.ts                       # COMPOSITION ROOT (Electron-free) — composeApp() builds every service
│   ├── chapterSteps.ts                      # createChapterSteps(): chat/audit/fix/motif-audit calls with events, notifications, snapshots; shared by handlers and the chapter job (#73)
│   ├── coverAsset.ts                        # resolveCoverPath(): cover containment check, shared by the desktop protocol and the server (#73)
│   ├── host.ts                              # HostAdapter, EventSink, CallContext: what the platform must provide
│   ├── modelDiscovery.ts                    # Startup model discovery for Codex, Ollama and llama-server
│   ├── electron/                            # The only place in src/main that imports `electron`
│   │   ├── main.ts                          # App lifecycle, window, novel-asset protocol, startup wiring
│   │   ├── ElectronHost.ts                  # HostAdapter: dialogs, shell, theme, notifications, relaunch, window controls
│   │   ├── dialogFolders.ts                 # Last folder per kind of file dialog ({userData}/dialog-folders.json)
│   │   ├── ElectronEventSink.ts             # EventSink: webContents.send to every live window
│   │   └── ipcBinding.ts                    # Binds the ChannelRouter to ipcMain; the sender check lives here
│   ├── bootstrap.ts                         # First-run directory/file creation; ensureAgents() bundled-prompt sync
│   ├── dataLocation.ts                      # Resolves the data folder (flag › env › pointer › default); pointer I/O
│   ├── dataFolderDialogs.ts                 # Data-folder dialogs through HostAdapter: startup checks, change/reset from Settings
│   ├── dataFolderLock.ts                    # acquireFolderLockOrAsk(): takes the folder lock; Quit / Use another folder dialog
│   ├── notifications.ts                     # Notification manager (HostAdapter.notify)
│   ├── runLogReport.ts                      # Run log reports → console + {userData}/logs/run-log.jsonl (#87)
│   ├── appUrl.ts                            # createAppUrlMatcher(): the app's own page, for the window lock and IPC sender check
│   └── ipc/
│       ├── router.ts                        # ChannelRouter: transport-neutral channel → handler table (table, has, kind, dispatch)
│       └── handlers.ts                      # Thin adapter: channel → service call, registered into a router
│
├── bridge/                                  # window.novelEngine, built once (#73)
│   ├── api.ts                               # createNovelEngineApi(transport), BridgeTransport, NovelEngineAPI type
│   └── protocol.ts                          # WebSocket frame types (ClientFrame, ServerFrame), CHANNEL_PATTERN
│
├── preload/
│   └── index.ts                             # contextBridge: ipcRenderer transport over createNovelEngineApi()
│
├── server/                                  # Headless server (#73): `npm run serve`
│   ├── main.ts                              # Entry: config, folder lock, composeApp, handlers, listen, shutdown
│   ├── app.ts                               # createServerApp(): auth + guard + RPC + HTTP around a router
│   ├── config.ts                            # Environment → ServerConfig; refuses unsafe combinations
│   ├── auth.ts                              # AuthStore (token hash, persisted sessions), LoginThrottle, cookies
│   ├── origin.ts                            # checkOrigin(): Host and Origin against the allowed list
│   ├── http.ts                              # Login, session gate, static files, cover, upload, download, /rpc upgrade
│   ├── rpc.ts                               # RpcServer: socket frames → router, result cache for resume
│   ├── channelGuard.ts                      # Per-channel rules before the router sees a call
│   ├── WebHost.ts                           # HostAdapter for a browser: uploads for pickers, downloads for save dialogs
│   ├── ClientRegistry.ts                    # Open sockets; the EventSink for composeApp
│   ├── FileStore.ts                         # Uploads and downloads in the state folder, by ID
│   └── egress/                              # The container's outbound proxy (#74), built alone to .vite/egress/
│       ├── main.ts                          # Entry: reads SPUR_ALLOW_WEB_FETCH and SPUR_EGRESS_BLOCK, listens
│       ├── policy.ts                        # Allow list, port 443, resolved-address check (IPv4 only)
│       └── proxy.ts                         # CONNECT-only proxy that dials the checked address
│
│
└── renderer/                                # LAYER 5: React UI
    ├── App.tsx                              # Root component, onboarding gate
    ├── main.tsx                             # Entry: installs the web bridge when there is no preload, then renders App
    ├── runtime.ts                           # getRuntime(): desktop or browser, and what each may show (#73)
    ├── bridge/
    │   └── web.ts                           # Browser transport (WebSocket, reconnect, resume) and dialog replacements
    ├── utils/
    │   ├── assetUrl.ts                      # coverUrl(): novel-asset:// or /asset/cover/
    │   ├── uuid.ts                          # newId(): randomUUID without needing a secure context
    │   ├── bookTitle.ts                     # findTitleConflictMessage(), ipcErrorMessage(), PitchToBookResult (#79)
    │   ├── handleReplyLinkClick.ts          # onClick for rendered replies (#117)
    │   ├── markdown.ts                      # renderMarkdown()/sanitizeHtml(): marked + DOMPurify for every HTML sink
    │   ├── openReference.ts                 # Opens the companion pane at a reply link's target (#117)
    │   └── replyLinks.ts                    # Parses file / chapter+line / Task N references in replies; linkifyReplyHtml() (#117)
    ├── stores/
    │   ├── settingsStore.ts
    │   ├── bookStore.ts
    │   ├── chatStore.ts
    │   ├── pipelineStore.ts
    │   ├── viewStore.ts
    │   ├── tourStore.ts                  # Tour lifecycle: start, complete, dismiss, replay
    │   ├── pitchRoomStore.ts
    │   ├── pitchShelfStore.ts
    │   ├── revisionQueueStore.ts
    │   ├── autoDraftStore.ts
    │   ├── cliActivityStore.ts
    │   ├── cliUpdateStore.ts              # Claude CLI update banner state
    │   ├── fileChangeStore.ts
    │   ├── modalChatStore.ts
    │   ├── motifLedgerStore.ts
    │   ├── queryStore.ts                   # Query tracker/submission state
    │   ├── importStore.ts
    │   ├── dataFolderImportStore.ts        # Import-from-another-data-folder wizard state
    │   ├── helperStore.ts                # In-app help assistant panel state
    │   └── streamHandler.ts              # Shared stream event handler factory
    ├── tours/
    │   └── tourDefinitions.ts            # Step arrays for welcome, first-book, pipeline-intro tours
    ├── components/
    │   ├── common/                          # Tooltip, GuidedTourOverlay, BookTitleModal
    │   ├── Layout/                          # AppLayout, Sidebar, TitleBar, ResizeHandle
    │   ├── Onboarding/                      # OnboardingWizard
    │   ├── Settings/                        # SettingsView
    │   ├── Sidebar/                         # BookPanel, PipelineTracker, ImportChoiceModal, action buttons
    │   ├── Chat/                            # ChatView, MessageBubble, ToolReport, FileActivity, ThinkingBlock, ChatInput, etc.
    │   ├── Files/                           # FilesView (5-tab), FileBrowser, FileEditor
    │   ├── Build/                           # BuildView
    │   ├── PitchRoom/                       # PitchRoomView
    │   ├── RevisionQueue/                   # RevisionQueueView, SessionCard, TaskProgress, etc.
    │   ├── MotifLedger/                     # MotifLedgerView + tabs (Entries, Systems, Foreshadow, etc.)
    │   ├── Import/                          # ImportWizard, ChapterPreviewList, ImportSeriesWizard, VolumePreviewList, DataFolderImportWizard
    │   ├── CliActivity/                     # CliActivityPanel
    │   ├── CliUpdate/                       # CliUpdateBanner
    │   ├── Helper/                          # HelperButton, HelperPanel, HelperMessageList
    │   ├── ErrorBoundary/                   # ErrorBoundary
    │   ├── PipelineSpine/                   # PipelineSpine, PhaseNode, stages
    │   └── QueryManager/                    # QueryManagerView, TargetCard, AddTargetForm, LetterPreview, FilterBar
    ├── hooks/
    │   ├── useProseZoom.ts             # Ctrl+wheel / Ctrl+=/-/0 prose font size
    │   ├── useResizeHandle.ts
    │   ├── useRevisionQueueEvents.ts
    │   ├── useRotatingStatus.ts
    │   ├── useTheme.ts
    │   ├── useTooltip.ts                 # Tooltip positioning, delays, viewport clamping
    │   └── useVerticalResize.ts
    └── styles/
        └── globals.css
```

---

## Service Dependencies

Composition root: `composeApp()` in `src/main/composition.ts` (Electron-free). `src/main/electron/main.ts` calls it with an `ElectronHost` and an `ElectronEventSink`. `src/server/main.ts` (#73) calls it with a `WebHost` and a `ClientRegistry`, then registers the same handlers into a `ChannelRouter`:

```
src/server/main.ts
├── acquireDataFolderLock(dataDir)          # one process per data folder (#75)
├── composeApp({ host: WebHost, events: ClientRegistry })
├── registerIpcHandlers(router, host, events, services, paths)
└── createServerApp(config, router, booksDir)
    ├── AuthStore(stateDir) + LoginThrottle
    ├── FileStore(stateDir)
    ├── createGuard({ uploadsDir, importDir, allowWebFetch, claudeOnly })
    ├── RpcServer(router, guard, files, clients)
    └── createHttpServer(config, auth, throttle, files, rpc, booksDir)
```

```
SettingsService(userDataPath)
DatabaseService(dbPath)
AgentService(agentsDir)
FileSystemService(booksDir, userDataPath)
ClaudeCodeClient(booksDir, db, { extraToolScopes, trashDir, loadSettings })
CodexCliClient(booksDir, db, { extraWriteRoots })   # when CODEX_CLI_ENABLED (on)
OllamaCliRunner()
OllamaCodeClient(booksDir, db, savedOllamaConfig?.baseUrl, ollamaCliRunner)
LlamaServerClient(booksDir, db, savedLlamaConfig?.baseUrl)
ProviderRegistry(settings, { booksDir, dataDir })
AutoTurnResumer(providerRegistry)  ← wraps ProviderRegistry; all services receive the wrapper

UsageService
└── IDatabaseService (DatabaseService)

ChapterValidator(booksDir)

ChatService
├── ISettingsService (SettingsService)
├── IAgentService (AgentService)
├── IDatabaseService (DatabaseService)
├── IProviderRegistry (AutoTurnResumer → ProviderRegistry)
├── IFileSystemService (FileSystemService)
├── UsageService
└── ChapterValidator

DraftService (#87)
├── IFileSystemService (FileSystemService)
├── IRunLogService (RunLogService)
├── IVersionService (VersionService)
└── guards: isBusy → ProviderRegistry, staysInBook → infrastructure/filesystem
Used by: LogPipelineService, ChatService, RevisionQueueService, ManuscriptImportService

IPipelineService (LogPipelineService, #87)
├── IPipelineService (PipelineService)
│   └── IFileSystemService (FileSystemService)
├── IRunLogService (RunLogService)
│   └── IFileSystemService (FileSystemService)
└── report: makeRunLogReporter(userDataPath).report   # src/main/runLogReport.ts

Active-book changes (startup and `onActiveBookChanged`) call `bookWatcher.watch(slug)` and `pipeline.openBook(slug)`.

BuildService
├── IFileSystemService (FileSystemService)
├── pandocPath: string
└── booksDir: string

RevisionQueueService
├── IFileSystemService (FileSystemService)
├── IProviderRegistry (AutoTurnResumer → ProviderRegistry)
├── IAgentService (AgentService)
├── IDatabaseService (DatabaseService)
├── ISettingsService (SettingsService)
├── IVersionService (VersionService)
└── IRunLogService (RunLogService)

MotifLedgerService
└── IFileSystemService (FileSystemService)

VersionService
├── IDatabaseService (DatabaseService)
└── IFileSystemService (FileSystemService)

ManuscriptImportService
├── IFileSystemService (FileSystemService)
└── pandocPath: string

SeriesImportService
├── IManuscriptImportService (ManuscriptImportService)
├── ISeriesService (SeriesService)
└── IFileSystemService (FileSystemService)

DataFolderImportService
├── IDatabaseService (DatabaseService)
├── ISeriesService (SeriesService)
├── OpenSourceDataFolder (makeSourceDataFolderOpener → DatabaseService on a temp copy)
├── paths: { userDataPath, booksDir, tmpRoot: os.tmpdir() }
└── defaultAuthorProfile: AUTHOR_PROFILE_TEMPLATE (bootstrap.ts)

ChapterDraftJobService
├── IChatService (ChatService)
├── IFileSystemService (FileSystemService)
└── IChapterJobSteps (createChapterSteps → ChatService, AuditService, FileSystemService, SettingsService, NotificationManager, StatisticsService, VersionService, EventSink)

SourceGenerationService
├── ISettingsService (SettingsService)
├── IAgentService (AgentService)
├── IDatabaseService (DatabaseService)
├── IFileSystemService (FileSystemService)
└── IProviderRegistry (ProviderRegistry)

HelperService
├── ISettingsService (SettingsService)
├── IAgentService (AgentService)
├── IDatabaseService (DatabaseService)
├── IFileSystemService (FileSystemService)
├── IProviderRegistry (AutoTurnResumer → ProviderRegistry)
├── StreamManager
└── userDataPath: string

FindReplaceService
├── IFileSystemService (FileSystemService)
└── IVersionService (VersionService)

QueryService
├── IFileSystemService (FileSystemService)
└── IChatService (ChatService)

NotificationManager
├── ISettingsService (SettingsService)
└── HostAdapter (ElectronHost)

FableAccessService
├── ISettingsService (SettingsService)
├── IFableProbe (FableProbe)
└── IProviderRegistry (ProviderRegistry)

QuotaService
└── IQuotaProbe (ClaudeQuotaProbe)
    (ClaudeCodeClient.setQuotaListener → QuotaService.record; onChange → `quota:changed`)

BookWatcher(booksDir, callback)
BooksDirWatcher(booksDir, callback)
```

---

## Conventions

### Path Aliases

| Alias | Maps To |
|-------|---------|
| `@domain/*` | `src/domain/*` |
| `@infra/*` | `src/infrastructure/*` |
| `@app/*` | `src/application/*` |

### File Naming

- Domain types: `PascalCase` type names in `camelCase.ts` files
- Infrastructure: `PascalCaseService.ts` implementing `IPascalCaseService`
- Application: `PascalCaseService.ts`
- Components: `PascalCase.tsx` in `PascalCase/` directories
- Stores: `camelCaseStore.ts`
- Barrel exports: `index.ts` in every infrastructure subdirectory

### Renderer Value Import Exception

The renderer layer normally uses `import type` only from domain. However, **pure data constants and pure functions with zero Node.js dependencies** may be imported as values. This avoids routing static configuration through the IPC bridge unnecessarily.

**Criteria for allowed value imports:**
- Zero Node.js imports (no `fs`, `path`, `child_process`, etc.)
- No side effects (no I/O, no global state mutation)
- Statically defined data or pure functions

**Allowed imports from `@domain/constants`:**
- `AGENT_REGISTRY`, `PIPELINE_PHASES`, `CREATIVE_AGENT_NAMES`
- `AGENT_QUICK_ACTIONS`, `AVAILABLE_MODELS`
- `CHARS_PER_TOKEN`, `PITCH_ROOM_SLUG`

**Allowed imports from `@domain/statusMessages`:**
- `randomRespondingStatus()`, `randomPitchRoomFlavor()`

**NOT allowed from renderer:**
- Infrastructure classes, application services, or any module with I/O

### Security

- `contextIsolation: true` — always
- `nodeIntegration: false` — always
- `sandbox: true` — set explicitly on the main window
- Window lock: `will-navigate`/`will-redirect` keep the main window on the app's entry page (`createAppUrlMatcher`, `src/main/appUrl.ts`; file URLs are compared as decoded paths); `https:` links open in the system browser, other targets are dropped, and `setWindowOpenHandler` denies new windows
- IPC sender check: `bindRouterToIpcMain()` (`src/main/electron/ipcBinding.ts`) serves only calls whose `senderFrame.url` is the app's entry page, for invoke and send channels
- Electron isolation (#72): only `src/main/electron/` and `src/preload/` import `electron`. A test (`electronIsolation.test.ts`) fails otherwise. Everything else takes a `HostAdapter` and an `EventSink`, so a headless server can reuse the composition root and the handlers
- Rendered markdown: every `dangerouslySetInnerHTML` sink goes through `renderMarkdown()`/`sanitizeHtml()` (`src/renderer/utils/markdown.ts`, DOMPurify)
- CSP (`index.html`): `script-src 'self'`, plus `form-action 'none'`, `base-uri 'none'`, `object-src 'none'`
- Book paths: `resolveBookPath()` checks the slug is one folder name, the path stays in the book and no part below the book folder is a symbolic link (agents' book tools already refused links); pitch slugs and draft IDs are checked the same way
- `shell:openExternal` opens `https:`/`mailto:` only; `shell:openPath` opens the books folder and exports saved this session only
- Claude CLI: file tools limited to `books/`, `series/` and `author-profile.md`; no shell, skills or slash commands; no user, project or local settings and only the app's own MCP server; rename and delete go through book tools (delete = move to `{userData}/trash`); WebFetch is a setting (`allowWebFetch`, on by default)
- No API keys stored — Claude Code CLI handles its own authentication
- All renderer↔main communication through the preload bridge
- Custom `novel-asset://` protocol for serving local files (cover images) to renderer

**Headless server (#73):**
- No session, no access: an anonymous visitor gets the login page only. Login trades the access token for a random session ID in an `HttpOnly`, `SameSite=Strict` cookie, `__Host-` prefixed and `Secure` unless the server is bound to loopback with loopback origins only (browsers refuse `__Host-` over `http:`, even on localhost). Only a scrypt hash of the token and SHA-256 hashes of session IDs are stored, in `SPUR_STATE_DIR`, which must not contain or be inside the data folder
- Host and Origin are checked on every request and on the socket upgrade, against exact origins (scheme, host, port). A POST or upgrade without an `Origin` is refused. Plain-HTTP origins that are not loopback are a startup error
- `channelGuard.ts` refuses `claudeCli:runUpdate`, `dataFolder:change|reset` and `shell:openPath`; drops `window:*` sends; limits `import:preview`/`seriesPreview` to files the server received as uploads and `import:dataFolderPreview|Commit` to the import folder; pins `allowWebFetch` to `SPUR_ALLOW_WEB_FETCH`
- Sign-in throttle key: `clientAddress(req, config.trustProxy)` (`src/server/clientAddress.ts`) is the socket address, or with `SPUR_TRUST_PROXY` the last `X-Forwarded-For` entry when it is a valid IP (the entry the proxy added). `compose.yaml` sets it for the spur service, which only Caddy can reach
- Sign-out closes the session's open sockets, and each frame and heartbeat re-checks the session, so a revoked or expired login cannot keep a live socket
- Uploads and downloads are named by random ID, sanitised, size-capped and swept after 24 hours; an upload cut off mid-body is deleted
- An uncaught exception shuts the server down cleanly (lock and services released) and exits non-zero, for a supervisor to restart
- One author: the active book is per data folder, so browser tabs share it. A book runs one chapter job at a time, and a job will not start while an agent is working on the book

**Container (#74, `Dockerfile`, `compose.yaml`, `docker/`; operator guide `docs/CONTAINER.md`):**

```
browser → caddy (HTTPS, one IPv4 address) → spur → egress → api.anthropic.com
```

- `spur` is only on an internal network with `gateway_mode_ipv4=isolated`: no route to the host, the LAN or the internet. `egress` is its one way out: CONNECT to port 443, allow-listed to `api.anthropic.com`, or any public host with `SPUR_ALLOW_WEB_FETCH`. Names are resolved by the proxy, every address must be public, and it dials a checked address. IPv4 only
- Non-root, read-only root filesystem, all capabilities dropped (Caddy keeps `NET_BIND_SERVICE`), `no-new-privileges`, memory and process limits
- The Claude token is a mounted secret file. `docker/claude` (the `claude` on PATH) reads it, and starts the CLI with an allow-listed environment. The server's own environment holds no credential
- `docker/managed-settings.json` → `/etc/claude-code/`: no shell or skills, no bypass mode, no hooks, only the app's `book` MCP server, no plugin marketplaces; updates and telemetry off
- `SPUR_CLAUDE_ONLY`: `composeApp` registers no other provider, and `channelGuard.ts` refuses `providers:add|update|remove`
- Caddy (#94) is built from the pinned Caddy image plus `caddy-dns/duckdns` (`Dockerfile`, target `caddy`). `SPUR_TLS` picks `docker/caddy/<mode>.Caddyfile`: `internal` (local authority, default), `duckdns` (Let's Encrypt, DNS challenge, token in the `duckdns_token` secret that only Caddy gets) or `files` (`SPUR_CERT_DIR`). `SPUR_HOSTNAME` is the site address and, with `SPUR_HTTPS_PORT` and `SPUR_EXTRA_ORIGINS`, builds the app's `SPUR_ALLOWED_ORIGINS`. All three files turn HTTP/3 off (`servers { protocols h1 h2 }`; only TCP is published), and `duckdns` and `files` send HSTS for six months (`internal` doesn't: a local authority can change). The one published port is `${SPUR_LAN_ADDRESS}:${SPUR_HTTPS_PORT}:443`: one IPv4 address, default `127.0.0.1`
- Source link (AGPL section 13, #94): the `revision` stage in `Dockerfile` runs `scripts/source-revision.js` on the few `.git` files `.dockerignore` lets through (HEAD, packed-refs, refs), or on `--build-arg SPUR_REVISION`, and writes `/app/REVISION`. `loadConfig` turns that, or `SPUR_SOURCE_URL`, into `config.sourceUrl`. The login page, `GET /api/runtime` (`sourceUrl`) and so the title bar and Settings → About show it. Without `.git` (an archive, a worktree) the link goes to the project page
- Version (#106): `package.json` says 0.2.0 on every tag (only `scripts/ci-build.js` rewrites it, in the installer runners), so the `build` stage in `Dockerfile` runs `node scripts/source-revision.js --version` and passes the result to `npm run build:server` as `SPUR_VERSION`. `vite.web.config.ts` uses it for `__APP_VERSION__`, which Settings → About shows. Order: `--build-arg SPUR_VERSION` (`1.2.3` or `1.2.3-rc1`; anything else fails the build), else the highest release tag on the built commit (loose tags and `packed-refs`, including peeled annotated ones), else `<package version>+<7-character commit>`, else the package version. A plain `npm run build:web` still uses `package.json`
- Volumes: `/data` (data folder), `/claude-state` (`CLAUDE_CONFIG_DIR`), `/state` (login hash, uploads), `/import` (read-only)

### Data Folder

`{userData}` below is the **data folder**. All app data derives from it. `src/main/electron/main.ts` resolves it before `app.whenReady()` with `resolveDataDir()` (`src/main/dataLocation.ts`) and calls `app.setPath('userData', …)` when it differs from Electron's default. Priority:

1. `--data-dir=<absolute path>` command-line flag
2. `NOVEL_ENGINE_DATA_DIR` environment variable
3. Pointer file `data-location.json` in Electron's **default** userData folder (`{ "dataDir": string | null, "confirmed": true }`), written by Settings → Data Folder or the startup dialogs
4. Electron's default userData folder, named after `productName` (`%APPDATA%\Novel Engine Spur`, `~/.config/Novel Engine Spur`, `~/Library/Application Support/Novel Engine Spur`)

Chromium `sessionData` follows `userData`, so renderer localStorage is per data folder. An unusable folder (relative, not a folder, not writable, malformed pointer) triggers a startup dialog before bootstrap. On first launch with no pointer, no app data in Spur's default folder, and app data in the pre-rename `{appData}/Novel Engine` folder (`LEGACY_DATA_FOLDER_NAME`, which upstream installs still use), the app asks once: copy it into the default folder (`copyAppData()`, which skips Chromium profile files and the pointer and never overwrites), use it in place (pointer → legacy folder, relaunch), or start fresh. Upstream ignores `data-location.json`.

### Product Identity

The fork ships as **Novel Engine Spur** (`APP_NAME` in `src/domain/constants.ts`, `productName` in `package.json`). Packaging IDs all differ from upstream so both install side by side: executable `novel-engine-spur`, bundle ID `io.github.foozinator.novel-engine-spur`, Squirrel `NovelEngineSpur`, deb/rpm `novel-engine-spur`, artifacts `Novel-Engine-Spur-{version}-{platform}-{arch}.{ext}`. Code identifiers and on-disk names keep the original name so data folders stay compatible with upstream: `window.novelEngine`, `novel-engine.db`, `novel-asset://`, `novel-engine:*` localStorage keys, `NOVEL_ENGINE_DATA_DIR`.

### Book Directory Structure

`{slug}` is `slugifyBookTitle(title)`. One slug is one book: creating, importing or promoting a book whose title matches a live or archived book (same folder in any case, or a title differing only in case or punctuation) is refused, never merged (#79).

```
{userData}/
├── books/
│   └── {slug}/
│       ├── about.json              # BookMeta
│       ├── pipeline-state.json     # Confirmed phases (PipelineService); kept current for older builds
│       ├── pipeline-log.jsonl      # Run log, append-only: decides the pipeline (#87; older builds ignore it)
│       ├── source/                 # Agent output files
│       │   ├── pitch.md
│       │   ├── voice-profile.md
│       │   ├── scene-outline.md
│       │   ├── story-bible.md
│       │   ├── reader-report.md
│       │   ├── dev-report.md
│       │   ├── audit-report.md
│       │   ├── project-tasks.md
│       │   ├── revision-prompts.md
│       │   ├── style-sheet.md
│       │   ├── motif-ledger.json
│       │   ├── metadata.md
│       │   ├── query-tracker.md           # Query submission tracker
│       │   └── query-letters/              # Per-target query letter files
│       ├── chapters/
│       │   └── NN-slug/
│       │       ├── draft.md
│       │       └── notes.md
│       └── dist/                   # Build outputs
├── custom-agents/                  # Agent .md prompt files
│   └── .bundled-manifest.json      # Bundled hash each prompt was installed from (prompt sync)
├── data-location.json             # Pointer to the data folder (default folder only)
├── author-profile.md              # Global author profile
├── active-book.json               # { "book": "slug-name" }
├── logs/run-log.jsonl             # Run log reports (#87)
├── settings.json                  # AppSettings
└── novel-engine.db                # SQLite database
```

---

## Technology Stack

| Layer | Technology | Version |
|-------|-----------|---------|
| Shell | Electron | 45.5.0 |
| Bundler | Vite (via Electron Forge) | ^8.4.2 |
| Framework | React | ^18.3.0 |
| Language | TypeScript | ~5.5.0 |
| Styling | Tailwind CSS | ^4.0.0 |
| State | Zustand | ^5.0.0 |
| Database | better-sqlite3 | ^13.2.0 (N-API; one prebuilt binary loads in both Node and Electron; needs Node 22+) |
| AI Backend | Claude Code CLI, Codex CLI | (system-installed) |
| Build | Pandoc | (bundled binary) |
| IDs | nanoid | 3 |
| Markdown | marked | ^15.0.0 |
| HTML sanitizer | dompurify | 3.4.18 |
| Archive | archiver | ^7.0.1 |
| WebSocket server | ws | ^8 |
| Build Tool | Electron Forge | ^8.0.1 |
| Unit tests | Vitest | ^4.1.10 |
| E2E tests | Playwright (`@playwright/test`, `_electron`) | ~1.64.0 |

---

## Testing

| Command | What runs | Where |
|---------|-----------|-------|
| `npm test` | Vitest unit tests: `node` project for `src/{domain,infrastructure,application,main,preload,server,bridge}`, `jsdom` project for `src/renderer` | `src/**/*.test.{ts,tsx}` |
| `npm run build:server` / `npm run serve` | Builds the web renderer (`.vite/web/`), the server (`.vite/server/main.cjs`) and the outbound proxy (`.vite/egress/main.cjs`); runs the server (`node .vite/server/main.cjs`; better-sqlite3 13 is N-API, so no rebuild step) | `vite.web.config.ts`, `vite.server.config.ts`, `vite.egress.config.ts` |
| `npm run test:coverage` | Same, with coverage thresholds | `vitest.config.ts` |
| `docker/smoke.sh` | Builds and starts the containers (project `spur-smoke`, fake token): network rules, hardening, login, DOCX/EPUB, data after a recreate. CI: `.github/workflows/container.yml` on pull requests | `docker/` |
| `npm run test:e2e` | `pretest:e2e` packages the app (`electron-forge package`), then Playwright launches the packaged binary under `out/` | `e2e/*.spec.ts`, `playwright.config.ts` |

E2E rules (`e2e/launch.ts`):
- Each run gets a fresh temp data folder, passed as both `--user-data-dir` and the app's `--data-dir`. The real `Novel Engine Spur` and pre-rename `Novel Engine` folders are never touched, and `--data-dir` (a non-default source) suppresses the first-launch import dialog, which would otherwise block on any machine that has a `Novel Engine` folder. The spec asserts `app.getPath('userData')` equals the temp folder.
- `findPackagedExecutable()` looks for `out/Novel Engine Spur-<platform>-<arch>/novel-engine-spur[.exe]` (names from `forge.config.ts`).
- `settings.json` is seeded (`initialized`, all tours completed, CLI update reminder off) so onboarding and tours don't block the UI.
- The environment is reduced to a GUI allow-list. PATH (and on Linux/macOS, SHELL, which `fixShellPath()` reads) point at stub `claude`/`codex`/`ollama` commands that exit 127. No model CLI runs and nothing is billed.
- The packaged binary is used because it is the artifact users run. better-sqlite3 is N-API, so the same binary loads under Node (Vitest) and Electron; there is no ABI rebuild step.
- Packaging needs `resources/pandoc` (`npm run download-pandoc` once).
- The release workflow (`.github/workflows/release.yml`) runs the same spec against the `make` output: required on Linux x64 (under `xvfb-run`), report-only on Windows.
