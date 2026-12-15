/**
 * NOTE: Some constants in this file are imported by the renderer layer
 * (value imports, not type-only). Permitted for pure data constants
 * with zero Node.js dependencies. See docs/architecture/ARCHITECTURE.md.
 */
import type { AgentName, AgentMeta, AuditSeverity, BookTitleConflict, CreativeAgentName, PipelinePhaseId, AppSettings, ProseFontId, ProviderId, ProviderConfig, ModelInfo, PassKind, PhaseType, PhaseTypeDef } from './types';

// === Product Identity ===

/**
 * Display name of this fork. Must match `productName` in package.json, which
 * also names the default data folder (`{appData}/Novel Engine Spur`).
 * Code identifiers (`window.novelEngine`, `novel-engine.db`, `novel-asset://`)
 * keep the original name so data folders stay compatible with upstream.
 */
export const APP_NAME = 'Novel Engine Spur';

/** Fork repository, for bug reports and the About section. */
export const APP_REPO_URL = 'https://github.com/Foozinator/novel-engine';

/** The upstream project this fork is based on (frozen since November 2026). */
export const UPSTREAM_REPO_URL = 'https://github.com/john-paul-ruf/novel-engine';

// === Per-Agent Read Guidance ===

/**
 * Path pattern for per-chapter author notes. Used in AGENT_READ_GUIDANCE:
 * Ghostlight must never see them (cold read); Lumen and Sable read them
 * to absorb intentional choices and known issues. The multi-call read
 * steps list matching files alongside each chapter draft for agents
 * whose guidance allows them.
 */
export const CHAPTER_NOTES_PATTERN = 'chapters/*/notes.md';

export type ReadGuidance = {
  alwaysRead: string[];
  readIfRelevant: string[];
  neverRead: string[];
  /**
   * Files read only after the agent's main pass is done, as a check on its
   * findings rather than input to them. Ghostlight reads the voice profile
   * only after the reader experience is recorded. Multi-call read steps are
   * still mid-pass, so they treat these files like neverRead.
   */
  readAfter?: string[];
};

export const AGENT_READ_GUIDANCE: Record<CreativeAgentName, ReadGuidance> = {
  Spark: {
    alwaysRead: ['author-profile.md'],
    readIfRelevant: ['source/pitch.md', 'series-bible.md'],
    neverRead: ['chapters/', 'source/reader-report.md', 'source/dev-report.md', 'source/audit-report.md', 'drafts/'],
  },
  Verity: {
    alwaysRead: ['source/voice-profile.md', 'source/motif-ledger.json'],
    readIfRelevant: ['source/pitch.md', 'source/scene-outline.md', 'source/story-bible.md', 'author-profile.md', 'source/revision-prompts.md', 'series-bible.md'],
    neverRead: ['source/reader-report.md', 'source/dev-report.md', 'source/audit-report.md', 'drafts/'],
  },
  // No series bible: it is the author's reference, which no reader has, so
  // Ghostlight's read of a series book stays cold (#61).
  Ghostlight: {
    alwaysRead: [],
    readIfRelevant: [],
    neverRead: ['source/pitch.md', 'source/scene-outline.md', 'source/story-bible.md', 'author-profile.md', 'source/dev-report.md', CHAPTER_NOTES_PATTERN, 'drafts/'],
    readAfter: ['source/voice-profile.md'],
  },
  Lumen: {
    alwaysRead: ['source/reader-report.md'],
    readIfRelevant: [CHAPTER_NOTES_PATTERN, 'source/scene-outline.md', 'source/story-bible.md', 'source/pitch.md', 'source/motif-ledger.json', 'series-bible.md'],
    neverRead: ['author-profile.md', 'source/revision-prompts.md', 'drafts/'],
  },
  Sable: {
    alwaysRead: ['source/style-sheet.md', 'source/story-bible.md'],
    readIfRelevant: [CHAPTER_NOTES_PATTERN, 'source/motif-ledger.json', 'series-bible.md'],
    neverRead: ['source/scene-outline.md', 'source/pitch.md', 'author-profile.md', 'source/reader-report.md', 'source/dev-report.md', 'drafts/'],
  },
  Forge: {
    alwaysRead: ['source/dev-report.md'],
    readIfRelevant: ['source/reader-report.md', 'source/audit-report.md', 'source/scene-outline.md', 'series-bible.md'],
    neverRead: ['chapters/', 'author-profile.md', 'drafts/'],
  },
  Quill: {
    alwaysRead: ['author-profile.md'],
    readIfRelevant: ['source/story-bible.md', 'source/pitch.md', 'series-bible.md'],
    neverRead: ['chapters/', 'source/reader-report.md', 'source/dev-report.md', 'drafts/'],
  },
};

// Agent metadata (everything except the systemPrompt, which comes from files)
export const AGENT_REGISTRY: Record<AgentName, Omit<AgentMeta, 'name'>> = {
  Spark:      { filename: 'SPARK.md',      role: 'Story Pitch',           color: '#F59E0B', thinkingBudget: 4000, maxTurns: 5 },
  Verity:     { filename: 'VERITY-CORE.md', role: 'Ghostwriter',           color: '#8B5CF6', thinkingBudget: 10000, maxTurns: 60 },
  Ghostlight: { filename: 'GHOSTLIGHT.md', role: 'First Reader',          color: '#06B6D4', thinkingBudget: 6000, maxTurns: 50 },
  Lumen:      { filename: 'LUMEN.md',      role: 'Developmental Editor',  color: '#10B981', thinkingBudget: 16000, maxTurns: 50 },
  Sable:      { filename: 'SABLE.md',      role: 'Copy Editor',           color: '#EF4444', thinkingBudget: 4000, maxTurns: 20 },
  Forge:      { filename: 'FORGE.md',      role: 'Task Master',           color: '#F97316', thinkingBudget: 8000, maxTurns: 10 },
  Quill:      { filename: 'QUILL.md',      role: 'Publisher',             color: '#6366F1', thinkingBudget: 4000, maxTurns: 8 },
  Wrangler:   { filename: 'WRANGLER.md',   role: 'Revision Plan Parser',  color: '#71717A', thinkingBudget: 4000, maxTurns: 3 },
  Helper:     { filename: 'HELPER.md',    role: 'Help & FAQ',            color: '#3B82F6', thinkingBudget: 2000, maxTurns: 5 },
};

/** Reserved book slug used for Pitch Room conversations and draft files. */
export const PITCH_ROOM_SLUG = '__pitch-room__';

/** Reserved book slug used for Helper agent conversations. */
export const HELPER_SLUG = '__helper__';

/**
 * Directory inside a staged (exported) book folder that holds its DB history.
 * Never present in a live book folder: it exists only in staging, and later
 * inside #36 archive zips.
 */
export const BOOK_HISTORY_DIR = '.novel-engine';

/** Per-book history snapshot file inside BOOK_HISTORY_DIR. */
export const BOOK_HISTORY_FILE = 'history.sqlite';

/**
 * The stored form of a book-relative path: `/` separators on every platform.
 * Version history keys rows by this form, so a data folder made on Windows
 * still works on Linux. `\` is treated as a separator, since Windows file
 * names can't contain it.
 */
export function toStoredBookPath(relativePath: string): string {
  return relativePath.replace(/\\/g, '/');
}

/**
 * True for a body-chapter directory name (`NN-slug`, number 01 or higher).
 * Front matter (`00-N-…`) and back matter (`zNN-…`) are not body chapters.
 */
export function isBodyChapterSlug(slug: string): boolean {
  const match = /^(\d+)-/.exec(slug);
  return match !== null && parseInt(match[1], 10) >= 1;
}

/** True for `chapters/NN-slug/draft.md` of a body chapter: Verity's draft, which gets tracked-edit handling. */
export function isVerityDraftPath(path: string): boolean {
  const match = toStoredBookPath(path).match(/^chapters\/([^/]+)\/draft\.md$/);
  return match !== null && isBodyChapterSlug(match[1]);
}

// Creative agents only — excludes Wrangler (used for UI agent lists)
export const CREATIVE_AGENT_NAMES: CreativeAgentName[] = ['Spark', 'Verity', 'Ghostlight', 'Lumen', 'Sable', 'Forge', 'Quill'];

// Pipeline phase definitions (order matters — it IS the pipeline)
export const PIPELINE_PHASES: { id: PipelinePhaseId; label: string; agent: AgentName | null; description: string }[] = [
  { id: 'pitch',              label: 'Story Pitch',           agent: 'Spark',      description: 'Discover and pitch your story concept' },
  { id: 'scaffold',           label: 'Story Scaffold',        agent: 'Verity',     description: 'Build the scene outline and story bible from the pitch' },
  { id: 'first-draft',        label: 'First Draft',           agent: 'Verity',     description: 'Write the complete first draft chapter by chapter' },
  { id: 'first-read',         label: 'First Read',            agent: 'Ghostlight', description: 'Cold read for reader experience feedback' },
  { id: 'first-assessment',   label: 'Structural Assessment', agent: 'Lumen',      description: 'Diagnose structural strengths and weaknesses' },
  { id: 'revision-plan-1',    label: 'Revision Plan',         agent: 'Forge',      description: 'Synthesize feedback into a revision task list' },
  { id: 'revision',           label: 'Revision',              agent: 'Verity',     description: 'Implement structural changes' },
  { id: 'second-read',        label: 'Second Read',           agent: 'Ghostlight', description: 'Read the revised manuscript' },
  { id: 'second-assessment',  label: 'Second Assessment',     agent: 'Lumen',      description: 'Verify revisions and assess readiness' },
  { id: 'copy-edit',          label: 'Copy Edit',             agent: 'Sable',      description: 'Grammar, consistency, and mechanical polish' },
  { id: 'revision-plan-2',    label: 'Fix Planning',          agent: 'Forge',      description: 'Plan copy-level fixes' },
  { id: 'mechanical-fixes',   label: 'Mechanical Fixes',      agent: 'Verity',     description: 'Implement copy-level fixes' },
  { id: 'build',              label: 'Build',                 agent: null,          description: 'Generate Markdown, DOCX, and EPUB' },
  { id: 'publish',            label: 'Publish & Audit',       agent: 'Quill',      description: 'Audit outputs and prepare metadata' },
  { id: 'query-agents',       label: 'Query Agents',           agent: 'Quill',      description: 'Research agents and publishers, generate query letters, track submissions' },
];

// === Run log (#87) ===

/** The per-book run log: JSON Lines, one event per line, only ever appended to. */
export const RUN_LOG_FILE = 'pipeline-log.jsonl';

/** Draft snapshots of the manuscript (#87), one folder per draft. */
export const DRAFTS_DIR = 'drafts';
export const draftDir = (draft: number): string => `${DRAFTS_DIR}/draft-${String(draft).padStart(2, '0')}`;

/** The legacy confirmation state (`{ confirmedPhases }`). The run log migrates from it. */
export const PIPELINE_STATE_FILE = 'pipeline-state.json';

const PLAN_OUTPUTS = ['source/project-tasks.md', 'source/revision-prompts.md'];

/**
 * Every phase type. Types that had a one-to-one phase ID keep it; first and
 * second read become `read`, first and second assessment `assessment`.
 */
export const PHASE_TYPES: Record<PhaseType, PhaseTypeDef> = {
  'pitch':            { type: 'pitch',            label: 'Story Pitch',           agent: 'Spark',      outputs: ['source/pitch.md'],            gate: 'files',  minWords: 50,  rewrites: false },
  'scaffold':         { type: 'scaffold',         label: 'Story Scaffold',        agent: 'Verity',     outputs: ['source/scene-outline.md'],    gate: 'files',  minWords: 200, rewrites: false },
  'draft':            { type: 'draft',            label: 'Draft',                 agent: 'Verity',     outputs: [],                             gate: 'action', minWords: 0,   rewrites: true },
  'read':             { type: 'read',             label: 'Read',                  agent: 'Ghostlight', outputs: ['source/reader-report.md'],    gate: 'files',  minWords: 50,  rewrites: false },
  'assessment':       { type: 'assessment',       label: 'Structural Assessment', agent: 'Lumen',      outputs: ['source/dev-report.md'],       gate: 'files',  minWords: 50,  rewrites: false },
  'revision-plan':    { type: 'revision-plan',    label: 'Revision Plan',         agent: 'Forge',      outputs: PLAN_OUTPUTS,                   gate: 'files',  minWords: 50,  rewrites: false },
  'revision':         { type: 'revision',         label: 'Revision',              agent: 'Verity',     outputs: [],                             gate: 'action', minWords: 0,   rewrites: true },
  'copy-edit':        { type: 'copy-edit',        label: 'Copy Edit',             agent: 'Sable',      outputs: ['source/audit-report.md'],     gate: 'files',  minWords: 50,  rewrites: false },
  'fix-plan':         { type: 'fix-plan',         label: 'Fix Planning',          agent: 'Forge',      outputs: PLAN_OUTPUTS,                   gate: 'files',  minWords: 50,  rewrites: false },
  'mechanical-fixes': { type: 'mechanical-fixes', label: 'Mechanical Fixes',      agent: 'Verity',     outputs: [],                             gate: 'action', minWords: 0,   rewrites: true },
  'build':            { type: 'build',            label: 'Build',                 agent: null,         outputs: ['dist/{slug}.md'],             gate: 'files',  minWords: 0,   rewrites: false },
  'publish':          { type: 'publish',          label: 'Publish & Audit',       agent: 'Quill',      outputs: ['source/metadata.md'],         gate: 'files',  minWords: 50,  rewrites: false },
  'query-agents':     { type: 'query-agents',     label: 'Query Agents',          agent: 'Quill',      outputs: ['source/query-tracker.md'],    gate: 'files',  minWords: 50,  rewrites: false },
  'readiness':        { type: 'readiness',        label: 'Readiness Check',       agent: 'Lumen',      outputs: ['source/readiness-report.md'], gate: 'files',  minWords: 50,  rewrites: false },
};

/** A type's live output paths for one book. */
export function phaseTypeOutputs(type: PhaseType, bookSlug: string): string[] {
  return PHASE_TYPES[type].outputs.map((p) => p.replace('{slug}', bookSlug));
}

/** The runs each kind of pass adds, in order. */
export const PASS_TEMPLATES: Record<PassKind, { label: string; types: PhaseType[] }> = {
  'conceive':  { label: 'Conceive',        types: ['pitch', 'scaffold'] },
  'draft':     { label: 'Draft',           types: ['draft'] },
  'assess':    { label: 'Assess',          types: ['read', 'assessment'] },
  'revision':  { label: 'Revision pass',   types: ['revision-plan', 'revision', 'read', 'assessment'] },
  'copy-edit': { label: 'Copy edit pass',  types: ['copy-edit', 'fix-plan', 'mechanical-fixes'] },
  'ship':      { label: 'Ship',            types: ['build', 'publish', 'query-agents'] },
  'read':      { label: 'Read',            types: ['read'] },
  'readiness': { label: 'Readiness check', types: ['readiness'] },
};

/** The passes an author can add (#87). Conceive and Draft happen once; Ship ends the book. */
export const ADDABLE_PASS_KINDS: PassKind[] = ['read', 'assess', 'revision', 'copy-edit'];

/**
 * The legacy phase whose agent, starter prompt and actions a run of each
 * type uses when it has no legacy phase of its own (an added pass). A
 * readiness check has none yet.
 */
export const PHASE_TYPE_ALIAS: Partial<Record<PhaseType, PipelinePhaseId>> = {
  'pitch': 'pitch',
  'scaffold': 'scaffold',
  'draft': 'first-draft',
  'read': 'first-read',
  'assessment': 'first-assessment',
  'revision-plan': 'revision-plan-1',
  'revision': 'revision',
  'copy-edit': 'copy-edit',
  'fix-plan': 'revision-plan-2',
  'mechanical-fixes': 'mechanical-fixes',
  'build': 'build',
  'publish': 'publish',
  'query-agents': 'query-agents',
};

/** A new book's plan. Its 15 runs line up one-to-one with PIPELINE_PHASES. */
export const DEFAULT_PLAN: PassKind[] = ['conceive', 'draft', 'assess', 'revision', 'copy-edit', 'ship'];

/**
 * Legacy phase `i` (PIPELINE_PHASES[i]) is run `i` of the default plan.
 * Used by the migration, and to keep conversations tagged with a legacy
 * phase ID attached to the run that replaced it.
 */
export const LEGACY_PHASE_SLOTS: {
  legacyPhase: PipelinePhaseId;
  type: PhaseType;
  passKind: PassKind;
  /** Index of the pass in DEFAULT_PLAN. */
  passIndex: number;
}[] = DEFAULT_PLAN.flatMap((passKind, passIndex) =>
  PASS_TEMPLATES[passKind].types.map((type) => ({ type, passKind, passIndex })),
).map((slot, i) => ({ ...slot, legacyPhase: PIPELINE_PHASES[i].id }));

/**
 * Maps pipeline phases to the output file(s) each agent is expected to write.
 *
 * Used by:
 * - Post-stream file extraction: when a non-Claude-CLI pipeline turn makes
 *   no tool calls and none of these paths has content yet, the response
 *   text is written to them.
 * - Capability guard: ChatService warns the user when the active provider
 *   lacks tool-use and these files will be auto-extracted instead.
 *
 * Phases not listed here have no extractable single-file output (e.g.
 * 'first-draft' writes to chapters/, 'revision' modifies existing chapters,
 * 'build' is a system operation).
 */
export const PHASE_OUTPUT_FILES: Partial<Record<PipelinePhaseId, string[]>> = {
  'pitch':             ['source/pitch.md'],
  'scaffold':          ['source/scene-outline.md'],
  'first-read':        ['source/reader-report.md'],
  'first-assessment':  ['source/dev-report.md'],
  'revision-plan-1':   ['source/project-tasks.md', 'source/revision-prompts.md'],
  'second-read':       ['source/reader-report.md'],
  'second-assessment': ['source/dev-report.md'],
  'copy-edit':         ['source/audit-report.md'],
  'revision-plan-2':   ['source/project-tasks.md', 'source/revision-prompts.md'],
  'publish':           ['source/metadata.md'],
  'query-agents':      ['source/query-tracker.md'],
};

/**
 * Optional per-phase content validation for post-stream extraction.
 * If a phase has a marker regex, the response buffer must match it before
 * the auto-save fallback is allowed to write the phase's output file.
 * Prevents conversational narration from being saved into structured
 * documents (e.g. the query tracker, which is parsed section-by-section).
 */
export const PHASE_OUTPUT_CONTENT_MARKERS: Partial<Record<PipelinePhaseId, RegExp>> = {
  // Canonical: ## [Agent Name] — drafting. Lenient: optional brackets,
  // em dash / en dash / hyphen separator (space-delimited). Must stay in
  // sync with QueryService.SECTION_HEADING.
  'query-agents': /^## \[?.+?\]?\s+[—–-]\s+.+$/m,
};

/**
 * @deprecated Use `BUILT_IN_PROVIDER_CONFIGS[0].models` or
 * `IProviderRegistry.listAllModels()` instead. Retained for backward
 * compatibility until the renderer SettingsView is updated.
 */
export const AVAILABLE_MODELS = [
  { id: 'opus',   label: 'Claude Opus (latest)',   description: 'Best quality — recommended for all agents' },
  { id: 'sonnet', label: 'Claude Sonnet (latest)', description: 'Faster and cheaper — good for copy editing' },
  { id: 'haiku',  label: 'Claude Haiku (latest)',  description: 'Fastest and cheapest — lightweight passes' },
] as const;

/** The built-in Claude CLI provider ID. Always present, cannot be removed. */
export const CLAUDE_CLI_PROVIDER_ID: ProviderId = 'claude-cli';

/**
 * Built-in tools an agent run has, passed to `--tools`. A list of what exists,
 * not of what is denied: no shell of any kind (Bash, PowerShell, Monitor), no
 * skills, and whatever a later CLI adds stays off until it is listed here.
 * WebFetch is added when settings allow it. Subagents get the same list.
 */
export const CLAUDE_CLI_AGENT_TOOLS = [
  'Read', 'Write', 'Edit', 'Grep', 'Glob', 'Agent', 'ToolSearch', 'WebSearch', 'TodoWrite',
] as const;

/** MCP server name of the app's own book file tools. */
export const CLAUDE_CLI_BOOK_TOOLS_SERVER = 'book';

/** Tools that server offers, for what Read/Write/Edit can't do. */
export const CLAUDE_CLI_BOOK_TOOLS = ['move', 'trash', 'word_count'] as const;

/**
 * Convert an absolute filesystem path to the form Claude CLI permission rules
 * expect for absolute paths. A rule path with a single leading slash is
 * relative to the project, so absolute paths take two: `//home/u/books/**`.
 * Windows paths use the CLI's POSIX form: `C:\Users\u` → `//c/Users/u`.
 */
export function toClaudeCliRulePath(absPath: string): string {
  const posix = absPath
    .replace(/\\/g, '/')
    .replace(/^([A-Za-z]):/, (_m, drive: string) => `/${drive.toLowerCase()}`);
  return `/${posix.startsWith('/') ? posix : `/${posix}`}`;
}

/**
 * Value of the CLI's `--allowedTools` flag.
 *
 * Read, Write, Edit, Grep and Glob are limited to `scopes`: absolute paths,
 * where a trailing `/**` covers a directory tree. WebFetch is included only
 * when enabled in settings (`allowWebFetch`), and the book file tools only
 * when `bookTools` says the run has them.
 */
export function buildClaudeCliAllowedTools(options: { scopes: string[]; webFetch: boolean; bookTools?: boolean }): string {
  const fileRules = options.scopes.flatMap((scope) => {
    const rulePath = toClaudeCliRulePath(scope);
    return ['Read', 'Write', 'Edit', 'Grep', 'Glob'].map((tool) => `${tool}(${rulePath})`);
  });
  return [
    ...fileRules,
    'WebSearch',
    ...(options.webFetch ? ['WebFetch'] : []),
    'Task', 'TodoWrite',
    ...(options.bookTools
      ? CLAUDE_CLI_BOOK_TOOLS.map((tool) => `mcp__${CLAUDE_CLI_BOOK_TOOLS_SERVER}__${tool}`)
      : []),
  ].join(',');
}

/**
 * Environment overrides for agent runs of the Claude CLI. They are also put
 * in the run's `--settings`, which outranks other settings.
 * - `@path` in a prompt stays plain text, and agents open files with Read (see
 *   FILE_REFERENCE_NOTE in ClaudeCodeClient).
 * - Auto memory and account connectors are off: a book agent's context is
 *   what the app gives it.
 * - No git status snapshot.
 * - Subagents run in the foreground, so a run has one result and each Agent
 *   call's result says how its subagent ended.
 * - Windows programs the CLI starts don't look in the working directory first.
 */
export const CLAUDE_CLI_AGENT_ENV = {
  CLAUDE_CODE_DISABLE_FILE_MENTIONS: '1',
  CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
  CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS: '1',
  ENABLE_CLAUDEAI_MCP_SERVERS: 'false',
  CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1',
  NoDefaultCurrentDirectoryInExePath: '1',
} as const;

/**
 * Folder name the Claude CLI reads project settings and hooks from. NE runs
 * the CLI with no setting sources, and strips this folder from books
 * that are unarchived or imported from another data folder.
 */
export const CLAUDE_PROJECT_CONFIG_DIR = '.claude';

/**
 * True when `slug` is a single folder name: non-empty, not only dots and
 * spaces (Windows drops those, so the name would mean the parent folder), and
 * free of path separators, drive colons and NUL. Book folders copied in by
 * hand may hold spaces or capitals, so this checks structure, not style.
 */
export function isSafePathSegment(slug: unknown): slug is string {
  return typeof slug === 'string'
    && slug.length > 0
    && !/^[. ]+$/.test(slug)
    && !/[/\\:\0]/.test(slug);
}

/**
 * Folder name for a book title: lowercase ASCII letters and digits, with each
 * run of anything else turned into one `-`. Titles that differ only in case or
 * punctuation share a folder, so they count as the same title (#79).
 */
export function slugifyBookTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Title of the book a Pitch Room draft becomes: its first `# ` heading, else "Untitled Book". */
export function bookTitleFromPitch(content: string): string {
  return content.match(/^#\s+(.+)$/m)?.[1]?.trim() || 'Untitled Book';
}

/**
 * User-facing message for a refused title (#79). Shared by the main process
 * and the renderer so every caller words the conflict the same way.
 */
export function describeBookTitleConflict(newTitle: string, conflict: BookTitleConflict): string {
  const who = conflict.archived ? 'An archived book' : 'A book';
  const name = conflict.title ? `titled "${conflict.title}"` : `in folder "${conflict.slug}"`;
  const sameText = conflict.title !== '' && conflict.title.trim() === newTitle.trim();
  const note = sameText ? '' : ' Titles that differ only in case or punctuation count as the same.';
  return `${who} ${name} already exists.${note} Choose another title.`;
}

// === Text Files ===

/**
 * Extensions the app opens as text. The Files preview, the editor and
 * version history offer only these; any other file shows its name, type
 * and size. Lower case, with the leading dot.
 */
export const TEXT_FILE_EXTENSIONS: ReadonlySet<string> = new Set([
  '.md',
  '.markdown',
  '.txt',
  '.json',
  '.yaml',
  '.yml',
  '.csv',
  '.tsv',
  '.html',
  '.htm',
  '.xml',
  '.css',
]);

/**
 * True when the path's extension is in TEXT_FILE_EXTENSIONS (any case).
 * A name with no extension, or a dotfile like `.gitignore`, is not text.
 * Accepts `/` or `\` separators.
 */
export function isTextFilePath(filePath: string): boolean {
  const name = filePath.split(/[/\\]/).pop() ?? '';
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return false;
  return TEXT_FILE_EXTENSIONS.has(name.slice(dot).toLowerCase());
}

/** Reserved provider ID for OpenCode CLI (future implementation). */
export const OPENCODE_CLI_PROVIDER_ID: ProviderId = 'opencode-cli';

/** Built-in Ollama CLI provider ID. Always present if CLI is detected. */
export const OLLAMA_CLI_PROVIDER_ID: ProviderId = 'ollama-cli';

/** Built-in llama-server provider ID. Always present, enabled when server is reachable. */
export const LLAMA_SERVER_PROVIDER_ID: ProviderId = 'llama-server';

/** Built-in Codex CLI provider ID. Always present if CLI is detected. */
export const CODEX_CLI_PROVIDER_ID: ProviderId = 'codex-cli';

/**
 * Codex CLI provider switch. It was off until Codex's sandbox and configuration
 * were reviewed like the Claude CLI's. Agent runs now go through
 * `src/infrastructure/codex-cli/codexRun.ts`: a permissions profile limited to
 * the books, no user config, an allow-listed environment. While off, the
 * provider isn't registered and detection reports "not found".
 */
export const CODEX_CLI_ENABLED = true;

/**
 * Claude CLI alias for the current Fable model.
 * Not included in BUILT_IN_PROVIDER_CONFIGS — added to the Claude CLI model
 * list only after the user runs the Fable access check in Settings and it
 * succeeds. The check is never run at launch because it is a billed request. Fable has its own
 * weekly limit (and paid usage credits on some plans), so it is never a default.
 * Likewise the CLI's `best` alias is deliberately not offered: it resolves to
 * Fable wherever Fable is available.
 */
export const FABLE_MODEL_ID = 'fable';

/** Model entry added to the Claude CLI provider when the Fable check succeeds. */
export const FABLE_MODEL_INFO: ModelInfo = {
  id: FABLE_MODEL_ID,
  label: 'Claude Fable (latest)',
  description: 'Most capable — separate weekly limit; may use paid credits on some plans',
  providerId: CLAUDE_CLI_PROVIDER_ID,
  contextWindow: 200_000,
  supportsThinking: true,
  supportsToolUse: true,
};

/**
 * Model IDs that earlier releases shipped as Claude CLI built-ins (or added
 * via the Fable probe). Saved settings that still reference them are migrated
 * to the CLI aliases on load — see `migrateClaudeModelAliases`.
 */
export const LEGACY_CLAUDE_CLI_MODEL_IDS: readonly string[] = [
  'claude-opus-4-20250514',
  'claude-sonnet-4-20250514',
  'claude-fable-5',
];

/** Claude CLI model aliases shipped as the built-in Claude models. */
export const CLAUDE_CLI_ALIAS_MODELS: ModelInfo[] = [
  {
    id: 'opus',
    label: 'Claude Opus (latest)',
    description: 'Best quality — recommended for all agents',
    providerId: CLAUDE_CLI_PROVIDER_ID,
    contextWindow: 200_000,
    supportsThinking: true,
    supportsToolUse: true,
  },
  {
    id: 'sonnet',
    label: 'Claude Sonnet (latest)',
    description: 'Faster and cheaper — good for copy editing',
    providerId: CLAUDE_CLI_PROVIDER_ID,
    contextWindow: 200_000,
    supportsThinking: true,
    supportsToolUse: true,
  },
  {
    id: 'haiku',
    label: 'Claude Haiku (latest)',
    description: 'Fastest and cheapest — lightweight passes',
    providerId: CLAUDE_CLI_PROVIDER_ID,
    contextWindow: 200_000,
    supportsThinking: true,
    supportsToolUse: true,
  },
];

/** Default provider configurations shipped with the app. */
export const BUILT_IN_PROVIDER_CONFIGS: ProviderConfig[] = [
  {
    id: CLAUDE_CLI_PROVIDER_ID,
    type: 'claude-cli',
    name: 'Claude CLI',
    enabled: true,
    isBuiltIn: true,
    models: [
      // CLI aliases: the Claude CLI resolves each to Anthropic's current
      // recommended model, so this list never goes stale. Users who want to
      // pin a version can still add a full model ID in Settings.
      ...CLAUDE_CLI_ALIAS_MODELS,
    ],
    defaultModel: 'opus',
    capabilities: ['text-completion', 'tool-use', 'thinking', 'streaming'],
  },
  {
    id: OLLAMA_CLI_PROVIDER_ID,
    type: 'ollama-cli',
    name: 'Ollama CLI',
    enabled: false, // enabled dynamically when CLI is detected
    isBuiltIn: true,
    models: [], // populated at runtime via `ollama list`
    capabilities: ['text-completion', 'streaming', 'tool-use'],
  },
  {
    id: LLAMA_SERVER_PROVIDER_ID,
    type: 'llama-server',
    name: 'llama-server',
    enabled: false, // enabled dynamically when server is reachable
    isBuiltIn: true,
    baseUrl: 'http://127.0.0.1:8080',
    models: [], // populated at runtime via /v1/models
    capabilities: ['text-completion', 'streaming', 'tool-use'],
  },
  {
    id: CODEX_CLI_PROVIDER_ID,
    type: 'codex-cli',
    name: 'Codex CLI',
    enabled: false, // enabled dynamically when CLI is detected
    isBuiltIn: true,
    models: [
      {
        id: 'gpt-5.3-codex',
        label: 'GPT-5.3 Codex',
        description: 'Codex CLI default fallback model',
        providerId: CODEX_CLI_PROVIDER_ID,
        supportsThinking: true,
        supportsToolUse: true,
      },
    ],
    defaultModel: 'gpt-5.3-codex',
    capabilities: ['text-completion', 'tool-use', 'thinking', 'streaming'],
  },
];

// ── Derived Claude CLI model IDs ──────────────────────────────────────────
// Computed from BUILT_IN_PROVIDER_CONFIGS — single source of truth.
// To change available models, edit BUILT_IN_PROVIDER_CONFIGS above.

/** Reference to the Claude CLI built-in provider config (always index 0). */
const _claudeCliConfig = BUILT_IN_PROVIDER_CONFIGS[0];

/**
 * The primary (highest-quality) Claude CLI model — Opus-tier.
 * Equals the provider's defaultModel.
 * Used for Ghostlight hot-take and RevisionQueue opus-tier sessions.
 */
export const CLAUDE_CLI_PRIMARY_MODEL: string =
  _claudeCliConfig.defaultModel ?? _claudeCliConfig.models[0]?.id ?? '';

/**
 * The secondary (faster/cheaper) Claude CLI model — Sonnet-tier.
 * First model in the list whose ID differs from the primary.
 * Falls back to primary if only one model is configured.
 * Used for audit passes and RevisionQueue sonnet-tier sessions.
 */
export const CLAUDE_CLI_SECONDARY_MODEL: string =
  _claudeCliConfig.models.find((m) => m.id !== CLAUDE_CLI_PRIMARY_MODEL)?.id
  ?? CLAUDE_CLI_PRIMARY_MODEL;

// Default settings
export const DEFAULT_SETTINGS: AppSettings = {
  hasClaudeCli: false,
  hasOllamaCli: false,
  hasCodexCli: false,
  model: CLAUDE_CLI_PRIMARY_MODEL,
  secondaryModel: CLAUDE_CLI_SECONDARY_MODEL,
  maxTokens: 8192,
  enableThinking: false,
  thinkingBudget: 5000,
  overrideThinkingBudget: false,
  autoCollapseThinking: true,
  enableNotifications: true,
  theme: 'dark',
  proseFontSize: 16.5,
  showChapterLineNumbers: false,
  proseFont: 'fraunces',
  proseFontCustom: '',
  initialized: false,
  authorName: '',
  providers: BUILT_IN_PROVIDER_CONFIGS,
  activeProviderId: CLAUDE_CLI_PROVIDER_ID,
  completedTours: [],
  savedPrompts: [],
  claudeCliUpdateReminder: true,
  lastClaudeCliUpdateCheck: null,
  lastFableProbe: null,
  allowWebFetch: true,
};

// === Reading View ===

export const PROSE_FONT_SIZE_DEFAULT = 16.5;
export const PROSE_FONT_SIZE_MIN = 12;
export const PROSE_FONT_SIZE_MAX = 28;
export const PROSE_FONT_SIZE_STEP = 1;

/** Clamp a prose font size to the allowed range, rounded to half pixels. Non-finite → default. */
export function clampProseFontSize(size: number): number {
  if (!Number.isFinite(size)) return PROSE_FONT_SIZE_DEFAULT;
  const clamped = Math.min(PROSE_FONT_SIZE_MAX, Math.max(PROSE_FONT_SIZE_MIN, size));
  return Math.round(clamped * 2) / 2;
}

/** Reading font presets. Fraunces, Inter and JetBrains Mono are bundled; Georgia falls back to the system serif. */
export const PROSE_FONTS: ReadonlyArray<{ id: Exclude<ProseFontId, 'custom'>; label: string; stack: string }> = [
  { id: 'fraunces', label: 'Fraunces (default)', stack: "'Fraunces Variable', Georgia, serif" },
  { id: 'classic-serif', label: 'Classic serif (Georgia)', stack: "Georgia, 'Times New Roman', serif" },
  { id: 'sans', label: 'Sans (Inter)', stack: "'Inter', system-ui, sans-serif" },
  { id: 'mono', label: 'Monospace (JetBrains Mono)', stack: "'JetBrains Mono', ui-monospace, monospace" },
];

/** Keep only characters that can appear in a font family name; trims and caps length. */
export function sanitizeFontFamilyName(name: string): string {
  return name.replace(/[^\p{L}\p{N} _.-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 64);
}

/**
 * CSS font-family stack for a reading-font setting. A custom name is quoted
 * and falls back to the default stack, so an uninstalled or empty name still
 * renders in Fraunces.
 */
export function resolveProseFontStack(font: ProseFontId | undefined, custom = ''): string {
  const fallback = PROSE_FONTS[0].stack;
  if (font === 'custom') {
    const name = sanitizeFontFamilyName(custom);
    return name ? `'${name}', ${fallback}` : fallback;
  }
  return PROSE_FONTS.find((f) => f.id === font)?.stack ?? fallback;
}

// === Claude CLI Updates ===

/** The launch-time update offer is shown at most once per this interval. */
export const CLAUDE_CLI_UPDATE_CHECK_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

/** Shown when the in-app update cannot update the install. */
export const CLAUDE_CLI_MANUAL_UPDATE_COMMAND = 'claude update';

/** Extract the version number from `claude --version` output ("2.1.318 (Claude Code)"). */
export function parseClaudeCliVersion(output: string): string | null {
  return /\d+\.\d+\.\d+/.exec(output)?.[0] ?? null;
}

/** True when dotted version `version` is at least `minimum` (numeric per segment). */
export function isVersionAtLeast(version: string, minimum: string): boolean {
  const a = version.split('.').map(Number);
  const b = minimum.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return true;
}

/**
 * Recognise the API error the CLI reports when an alias resolves to a model
 * the installed CLI is too old to run, e.g.
 * "Claude Code 2.1.220 does not support this model; version 2.1.280 or newer is required."
 */
export function parseClaudeCliVersionError(
  message: string,
): { currentVersion: string | null; requiredVersion: string } | null {
  const required = /does not support this model;\s*version (\d+\.\d+\.\d+) or newer is required/i.exec(message);
  if (!required) return null;
  const current = /Claude Code (\d+\.\d+\.\d+) does not support/i.exec(message);
  return { currentVersion: current?.[1] ?? null, requiredVersion: required[1] };
}

// === Agent Quick Actions ===
// Pre-built prompts shown in a dropdown next to the chat input, per agent.

export type QuickAction = {
  label: string;     // short label shown in the dropdown
  prompt: string;    // the full text inserted into the chat input
  /**
   * True when sending this action as the first message of a pipeline chat
   * should start the agent's multi-call pass (#111). The app carries the
   * label with the prefill; it never matches on the message text.
   */
  fullPass?: boolean;
};

export const AGENT_QUICK_ACTIONS: Record<CreativeAgentName, QuickAction[]> = {
  Spark: [
    { label: 'Pitch me a story', prompt: 'Pitch me a story. Ask me questions to discover what I\'m drawn to — genre, themes, emotions, a character, a "what if." When the concept crystallizes, produce a full pitch card and write it to source/pitch.md.' },
    { label: 'I have an idea...', prompt: 'I have a story idea. Here it is:' },
    { label: 'Revisit the pitch', prompt: 'Read the current pitch in source/pitch.md. Let\'s refine it — something isn\'t clicking yet. Ask me what feels off, then revise and rewrite the pitch file.' },
  ],
  Verity: [
    { label: 'Next chapter', prompt: 'Write the next chapter of this novel according to the scene outline.\nInstructions:\n1. Read source/scene-outline.md to identify all planned chapters in order.\n2. Check the chapters/ directory to see which chapters already have a draft.md.\n3. Find the next chapter that is missing a draft.md and write the complete prose for it as chapters/[NN-slug]/draft.md. Use the correct zero-padded chapter number and a descriptive slug.\n4. After writing the chapter, update source/story-bible.md to record any new characters, locations, or significant plot developments introduced.\n5. If all chapters in the scene outline already have draft files, tell me the draft is complete.' },
    { label: 'Build scene outline', prompt: 'Read the pitch in source/pitch.md and build a complete scene outline. Create a chapter-by-chapter structural plan with scene beats, POV, and dramatic purpose for each chapter. Write it to source/scene-outline.md.' },
    { label: 'Build story bible', prompt: 'Read the pitch in source/pitch.md and the scene outline in source/scene-outline.md. Build the story bible — characters (with arcs, wants, needs, flaws), key relationships, world rules, locations, and timeline. Write it to source/story-bible.md.' },
    { label: 'Revise chapter...', prompt: 'Revise chapter' },
  ],
  Ghostlight: [
    { label: 'Read the manuscript', prompt: 'Read the full manuscript from beginning to end — every chapter in order. Then produce your reader report and write it to source/reader-report.md. Give me your honest, unfiltered experience as a first reader.', fullPass: true },
    { label: 'Hot Take', prompt: '__HOT_TAKE__' },
    // ── Granular passes (manual fallback for multi-call orchestration) ──
    { label: 'Read first half', prompt: 'Read the first half of the manuscript chapters (by word count). Track your engagement, emotions, clarity, pull quotes, drift points, and running questions for each chapter. Write your chapter-by-chapter tracker to source/.scratch/ghostlight-read-1.md.' },
    { label: 'Read second half', prompt: 'Read the second half of the manuscript chapters (by word count). Read source/.scratch/ghostlight-read-1.md first to recall your experience from the first batch. Continue tracking for each chapter. Write your tracker to source/.scratch/ghostlight-read-2.md.' },
    { label: 'Synthesize report', prompt: 'Synthesize the final Reader Report. Read source/.scratch/ghostlight-read-1.md and source/.scratch/ghostlight-read-2.md. Combine into the complete reader report with engagement map, emotional arc, running questions, prediction log, strongest/weakest moments, and overall verdict. Write to source/reader-report.md.' },
  ],
  Lumen: [
    { label: 'Full assessment', prompt: 'Run the full developmental assessment. Read the entire manuscript, apply all eight lenses, and produce the complete report with pacing map, scene necessity audit, and revision roadmap. Write it to source/dev-report.md.', fullPass: true },
    { label: 'Pacing & scenes', prompt: 'Focus on Lens 4 (Pacing & Momentum) and Lens 5 (Scene Necessity). Read the manuscript, produce the pacing map and scene audit table, and flag any sagging sections or underperforming scenes.' },
    { label: 'Character arcs', prompt: 'Focus on Lens 2 (Protagonist Arc) and Lens 3 (Supporting Cast). Map the protagonist\'s internal trajectory and assess every significant supporting character\'s function. Flag arc stalls, unearned transformations, and redundant characters.' },
    // ── Granular passes (manual fallback for multi-call orchestration) ──
    // Step 1: Read the manuscript in batches, building structural tracking notes
    { label: 'Read first half', prompt: 'Read the first half of the manuscript chapters (by word count) as a developmental editor. For each chapter, track: premise signals, protagonist arc beats, supporting cast function, pacing (tempo/tension), scene purpose, prose/craft notes, thematic markers, and key quotes. Write your structural tracking notes to source/.scratch/lumen-read-1.md.' },
    { label: 'Read second half', prompt: 'Read the second half of the manuscript chapters (by word count) as a developmental editor. First read source/.scratch/lumen-read-1.md to carry forward your observations. Continue tracking for each chapter: premise signals, protagonist arc beats, supporting cast, pacing, scene purpose, prose/craft, thematic markers, and key quotes. Write to source/.scratch/lumen-read-2.md.' },
    // Step 2: Analyze tracking notes through lenses (do NOT re-read chapters)
    { label: 'Lenses 1–3: Structure', prompt: 'Run Lenses 1–3 only. Do NOT read manuscript chapters — read ONLY the tracking note files in source/.scratch/ that start with lumen-read-. Analyze Premise & Promise, Protagonist Arc, and Supporting Cast from your structural notes. Write your analysis to source/.scratch/lumen-lenses-1-3.md. Do not produce the final dev report.' },
    { label: 'Lenses 4–5: Pacing', prompt: 'Run Lenses 4–5 only. Do NOT read manuscript chapters — read ONLY the tracking note files in source/.scratch/ that start with lumen-read-, plus source/.scratch/lumen-lenses-1-3.md for context. Produce the pacing map and scene necessity audit from your structural notes. Write to source/.scratch/lumen-lenses-4-5.md. Do not produce the final dev report.' },
    { label: 'Lens 6: Thematic Coherence', prompt: 'Run Lens 6 only. Do NOT read manuscript chapters — read ONLY the tracking note files in source/.scratch/ that start with lumen-read-. Analyze Thematic Coherence from your thematic markers. Write to source/.scratch/lumen-lens-6.md. Do not produce the final dev report.' },
    { label: 'Lens 7: Opening & Closing', prompt: 'Run Lens 7 only. Read the first and last chapter drafts directly (chapters/<first>/draft.md and chapters/<last>/draft.md) and nothing else. Assess whether the opening hooks and the last line lands. Write to source/.scratch/lumen-lens-7.md. Do not produce the final dev report.' },
    { label: 'Lens 8: Phrase audit', prompt: 'Run Lens 8 only. Do NOT read manuscript chapters — read ONLY the tracking note files in source/.scratch/ that start with lumen-read-. Tally repeated phrases and patterns across chapters, write the summary to source/.scratch/lumen-lens-8.md, and rebuild flaggedPhrases in source/motif-ledger.json as your system instructions describe. Do not produce the final dev report.' },
    { label: 'Synthesize report', prompt: 'Synthesize the final Developmental Assessment. Read source/.scratch/lumen-lenses-1-3.md, source/.scratch/lumen-lenses-4-5.md, source/.scratch/lumen-lens-6.md, source/.scratch/lumen-lens-7.md, and source/.scratch/lumen-lens-8.md. Do NOT read manuscript chapters. Produce the complete dev report with all 8 lenses, pacing map, scene audit table, and revision roadmap. Write to source/dev-report.md.' },
  ],
  Sable: [
    { label: 'Copy edit', prompt: 'Copy edit the full manuscript. Read every chapter in order, audit for grammar, consistency, and mechanical issues, then produce the audit report and write it to source/audit-report.md. Build or update the style sheet at source/style-sheet.md.', fullPass: true },
    { label: 'Build style sheet', prompt: 'Read the manuscript and build a style sheet — catalog all character name spellings, place names, hyphenation choices, number formatting, recurring constructions, and any inconsistencies. Write it to source/style-sheet.md.' },
    // ── Granular passes (manual fallback for sip-and-track orchestration) ──
    { label: 'Read first half', prompt: 'Read the first half of the manuscript chapters (by word count) as a copy editor. For each chapter, track: style sheet items (names, spellings, capitalization, hyphenation), continuity flags (character details, timeline, geography), grammar/punctuation issues, repetition/echo words, and formatting issues. Write your chapter-by-chapter tracker to source/.scratch/sable-read-1.md.' },
    { label: 'Read second half', prompt: 'Read the second half of the manuscript chapters (by word count). Read source/.scratch/sable-read-1.md first to recall your observations from the first batch. Continue tracking for each chapter. Write your tracker to source/.scratch/sable-read-2.md.' },
    { label: 'Analysis 1: Style & Continuity', prompt: 'Run Analysis 1: Style Sheet & Continuity. Do NOT read manuscript chapters — read ONLY the tracking note files in source/.scratch/ that start with sable-read-. Build the style sheet at source/style-sheet.md. Consolidate all continuity flags. Write findings to source/.scratch/sable-analysis-1.md.' },
    { label: 'Analysis 2: Grammar & Repetition', prompt: 'Run Analysis 2: Grammar & Repetition. Do NOT read manuscript chapters — read ONLY the tracking note files in source/.scratch/ that start with sable-read-. Consolidate grammar issues and repetition patterns. Produce crutch word frequency counts. Write findings to source/.scratch/sable-analysis-2.md.' },
    { label: 'Analysis 3: Formatting', prompt: 'Run Analysis 3: Formatting & Production. Do NOT read manuscript chapters — read ONLY the tracking note files in source/.scratch/ that start with sable-read-. Consolidate all formatting issues. Write findings to source/.scratch/sable-analysis-3.md.' },
    { label: 'Synthesize report', prompt: 'Synthesize the final Copy Edit Audit Report. Read source/.scratch/sable-analysis-1.md, source/.scratch/sable-analysis-2.md, and source/.scratch/sable-analysis-3.md. Do NOT read manuscript chapters. Produce the complete audit report with summary, findings by chapter, global findings, crutch word table, and queries for author. Write to source/audit-report.md. Update source/style-sheet.md if needed.' },
  ],
  Forge: [
    { label: 'Create revision plan', prompt: 'Read source/reader-report.md and source/dev-report.md. Synthesize both into a prioritized revision plan with phased tasks and session prompts for Verity. Write the task list to source/project-tasks.md and the session prompts to source/revision-prompts.md.', fullPass: true },
    { label: 'Plan copy fixes', prompt: 'Read source/audit-report.md. Create a fix plan with session prompts for Verity to implement the mechanical fixes. Write tasks to source/project-tasks.md and session prompts to source/revision-prompts.md.', fullPass: true },
    { label: 'Plan from my feedback', prompt: 'I have specific revisions I want made. Here\'s what I need changed:\n\n' },
  ],
  Quill: [
    { label: 'Prepare for publication', prompt: 'Audit the build outputs in dist/. Generate publication metadata — title, subtitle, description, keywords, categories, and back-cover copy. Flag any remaining issues. Write metadata to source/metadata.md.' },
    { label: 'Generate metadata', prompt: 'Read the manuscript and pitch. Generate publication metadata — title, subtitle, description, keywords, BISAC categories, comp titles, and back-cover copy. Write it to source/metadata.md.' },
    { label: 'Query Letter (Traditional)', prompt: `Write a professional query letter for traditional publishing submission.

A query letter is approximately 250-300 words and has three parts:
1. Hook + premise (one compelling paragraph that introduces protagonist, inciting incident, and stakes)
2. Plot summary (one paragraph: setup, conflict, midpoint, climax hint — no spoilers on resolution)
3. Brief bio + comp titles (your relevant credentials and 2-3 recent comparable titles)

Read the pitch, story bible, and voice profile for context. Write the letter in first person as the author. Output to source/query-letter.md.` },
    { label: 'Synopsis (Traditional)', prompt: `Write a full-plot synopsis for traditional publishing.

A synopsis is 1-2 pages (400-800 words). Unlike a query letter, it does NOT withhold the ending — agents need to know the full arc.

Include:
- Protagonist introduction and core want/need
- Inciting incident
- Key turning points and midpoint
- Climax and resolution
- Protagonist's arc and change

Read the full manuscript and scene outline. Write in present tense, third person. Output to source/synopsis.md.` },
    { label: 'Analyze for queries', prompt: 'Read the manuscript, pitch, story bible, and metadata. Analyze the book\'s market position — genre, comp titles, themes, word count, and target audience. Identify the types of literary agents, publishers, or platforms that would be the best fit for this book. Write your analysis to source/query-analysis.md.' },
    { label: 'Find agents for this book', prompt: 'Read source/query-analysis.md if it exists, plus the pitch and story bible. Based on the book\'s genre, themes, and comp titles, identify 5-10 literary agents or publishers who represent or publish similar work. For each, note their name, agency/publisher, what they\'re looking for (based on MSWL or known preferences), and why this book is a fit. Write the list to source/query-research.md.' },
  ],
};

/**
 * Curated starting points for a fresh phase conversation, shown on the
 * workbench phase starter card. Values are labels from the phase agent's
 * AGENT_QUICK_ACTIONS list, so each prompt is defined once.
 * Phases without an entry fall back to the agent's full list.
 */
export const PHASE_STARTER_ACTIONS: Partial<Record<PipelinePhaseId, string[]>> = {
  'pitch':             ['Pitch me a story', 'I have an idea...', 'Revisit the pitch'],
  'scaffold':          ['Build scene outline', 'Build story bible'],
  'first-draft':       ['Next chapter'],
  'first-read':        ['Read the manuscript'],
  'first-assessment':  ['Full assessment', 'Pacing & scenes', 'Character arcs'],
  'revision-plan-1':   ['Create revision plan', 'Plan from my feedback'],
  'revision':          ['Revise chapter...'],
  'second-read':       ['Read the manuscript'],
  'second-assessment': ['Full assessment', 'Pacing & scenes', 'Character arcs'],
  'copy-edit':         ['Copy edit', 'Build style sheet'],
  'revision-plan-2':   ['Plan copy fixes', 'Plan from my feedback'],
  'mechanical-fixes':  ['Revise chapter...'],
  'publish':           ['Prepare for publication', 'Generate metadata'],
  'query-agents':      ['Analyze for queries', 'Find agents for this book', 'Query Letter (Traditional)', 'Synopsis (Traditional)'],
};

/**
 * Resolves a phase's starter actions against its agent's quick actions.
 * Unknown labels are skipped; a phase without a curated list gets the
 * agent's full list. No agent, or a non-creative agent → empty.
 */
export function getPhaseStarterActions(phaseId: PipelinePhaseId, agent: AgentName | null): QuickAction[] {
  if (!agent || !(CREATIVE_AGENT_NAMES as AgentName[]).includes(agent)) return [];
  const actions = AGENT_QUICK_ACTIONS[agent as CreativeAgentName] ?? [];
  const labels = PHASE_STARTER_ACTIONS[phaseId];
  if (!labels) return actions;
  return labels
    .map((label) => actions.find((a) => a.label === label))
    .filter((a): a is QuickAction => a !== undefined);
}

/**
 * True when `label` names one of the agent's full-pass quick actions
 * (see `QuickAction.fullPass`). Unknown labels and non-creative agents → false.
 */
export function isFullPassAction(agent: AgentName, label: string | undefined): boolean {
  if (!label || !(CREATIVE_AGENT_NAMES as AgentName[]).includes(agent)) return false;
  const actions = AGENT_QUICK_ACTIONS[agent as CreativeAgentName] ?? [];
  return actions.some((a) => a.label === label && a.fullPass === true);
}

// Token estimation: ~4 chars per token for English
export const CHARS_PER_TOKEN = 4;
// Opus context window (used for budget fraction calculations)
export const MAX_CONTEXT_TOKENS = 200_000;
/**
 * Hard ceiling for any single CLI call's context window.
 * Applies across all providers (Claude CLI, Ollama, llama-server).
 * Keeps each call well within the 128K context limit of most models
 * and prevents runaway context accumulation in multi-turn agent loops.
 */
export const MAX_CALL_CONTEXT_TOKENS = 250_000;
// Reserve for response + system prompt overhead
export const CONTEXT_RESERVE_TOKENS = 14_000;

// === Model Pricing (USD per 1M tokens at API rates — used for cost estimation) ===

export type ModelPricing = {
  inputPer1M: number;
  outputPer1M: number;
};

// Alias entries reflect the model each Claude CLI alias resolved to as of
// 2026-10 (Opus 5.5, Sonnet 5.5, Haiku 5.5 at <=100K-token prompts, Fable 5.1).
// When an alias moves to a new model these become approximate. Order matters:
// the FIRST entry is the fallback price for models with no entry (see
// getModelPricing), so the default model (`opus`) stays first.
export const MODEL_PRICING: Record<string, ModelPricing> = {
  'opus': { inputPer1M: 4, outputPer1M: 20 },
  'sonnet': { inputPer1M: 2, outputPer1M: 10 },
  'haiku': { inputPer1M: 0.1, outputPer1M: 0.5 },
  'fable': { inputPer1M: 10, outputPer1M: 50 },
  // Full IDs the aliases resolved to as of 2026-10 (recorded when the CLI's
  // init event reports the resolved model)
  'claude-opus-5-5': { inputPer1M: 4, outputPer1M: 20 },
  'claude-sonnet-5-5': { inputPer1M: 2, outputPer1M: 10 },
  'claude-haiku-5-5': { inputPer1M: 0.1, outputPer1M: 0.5 },
  'claude-fable-5-1': { inputPer1M: 10, outputPer1M: 50 },
  // Legacy dated IDs (pre-alias settings, historical usage rows)
  'claude-opus-4-20250514': { inputPer1M: 15, outputPer1M: 75 },
  'claude-sonnet-4-20250514': { inputPer1M: 3, outputPer1M: 15 },
};

/**
 * Prompt-cache prices as multiples of a model's input price (Anthropic list
 * pricing). Used only to estimate usage with no provider-reported cost; the
 * Claude CLI reports its own cost per run. Cache writes are priced at the
 * 5-minute rate (1.25×); 1-hour writes cost 2×, so this is a lower bound.
 */
export const CACHE_READ_PRICE_MULTIPLIER = 0.1;
export const CACHE_WRITE_PRICE_MULTIPLIER = 1.25;

const CLAUDE_FAMILY_PATTERN = /^claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/;

/**
 * Price for a model ID: an exact MODEL_PRICING entry, else the family alias
 * price for an unlisted full Claude ID (e.g. a future `claude-opus-5-6` is
 * priced as `opus`), else the first entry as a ballpark fallback.
 */
export function getModelPricing(modelId: string): ModelPricing {
  const exact = MODEL_PRICING[modelId];
  if (exact) return exact;
  const family = CLAUDE_FAMILY_PATTERN.exec(modelId)?.[1];
  if (family && MODEL_PRICING[family]) return MODEL_PRICING[family];
  return Object.values(MODEL_PRICING)[0];
}

/**
 * Short display label for a full Claude model ID:
 * `claude-opus-5-5` → "Opus 5.5", `claude-opus-4-20250514` → "Opus 4".
 * Anything else (aliases, non-Claude models) is returned unchanged.
 */
export function formatModelLabel(modelId: string): string {
  const match = CLAUDE_FAMILY_PATTERN.exec(modelId);
  if (!match) return modelId;
  const [, family, major, minor] = match;
  const name = family.charAt(0).toUpperCase() + family.slice(1);
  return minor !== undefined ? `${name} ${major}.${minor}` : `${name} ${major}`;
}

// === Dynamic Turn Budget ===

/**
 * Turn budget thresholds — expressed as fractions of the total context window.
 * The compactor uses the *remaining* token budget (after system prompt, thinking,
 * and response reserve are subtracted) to decide how many turns to keep.
 *
 * - GENEROUS: > 40% of window is free → keep all turns (strip old thinking)
 * - MODERATE: 20–40% free → keep last 6–8 turns, prepend a summary note
 * - TIGHT:    10–20% free → keep last 3–4 turns, prepend a summary note
 * - CRITICAL: < 10% free → keep only current turn + brief recap
 */
export const TURN_BUDGET_THRESHOLDS = {
  /** Above this fraction → keep all turns */
  generous: 0.40,
  /** Above this fraction → keep 6–8 recent turns */
  moderate: 0.20,
  /** Above this fraction → keep 3–4 recent turns */
  tight: 0.10,
  /** Below tight → emergency mode, 1 turn + recap */
} as const;

/**
 * How many recent turns to keep at each compaction level.
 * "turns" means individual messages (both user and assistant).
 */
export const TURN_KEEP_COUNTS = {
  /** Moderate budget — keep this many recent turns */
  moderate: 8,
  /** Tight budget — keep this many recent turns */
  tight: 4,
  /** Critical budget — keep only this many (the current exchange) */
  critical: 2,
} as const;

// Per-agent expected response sizes (tokens) — used for response buffer calculation
export const AGENT_RESPONSE_BUFFER: Record<AgentName, number> = {
  Spark:      4000,
  Verity:     10000,
  Ghostlight: 12000,
  Lumen:      12000,
  Sable:      10000,
  Forge:      8000,
  Quill:      6000,
  Wrangler:   2000,
  Helper:     2000,
};

/** The model used for Ghostlight hot-take (single-call Claude CLI mode). Derived from BUILT_IN_PROVIDER_CONFIGS. */
export const HOT_TAKE_MODEL: string = CLAUDE_CLI_PRIMARY_MODEL;

// Canonical file manifest keys — maps internal keys to display paths.
// NOTE: paths are relative to the book root EXCEPT authorProfile which lives in
// {userDataDir}/author-profile.md.
export const FILE_MANIFEST_KEYS: { key: string; path: string }[] = [
  { key: 'voiceProfile',    path: 'source/voice-profile.md' },
  { key: 'sceneOutline',    path: 'source/scene-outline.md' },
  { key: 'storyBible',      path: 'source/story-bible.md' },
  { key: 'pitch',           path: 'source/pitch.md' },
  { key: 'authorProfile',   path: 'author-profile.md' },
  { key: 'seriesBible',     path: 'series-bible.md' },  // resolved to absolute path at runtime
  { key: 'readerReport',    path: 'source/reader-report.md' },
  { key: 'devReport',       path: 'source/dev-report.md' },
  { key: 'auditReport',     path: 'source/audit-report.md' },
  { key: 'revisionPrompts', path: 'source/revision-prompts.md' },
  { key: 'styleSheet',      path: 'source/style-sheet.md' },
  { key: 'projectTasks',    path: 'source/project-tasks.md' },
  { key: 'motifLedger',     path: 'source/motif-ledger.json' },
  { key: 'metadata',        path: 'source/metadata.md' },
];

// ── Verity Pipeline Constants ────────────────────────────────────────────────

/**
 * Maps pipeline phase IDs to the Verity sub-prompt filenames that should be
 * appended to VERITY-CORE.md during system prompt assembly.
 *
 * Phases not listed here get core only (e.g., voice-setup and author-profile
 * are handled by their own purpose-specific instructions, not phase files).
 */
export const VERITY_PHASE_FILES: Partial<Record<PipelinePhaseId, string>> = {
  'scaffold':        'VERITY-SCAFFOLD.md',
  'first-draft':     'VERITY-DRAFT.md',
  'revision':        'VERITY-REVISION.md',
  'mechanical-fixes': 'VERITY-MECHANICAL.md',
};

/**
 * The auditor agent filename. Loaded separately — not a Verity sub-prompt.
 * Run on Sonnet for cost efficiency.
 */
export const VERITY_LEDGER_FILE = 'VERITY-LEDGER.md';

export const VERITY_AUDIT_AGENT_FILE = 'VERITY-AUDIT.md';

// === Revision queue gates ===

/**
 * Verity ends a revision-queue session's final message with this line when
 * every task is done. The queue completes a session only when it sees it;
 * any other ending is treated as a gate. An HTML comment so markdown views
 * don't render it.
 */
export const REVISION_SESSION_COMPLETE_MARKER = '<!-- session-complete -->';

/** Appended to Verity's system prompt for every revision-queue session. */
export const REVISION_QUEUE_PROTOCOL = `## Revision Queue Protocol

You are running inside Novel Engine's revision queue. The queue reads the end of each of your messages to decide whether you are waiting for the author or finished.

- When you stop to ask the author anything (approval, a choice between options, a question), end your message with the question. Do not add the completion marker.
- Only when every task in this session is finished and you need nothing more from the author, end your final message with this exact line on its own:

${REVISION_SESSION_COMPLETE_MARKER}

Never emit that line in a message that asks the author anything.`;

/**
 * Most quick replies the queue sends on its own (auto-approve, auto-skip,
 * Approve All) in one session run before it pauses for the author. Guards
 * against a loop when Verity never emits the completion marker.
 */
export const MAX_AUTO_GATE_REPLIES = 8;

/** Model used for the audit pass — the secondary Claude CLI model (faster/cheaper). Derived from BUILT_IN_PROVIDER_CONFIGS. */
export const VERITY_AUDIT_MODEL: string = CLAUDE_CLI_SECONDARY_MODEL;

/** Max tokens for the audit pass response. The JSON output is compact. */
export const VERITY_AUDIT_MAX_TOKENS = 4096;

/**
 * Severity threshold at which the fix pass is triggered automatically.
 * 'minor' = skip fix pass. 'moderate' or 'heavy' = run fix pass.
 */
export const VERITY_AUDIT_FIX_THRESHOLD: AuditSeverity = 'moderate';

/**
 * During auto-draft, run a motif/phrase audit (via Lumen's
 * MOTIF-AUDIT.md agent file) every N chapters. This keeps the motif
 * ledger's flaggedPhrases section accurate without waiting for the
 * formal Lumen assessment phase.
 */
export const MOTIF_AUDIT_CADENCE = 3;

/**
 * The message sent to Verity to write the next chapter. Used by the desktop
 * auto-draft loop (renderer) and the server-side chapter job (#73).
 *
 * Verity reads the scene outline, finds the next unwritten chapter, writes the
 * full prose, updates the story bible, and answers DRAFT_COMPLETE when every
 * outlined chapter already has a draft.
 */
export const AUTO_DRAFT_PROMPT = `Write the next chapter of this novel according to the scene outline.

Instructions:
1. Read source/scene-outline.md to identify all planned chapters in order.
2. Check the chapters/ directory to see which chapters already have a draft.md.
3. Find the next chapter that is missing a draft.md and write the complete prose for it as chapters/[NN-slug]/draft.md. Use the correct zero-padded chapter number and a descriptive slug.
4. After writing the chapter, update source/story-bible.md to record any new characters, locations, or significant plot developments introduced.
5. If all chapters in the scene outline already have draft files, respond with only the text: DRAFT_COMPLETE`;

/** Retries for the audit/fix pass of a drafted chapter after a transient failure (timeout, abort, network). */
export const MAX_AUDIT_FIX_RETRIES = 3;

// === Multi-Call Orchestration Step Schemas ===
//
// Agents listed here have their pipeline work broken into multiple smaller
// CLI calls by MultiCallOrchestrator. Each step is a separate sendMessage
// call with a focused prompt and bounded context. Intermediate results go
// to source/.scratch/ and are cleaned up after synthesis.
//
// Agents NOT listed (Spark, Verity, Quill, etc.) run as a single call.

import type { MultiCallStep } from '@domain/types';

/** Scratch directory for intermediate multi-call outputs. */
export const MULTI_CALL_SCRATCH_DIR = 'source/.scratch';

/**
 * Target word count per read batch for dynamic steps.
 *
 * The orchestrator computes how many read batches are needed by dividing
 * the total manuscript word count by this target. For a 102K-word manuscript,
 * this yields ~6 batches of ~17K words each.
 *
 * Lower values = more batches = smaller context per call = slower but safer.
 * Higher values = fewer batches = larger context = faster but may stall.
 *
 * At 20K words/batch (~27K tokens of manuscript), each batch stays well
 * under the MAX_CALL_CONTEXT_TOKENS ceiling (125K) even after adding
 * system prompt, tool definitions, tool results, and assistant responses.
 */
export const MULTI_CALL_TARGET_WORDS_PER_BATCH = 20_000;

/**
 * Maximum number of retry attempts when a multi-call step fails.
 *
 * The most common failure mode is the model exhausting its maxTurns
 * limit before writing the expected scratch file. On retry, maxTurns
 * is bumped by MULTI_CALL_RETRY_EXTRA_TURNS to give the model more room.
 */
export const MULTI_CALL_MAX_RETRIES = 2;

/**
 * Extra turns granted to each retry attempt.
 *
 * Added cumulatively: attempt 1 gets +5, attempt 2 gets +10, etc.
 */
export const MULTI_CALL_RETRY_EXTRA_TURNS = 5;

/**
 * Maximum number of automatic re-spawn attempts when the Codex CLI exits
 * after exhausting its internal model-stream retries without producing any
 * output. Only fully-empty failures are retried — if any assistant text
 * streamed or any file was touched, the run is NOT retried (avoids
 * duplicate writes into the book workspace).
 */
export const CODEX_STREAM_RETRY_MAX = 2;

/**
 * Base delay before a Codex stream retry. Attempt N waits N × this value
 * (linear backoff: 2s, then 4s).
 */
export const CODEX_STREAM_RETRY_DELAY_MS = 2000;

/**
 * Sable (Copy Edit) — sip-and-track pattern (same as Lumen/Ghostlight).
 *
 * 1. Dynamic read batches (~25K words each) scan chapters and track ALL
 *    copy-edit categories per chapter: style, continuity, grammar,
 *    repetition, and formatting observations.
 * 2. Three analysis passes work ONLY from tracking notes (never re-read chapters):
 *    - Style Sheet & Consistency + Continuity
 *    - Grammar & Mechanics + Repetition
 *    - Formatting & Production
 * 3. Synthesis step combines all analysis files into the final audit report.
 *
 * The read batches have `dynamic: true` — the orchestrator expands them
 * based on actual manuscript word count (e.g. 102K words → 4 read batches).
 */
export const SABLE_MULTI_CALL_STEPS: MultiCallStep[] = [
  // ── Dynamic read batches (expanded at runtime by word count) ──
  // Template: 2 read steps that get expanded to N batches.
  // The orchestrator uses the first dynamic step as the template.
  {
    id: 'sable-read-1',
    label: 'Read First Half',
    promptTemplate: `Read the following manuscript chapters as a copy editor, building detailed tracking notes.

{{CHAPTER_LIST}}

**Instructions:**
1. Use the **Read** tool on each chapter file listed above, one at a time, in order.
2. After reading ALL chapters in this batch, use the **Write** tool to create the tracker file.

For each chapter, track these copy-edit observations in concise bullet form:
- **Style sheet items**: Character name spellings, place names, hyphenation choices, capitalization patterns, number formatting, recurring constructions. Note the first occurrence of each.
- **Continuity flags**: Character details (eye color, age, clothing), timeline markers, geography, object tracking. Flag any contradictions or impossibilities.
- **Grammar & mechanics**: Incorrect grammar, punctuation errors, syntax problems, dialogue punctuation issues. Note the specific sentence or phrase.
- **Repetition & word-level**: Echo words (same word repeated within a paragraph/page), crutch words, unintentional repetition patterns, malapropisms.
- **Formatting issues**: Chapter heading format, scene break style, stray placeholder text, double spaces, inconsistent dash types, quote style mismatches, markup artifacts.
- **Voice profile notes**: Any intentional style choices to preserve (dialect, sentence fragments, unconventional punctuation). These are NOT errors.

**IMPORTANT: You MUST use the Write tool to create \`source/.scratch/sable-read-1.md\` before finishing.** Do not end without writing the file.

Do NOT read any reference docs (story-bible, voice-profile, etc.) — focus only on the chapter files and notes listed above.
Do NOT write any analysis, audit report, or style sheet yet — this is a reading pass only.`,
    scratchFile: 'source/.scratch/sable-read-1.md',
    maxTurns: 15,
    isSynthesis: false,
    dynamic: true,
    thinkingBudgetOverride: 0,
    lightweightPrompt: true,
  },
  {
    id: 'sable-read-2',
    label: 'Read Second Half',
    promptTemplate: `Continue reading manuscript chapters as a copy editor, building detailed tracking notes.

{{CHAPTER_LIST}}

**Instructions:**
1. Use the **Read** tool on \`source/.scratch/sable-read-1.md\` to recall your observations from the previous batch.
2. Use the **Read** tool on each chapter file listed above, one at a time, in order.
3. After reading ALL chapters in this batch, use the **Write** tool to create the tracker file.

For each chapter, track these copy-edit observations in concise bullet form:
- **Style sheet items**: Character name spellings, place names, hyphenation choices, capitalization patterns, number formatting, recurring constructions. Note first occurrences AND deviations from patterns established in earlier batches.
- **Continuity flags**: Character details, timeline markers, geography, object tracking. Flag contradictions with earlier chapters.
- **Grammar & mechanics**: Incorrect grammar, punctuation errors, syntax problems, dialogue punctuation issues.
- **Repetition & word-level**: Echo words, crutch words, unintentional repetition patterns, malapropisms.
- **Formatting issues**: Chapter heading format, scene break style, stray placeholder text, double spaces, dash types, quote styles, markup artifacts.
- **Voice profile notes**: Intentional style choices to preserve.

**IMPORTANT: You MUST use the Write tool to create \`source/.scratch/sable-read-2.md\` before finishing.** Do not end without writing the file.

Do NOT read any reference docs or other files — focus only on the chapter files and notes listed above and the prior batch tracker.
Do NOT write any analysis, audit report, or style sheet yet — this is a reading pass only.`,
    scratchFile: 'source/.scratch/sable-read-2.md',
    maxTurns: 15,
    isSynthesis: false,
    dynamic: true,
    thinkingBudgetOverride: 0,
    lightweightPrompt: true,
  },
  // ── Analysis passes (work from tracking notes, NOT raw chapters) ──
  // Three analysis groups that consolidate the 5 audit categories.
  {
    id: 'sable-analysis-1',
    label: 'Style Sheet & Continuity',
    promptTemplate: `Run Copy Edit Analysis 1: Style Sheet Construction + Continuity Audit.

**IMPORTANT**: Do NOT read any manuscript chapters. Do NOT use the Read tool on any chapters/ files. Your tracking notes already contain everything you need.

Read ONLY these tracking note files (use the Read tool on each one):
{{READ_TRACKER_FILES}}

These contain your chapter-by-chapter copy-edit observations from the reading passes.

After reading all tracking files, perform two analyses:

**Style Sheet Construction:**
- Compile all style sheet items from your tracking notes into a comprehensive style sheet
- Catalog: character name spellings (all variants seen), place names, hyphenation choices, capitalization patterns, number formatting conventions, recurring constructions
- Flag every deviation from the dominant pattern (e.g. "grey" 47× vs "gray" 3×)
- Build or update the style sheet at source/style-sheet.md

**Continuity & Facts Audit:**
- Cross-reference all continuity flags from your tracking notes
- Track character details across chapters (physical descriptions, ages, relationships)
- Verify timeline consistency, geography, object continuity
- Flag contradictions and impossibilities with chapter references

Write your combined analysis to source/.scratch/sable-analysis-1.md in audit report format (findings by chapter + global findings).

Do NOT produce the final audit report yet — this is analysis pass 1 of 3.`,
    scratchFile: 'source/.scratch/sable-analysis-1.md',
    maxTurns: 10,
    isSynthesis: false,
  },
  {
    id: 'sable-analysis-2',
    label: 'Grammar & Repetition',
    promptTemplate: `Run Copy Edit Analysis 2: Grammar & Mechanics + Repetition Audit.

**IMPORTANT**: Do NOT read any manuscript chapters. Do NOT use the Read tool on any chapters/ files. Your tracking notes already contain everything you need.

Read ONLY these tracking note files (use the Read tool on each one):
{{READ_TRACKER_FILES}}

Focus on the **Grammar & mechanics** and **Repetition & word-level** fields in each chapter's tracking notes. Also reference the **Voice profile notes** to avoid flagging intentional style choices.

After reading all tracking files, perform two analyses:

**Grammar & Mechanics Audit:**
- Consolidate all grammar/punctuation/syntax issues from your tracking notes
- Give dialogue punctuation its own section (common source of errors)
- Cross-reference voice profile notes — do NOT flag intentional choices as errors
- Categorize by severity: error (must fix), query (needs author decision), note (minor)

**Repetition & Word-Level Audit:**
- Compile all echo words, crutch words, and repetition patterns from your notes
- Produce frequency counts for crutch words across the full manuscript
- Flag malapropisms and word confusions
- Distinguish between unintentional repetition and deliberate stylistic echoes

Write your combined analysis to source/.scratch/sable-analysis-2.md in audit report format.

Do NOT produce the final audit report yet — this is analysis pass 2 of 3.`,
    scratchFile: 'source/.scratch/sable-analysis-2.md',
    maxTurns: 10,
    isSynthesis: false,
  },
  {
    id: 'sable-analysis-3',
    label: 'Formatting & Production',
    promptTemplate: `Run Copy Edit Analysis 3: Formatting & Production Audit.

**IMPORTANT**: Do NOT read any manuscript chapters. Do NOT use the Read tool on any chapters/ files. Your tracking notes already contain everything you need.

Read ONLY these tracking note files (use the Read tool on each one):
{{READ_TRACKER_FILES}}

Focus on the **Formatting issues** fields in each chapter's tracking notes.

After reading all tracking files, analyze:

**Formatting & Production Audit:**
- Verify chapter heading format consistency across all chapters
- Check scene break style consistency
- Flag stray placeholder text, TODO markers, or author notes left in prose
- Audit part.txt dividers if applicable
- Flag formatting issues: double spaces, inconsistent dash types (em vs en vs hyphen), curly vs straight quotes, markup artifacts, orphaned whitespace
- Check for consistent use of italics, bold, or other markup

Write your analysis to source/.scratch/sable-analysis-3.md in audit report format.

Do NOT produce the final audit report yet — this is analysis pass 3 of 3.`,
    scratchFile: 'source/.scratch/sable-analysis-3.md',
    maxTurns: 10,
    isSynthesis: false,
  },
  // ── Synthesis (reads all analysis files, writes final report) ──
  {
    id: 'sable-synthesis',
    label: 'Synthesize Audit Report',
    promptTemplate: `Synthesize the final Copy Edit Audit Report.

**CRITICAL RULES — read carefully before doing anything:**
1. You have EXACTLY 3 files to read. Do NOT read anything else — no chapters, no batch trackers, no other files.
2. After reading all 3 files, write the report IMMEDIATELY. Do not re-read files.
3. If you are tempted to read a file not listed below, STOP and write the report instead.

Read these 3 files (use the Read tool on each):
- source/.scratch/sable-analysis-1.md (Style Sheet & Continuity)
- source/.scratch/sable-analysis-2.md (Grammar & Repetition)
- source/.scratch/sable-analysis-3.md (Formatting & Production)

Then IMMEDIATELY write the final report to source/audit-report.md with:
- Summary with total counts by severity (error / query / note)
- Findings by chapter (merged from all analysis passes)
- Global findings (patterns that span the whole manuscript)
- Crutch word frequency table
- Queries for author

Also update source/style-sheet.md if the analysis-1 pass built or modified it.`,
    scratchFile: null,
    outputFile: 'source/audit-report.md',
    maxTurns: 30,
    isSynthesis: true,
  },
];

/**
 * Lumen (Developmental Editor) — N read batches + 5 lens-group steps + synthesis.
 *
 * Uses the same sip-and-track pattern as Ghostlight:
 *   1. Dynamic read batches (~25K words each) produce structural tracking notes
 *   2. Lens-group steps analyze the tracking notes (never re-read chapters); Lens 7
 *      is the exception and reads the first and last chapters directly
 *   3. Synthesis step combines all analyses into the final dev report
 *
 * The read batches have `dynamic: true` — the orchestrator expands them
 * based on actual manuscript word count (e.g. 102K words → 4 read batches).
 */
export const LUMEN_MULTI_CALL_STEPS: MultiCallStep[] = [
  // ── Dynamic read batches (expanded at runtime by word count) ──
  // Template: 2 read steps that get expanded to N batches.
  // The orchestrator uses the first dynamic step as the template.
  {
    id: 'lumen-read-1',
    label: 'Read First Half',
    promptTemplate: `Read the following manuscript chapters as a developmental editor, building structural tracking notes.

{{CHAPTER_LIST}}

**Instructions:**
1. Use the **Read** tool on each chapter file listed above, one at a time, in order.
2. After reading ALL chapters in this batch, use the **Write** tool to create the tracker file.

For each chapter, track these structural elements in concise bullet form:
- **Premise signals**: What is promised/delivered? Genre contract beats.
- **Protagonist arc beats**: Want/need, internal state, turning points, growth/regression moments.
- **Supporting cast function**: Each named character's role (foil, catalyst, mirror, etc.), arc beats.
- **Pacing**: Scene tempo (fast/medium/slow), tension level (1–5), momentum direction.
- **Scene purpose**: What each scene accomplishes. Flag scenes doing < 2 jobs.
- **Prose & craft notes**: Voice consistency, POV discipline, dialogue authenticity, standout passages.
- **Thematic markers**: Motifs, symbols, thematic statements — organic or forced?
- **Repeated phrases and patterns**: Exact phrases, sentence templates, narrator glosses, or paragraph shapes that recur or echo other chapters (quote them).
- **Key quotes**: 1–2 pull quotes per chapter that exemplify strengths or weaknesses.

**IMPORTANT: You MUST use the Write tool to create \`source/.scratch/lumen-read-1.md\` before finishing.** Do not end without writing the file.

Do NOT read any reference docs (pitch, story-bible, etc.) — focus only on the chapter files and notes listed above.
Do NOT write any analysis or dev report yet — this is a reading pass only.`,
    scratchFile: 'source/.scratch/lumen-read-1.md',
    maxTurns: 15,
    isSynthesis: false,
    dynamic: true,
    thinkingBudgetOverride: 0,
    lightweightPrompt: true,
  },
  {
    id: 'lumen-read-2',
    label: 'Read Second Half',
    promptTemplate: `Continue reading manuscript chapters as a developmental editor, building structural tracking notes.

{{CHAPTER_LIST}}

**Instructions:**
1. Use the **Read** tool on \`source/.scratch/lumen-read-1.md\` to recall your structural notes from the previous batch.
2. Use the **Read** tool on each chapter file listed above, one at a time, in order.
3. After reading ALL chapters in this batch, use the **Write** tool to create the tracker file.

For each chapter, track in concise bullet form:
- **Premise signals**: What is promised/delivered? Genre contract beats.
- **Protagonist arc beats**: Want/need, internal state, turning points, growth/regression moments.
- **Supporting cast function**: Each named character's role, arc beats.
- **Pacing**: Scene tempo (fast/medium/slow), tension level (1–5), momentum direction.
- **Scene purpose**: What each scene accomplishes. Flag scenes doing < 2 jobs.
- **Prose & craft notes**: Voice consistency, POV discipline, dialogue authenticity, standout passages.
- **Thematic markers**: Motifs, symbols, thematic statements — organic or forced?
- **Repeated phrases and patterns**: Exact phrases, sentence templates, narrator glosses, or paragraph shapes that recur or echo other chapters (quote them).
- **Key quotes**: 1–2 pull quotes per chapter that exemplify strengths or weaknesses.

**IMPORTANT: You MUST use the Write tool to create \`source/.scratch/lumen-read-2.md\` before finishing.** Do not end without writing the file.

Do NOT read any reference docs or other files — focus only on the chapter files and notes listed above and the prior batch tracker.
Do NOT write any analysis or dev report yet — this is a reading pass only.`,
    scratchFile: 'source/.scratch/lumen-read-2.md',
    maxTurns: 15,
    isSynthesis: false,
    dynamic: true,
    thinkingBudgetOverride: 0,
    lightweightPrompt: true,
  },
  // ── Lens analysis steps (work from tracking notes, NOT raw chapters) ──
  // These three lens groups are INDEPENDENT — they all read from tracking notes
  // and don't depend on each other. They run sequentially.
  {
    id: 'lumen-lenses-1-3',
    label: 'Lenses 1–3: Premise, Protagonist & Cast',
    promptTemplate: `Run Lenses 1–3 of the developmental assessment.

**IMPORTANT**: Do NOT read any manuscript chapters. Do NOT use the Read tool on any chapters/ files. Your structural tracking notes already contain everything you need.

Read ONLY these tracking note files (use the Read tool on each one):
{{READ_TRACKER_FILES}}

These contain your chapter-by-chapter structural observations from the reading passes.

After reading all tracking files, analyze:
- **Lens 1: Premise & Promise** — What does the manuscript promise (genre, hook, central question)? Does it deliver? Where does the contract strengthen or weaken?
- **Lens 2: Protagonist Arc** — Map the protagonist's internal trajectory from your tracked arc beats. Is the change earned? Where are the turning points? Any stalls or jumps?
- **Lens 3: Supporting Cast** — Using your tracked cast observations, does every significant character justify their page time? Who serves as foil, catalyst, mirror? Any redundant or underused characters?

Write your analysis to source/.scratch/lumen-lenses-1-3.md using the assessment framework from your system instructions.

Do NOT produce the final dev report yet — this is lens group 1 of 3.`,
    scratchFile: 'source/.scratch/lumen-lenses-1-3.md',
    maxTurns: 10,
    isSynthesis: false,
  },
  {
    id: 'lumen-lenses-4-5',
    label: 'Lenses 4–5: Pacing & Scenes',
    promptTemplate: `Run Lenses 4–5 of the developmental assessment.

**IMPORTANT**: Do NOT read any manuscript chapters. Do NOT use the Read tool on any chapters/ files. Your structural tracking notes already contain everything you need.

Read ONLY these tracking note files (use the Read tool on each one):
{{READ_TRACKER_FILES}}

Focus on the **Pacing** and **Scene purpose** fields in each chapter's tracking notes.

After reading all tracking files, analyze:
- **Lens 4: Pacing & Momentum** — Using your tracked pacing data (tempo, tension levels, momentum), produce a **pacing map** (table: chapter | tempo | tension | momentum | notes). Flag sags, rushes, and structural dead zones.
- **Lens 5: Scene Necessity Audit** — Using your tracked scene purposes, produce a **scene audit table** (chapter | scene | jobs performed | verdict). Flag underperformers (scenes doing < 2 jobs) and dead weight.

Write your analysis (including the pacing map and scene audit table) to source/.scratch/lumen-lenses-4-5.md.

Do NOT produce the final dev report yet — this is lens group 2 of 3.`,
    scratchFile: 'source/.scratch/lumen-lenses-4-5.md',
    maxTurns: 10,
    isSynthesis: false,
  },
  {
    id: 'lumen-lens-6',
    label: 'Lens 6: Thematic Coherence',
    promptTemplate: `Run Lens 6 of the developmental assessment.

**IMPORTANT**: Do NOT read any manuscript chapters. Do NOT use the Read tool on any chapters/ files. Your structural tracking notes already contain everything you need.

Read ONLY these tracking note files (use the Read tool on each one):
{{READ_TRACKER_FILES}}

Focus on the **Thematic markers** field in each chapter's tracking notes.

After reading all tracking files, analyze:
- **Lens 6: Thematic Coherence** — Does the manuscript know what it is about, and does every major element serve that understanding? Identify the theme(s) as embodied in the manuscript, not as stated in notes. Do the protagonist's arc, the central conflict, and the resolution point toward the same conclusion? Flag thematic dead ends, thematic contradictions, and over-the-nose moments.

Write your analysis to source/.scratch/lumen-lens-6.md.

Do NOT produce the final dev report yet.`,
    scratchFile: 'source/.scratch/lumen-lens-6.md',
    maxTurns: 10,
    isSynthesis: false,
  },
  {
    id: 'lumen-lens-7',
    label: 'Lens 7: Opening & Closing',
    promptTemplate: `Run Lens 7 of the developmental assessment.

Tracking notes cannot tell you whether a last line lands, so read the first and last chapters directly. Use the **Read** tool on exactly these files, and no others:
{{FIRST_LAST_CHAPTERS}}

Analyze:
- **Lens 7: Opening & Closing** — Does the opening hook and the ending resonate? First chapter: does it establish voice, create a question, introduce stakes, and make the reader want to continue? How soon is the central tension hinted at? Final chapter: does it deliver emotional payoff, resolve or intentionally leave open the dramatic question, and does the last line land? Flag slow openings that bury the hook, endings that over-explain or introduce new information, and epilogues that undercut the climax.

Write your analysis to source/.scratch/lumen-lens-7.md.

Do NOT produce the final dev report yet.`,
    scratchFile: 'source/.scratch/lumen-lens-7.md',
    maxTurns: 10,
    isSynthesis: false,
  },
  {
    id: 'lumen-lens-8',
    label: 'Lens 8: Phrase & Pattern Audit',
    promptTemplate: `Run Lens 8 of the developmental assessment.

**IMPORTANT**: Do NOT read any manuscript chapters. Do NOT use the Read tool on any chapters/ files. Your structural tracking notes already contain everything you need.

Read ONLY these tracking note files (use the Read tool on each one):
{{READ_TRACKER_FILES}}

Focus on the **Repeated phrases and patterns** field in each chapter's tracking notes.

After reading all tracking files, analyze:
- **Lens 8: Phrase & Pattern Audit** — Combine the per-chapter notes into one tally of every phrase, construction, or narrative move that recurs across chapters. Categorize each (thematic phrase, structural formulation, editorial intrusion, rhetorical move) and record the exact phrase, every chapter where it appears, and the total count. If source/reader-report.md exists, read it and cross-reference its "Repetition Fatigue" section.

Write the prose summary of the significant patterns (what to keep at most twice, what to eliminate) to source/.scratch/lumen-lens-8.md.

Then follow the Lens 8 process in your system instructions to rebuild \`flaggedPhrases\` in \`source/motif-ledger.json\`: read the existing ledger (or create it if missing), replace only the \`flaggedPhrases\` array, and leave every other section unchanged.

Do NOT produce the final dev report yet.`,
    scratchFile: 'source/.scratch/lumen-lens-8.md',
    maxTurns: 12,
    isSynthesis: false,
  },
  // ── Synthesis (reads all lens analyses, writes final report) ──
  {
    id: 'lumen-synthesis',
    label: 'Synthesize Dev Report',
    promptTemplate: `Synthesize the final Developmental Assessment Report.

**CRITICAL RULES — read carefully before doing anything:**
1. You have EXACTLY 5 files to read. Do NOT read anything else — no chapters, no batch trackers, no other files.
2. After reading all 5 files, write the report IMMEDIATELY. Do not re-read files.
3. If you are tempted to read a file not listed below, STOP and write the report instead.

Read these 5 files (use the Read tool on each):
- source/.scratch/lumen-lenses-1-3.md (Lens 1: Premise & Promise, Lens 2: Protagonist Arc, Lens 3: Supporting Cast)
- source/.scratch/lumen-lenses-4-5.md (Lens 4: Pacing & Momentum, Lens 5: Scene Necessity Audit — includes pacing map and scene audit table)
- source/.scratch/lumen-lens-6.md (Lens 6: Thematic Coherence)
- source/.scratch/lumen-lens-7.md (Lens 7: Opening & Closing)
- source/.scratch/lumen-lens-8.md (Lens 8: Phrase & Pattern Audit)

Then IMMEDIATELY write the final report to source/dev-report.md with these sections:
- Executive summary (what's working, what's not, why)
- All 8 lens sections (consolidated from the analyses), using the lens names above
- Pacing map
- Scene necessity audit table
- Prioritized revision roadmap`,
    scratchFile: null,
    outputFile: 'source/dev-report.md',
    maxTurns: 30,
    isSynthesis: true,
  },
];

/**
 * Ghostlight (First Reader) — 3 steps: 2 chapter batches + synthesis.
 *
 * The chapter split is dynamic — determined at runtime by word count
 * targeting ~50K words per batch. The `dynamic` flag tells the orchestrator
 * to inject chapter paths into the promptTemplate at runtime.
 */
export const GHOSTLIGHT_MULTI_CALL_STEPS: MultiCallStep[] = [
  {
    id: 'ghostlight-read-1',
    label: 'Read First Half',
    promptTemplate: `Read the first batch of manuscript chapters (listed below) as a first reader.

{{CHAPTER_LIST}}

**Instructions:**
1. Use the **Read** tool on each chapter file listed above, one at a time, in order.
2. After reading each chapter, note your real-time reaction (see tracker fields below).
3. After reading ALL chapters in this batch, use the **Write** tool to create the tracker file.

Track your real-time experience for each chapter:
- Engagement level (1–5)
- Emotional beat
- Clarity issues
- Pull quote
- Drift points
- Running questions

**IMPORTANT: You MUST use the Write tool to create \`source/.scratch/ghostlight-read-1.md\` before finishing.** Do not end without writing the file.

Do NOT open any \`notes.md\` file — a first reader never sees the author's notes.
Do NOT write the reader report yet — this is batch 1 of 2.`,
    scratchFile: 'source/.scratch/ghostlight-read-1.md',
    maxTurns: 15,
    isSynthesis: false,
    dynamic: true,
    thinkingBudgetOverride: 0,
    lightweightPrompt: true,
  },
  {
    id: 'ghostlight-read-2',
    label: 'Read Second Half',
    promptTemplate: `Read the second batch of manuscript chapters (listed below) as a first reader, continuing from where you left off.

{{CHAPTER_LIST}}

**Instructions:**
1. Use the **Read** tool on \`source/.scratch/ghostlight-read-1.md\` to recall your experience from the first batch — carry forward your running questions and engagement trajectory.
2. Use the **Read** tool on each chapter file listed above, one at a time, in order.
3. After reading ALL chapters in this batch, use the **Write** tool to create the tracker file.

Continue tracking for each chapter:
- Engagement level (1–5)
- Emotional beat
- Clarity issues
- Pull quote
- Drift points
- Running questions (noting which earlier questions got answered)

**IMPORTANT: You MUST use the Write tool to create \`source/.scratch/ghostlight-read-2.md\` before finishing.** Do not end without writing the file.

Do NOT open any \`notes.md\` file — a first reader never sees the author's notes.
Do NOT write the reader report yet — this is batch 2 of 2.`,
    scratchFile: 'source/.scratch/ghostlight-read-2.md',
    maxTurns: 15,
    isSynthesis: false,
    dynamic: true,
    thinkingBudgetOverride: 0,
    lightweightPrompt: true,
  },
  {
    id: 'ghostlight-synthesis',
    label: 'Synthesize Reader Report',
    promptTemplate: `Synthesize the final Reader Report from your reading experience.

**CRITICAL RULES — read carefully before doing anything:**
1. You have EXACTLY {{BATCH_COUNT}} files to read, plus at most one more: \`source/voice-profile.md\` (step 2 below). Do NOT read anything else — no chapters, no manuscript files, no notes, outline, story bible, or pitch.
2. After reading these files, write the report IMMEDIATELY. Do not re-read files.
3. If you are tempted to read a file not listed here, STOP and write the report instead.

**Step 1.** Read these {{BATCH_COUNT}} files (use the Read tool on each):
{{BATCH_TRACKER_FILES}}

Settle your reader verdict from these trackers before going further. Your experience is fixed now.

**Step 2.** If \`source/voice-profile.md\` is in the file manifest, read it. It is the author's stated intent. Use it only to check your experience against; do not let it change what you report you felt. If it does not exist, skip this step.

Then IMMEDIATELY write the final report to source/reader-report.md with:
- Chapter-by-chapter engagement map (merge all batches)
- Emotional arc of the read
- Running questions resolved and unresolved
- Prediction log
- Strongest and weakest moments
- Overall reader verdict
- Intent vs. experience (last section, short; only if the voice profile exists): intended tone and emotional temperature vs. what you actually experienced, each rated match / partial / mismatch, plus 2–4 specific notes on the biggest gaps. Write every section above it from the trackers alone.`,
    scratchFile: null,
    outputFile: 'source/reader-report.md',
    maxTurns: 15,
    isSynthesis: true,
  },
];

/**
 * Forge (Task Planner) — 2 steps: task list + session prompts.
 *
 * Forge reads diagnostic reports (dev-report, audit-report, reader-report)
 * and produces two output files. Splitting into two steps ensures each file
 * gets a dedicated call with verification — matching the same reliability
 * pattern as Sable, Lumen, and Ghostlight.
 *
 * Step 1: Read reports → write source/project-tasks.md
 * Step 2: Read task list → write source/revision-prompts.md
 */
export const FORGE_MULTI_CALL_STEPS: MultiCallStep[] = [
  {
    id: 'forge-task-list',
    label: 'Build Task List',
    promptTemplate: `Read the available diagnostic reports and produce the phased Revision Task List.

Read these files if they exist (use the Read tool):
- source/dev-report.md (Lumen's developmental assessment)
- source/audit-report.md (Sable's copy edit audit)
- source/reader-report.md (Ghostlight's reader report — for priority context)
- source/style-sheet.md (if present)

Also read for context:
- about.json
- source/voice-profile.md
- source/scene-outline.md
- source/story-bible.md

Enumerate all chapter directories under chapters/.

The app has already archived any earlier plan (as source/project-tasks-vN.md, source/revision-prompts-vN.md and source/session-handoffs-vN/). Do not rename, move or delete files yourself.

Produce the complete phased task list following your system prompt instructions:
- Phase 0: Author Decisions (blockers)
- Phase 1–6: Structural → Chapter-Level → Continuity → Mechanical → Reference Docs → Line Polish
- Deduplicate findings across reports
- Number tasks sequentially across all phases

Write the task list to source/project-tasks.md.

Do NOT write session prompts yet — that is the next step. Do NOT append the session map yet.`,
    scratchFile: null,
    outputFile: 'source/project-tasks.md',
    maxTurns: 15,
    isSynthesis: false,
  },
  {
    id: 'forge-session-prompts',
    label: 'Write Session Prompts',
    promptTemplate: `Read the task list you produced and write the Session Map + Session Prompts.

Read these files (use the Read tool):
- source/project-tasks.md (the task list you just wrote)
- source/dev-report.md (to inline diagnostic excerpts into prompts)
- source/audit-report.md (to inline diagnostic excerpts into prompts)
- source/scene-outline.md (for chapter structure context)

Enumerate all chapter directories under chapters/ to resolve real chapter paths.

Then:
1. Build the Session Map table and APPEND it to source/project-tasks.md under a ## Session Map heading. Include dependency columns (Produces, Required By) if any inter-session contracts exist.
2. Append the Post-Revision Checklist to source/project-tasks.md under a ## Post-Revision Checklist heading.
3. Create the source/session-handoffs/ directory if any sessions have inter-session dependencies.
4. Write all session prompts to source/revision-prompts.md — fully resolved with real chapter paths, inlined diagnostic context, and session contracts (## Save Output / ## Prior Session Context where needed).

Every chapter reference must use real slugs from chapters/. Every diagnostic excerpt must be inlined — no "see file X" placeholders.`,
    scratchFile: null,
    outputFile: 'source/revision-prompts.md',
    maxTurns: 20,
    isSynthesis: true,
  },
];

/**
 * Registry mapping agents to their multi-call step schemas.
 * Agents not in this map run as a single call (existing behavior).
 */
export const AGENT_MULTI_CALL_STEPS: Partial<Record<CreativeAgentName, MultiCallStep[]>> = {
  Sable: SABLE_MULTI_CALL_STEPS,
  Lumen: LUMEN_MULTI_CALL_STEPS,
  Ghostlight: GHOSTLIGHT_MULTI_CALL_STEPS,
  Forge: FORGE_MULTI_CALL_STEPS,
};

