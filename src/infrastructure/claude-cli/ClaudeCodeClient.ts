import { spawn, type ChildProcess, type ChildProcessWithoutNullStreams } from 'child_process';
import { execFile } from 'child_process';
import { promisify } from 'util';
import path from 'node:path';
import os from 'node:os';
import { writeFile, mkdtemp, rm } from 'node:fs/promises';
import { nanoid } from 'nanoid';

import type { IClaudeClient, IModelProvider, IDatabaseService } from '@domain/interfaces';
import type { AppSettings, MessageRole, QuotaSnapshot, StreamEvent, ToolUseInfo, StreamUsage, ProviderCapability, ProviderId } from '@domain/types';
import { SUBAGENT_TOOL_NAMES } from '@domain/toolReport';
import { CHARS_PER_TOKEN, CLAUDE_CLI_AGENT_TOOLS, CLAUDE_CLI_PROVIDER_ID, buildClaudeCliAllowedTools, isSafePathSegment } from '@domain/constants';
import { StreamSessionTracker } from './StreamSessionTracker';
import { subagentOutcome, toolErrorText, toolTarget } from './toolResults';
import { parseRateLimitEvent } from './quota';
import { agentRunEnv, buildAgentSettings, resolveExecutable } from './agentRun';
import { startBookToolsServer, type BookToolsServer } from './bookToolsServer';

const execFileAsync = promisify(execFile);

const CLI_NOT_FOUND_MESSAGE =
  'Claude Code CLI not found. Install it from https://docs.anthropic.com/en/docs/claude-code';

/** Grace period (ms) between SIGTERM and SIGKILL on abort. */
const ABORT_KILL_GRACE_MS = 2000;

/**
 * Appended to every system prompt. --system-prompt-file replaces Claude
 * Code's own prompt, so without this the model doesn't learn that it has no
 * shell, and each attempt costs a turn.
 */
const NO_SHELL_NOTE = `## File Tools

There is no shell: no Bash, PowerShell or scripts. Use Read, Grep and Glob to inspect files, and Edit and Write to change them. Write creates parent folders, so never create a folder first, and there is no need to create empty ones.`;

/** Appended when the run has the book file tools. */
const BOOK_TOOLS_NOTE = `Three more tools work inside this book:
- \`mcp__book__move\` renames or moves a file or folder. Use it wherever you are told to rename or archive. Never copy and leave the original.
- \`mcp__book__trash\` removes a file or folder. The author can restore it.
- \`mcp__book__word_count\` counts words in files.`;

/** Appended when the run has no book, so no book file tools. */
const NO_BOOK_TOOLS_NOTE = 'You cannot rename or delete files in this conversation. If that is needed, tell the author.';

/**
 * Appended to every system prompt. Forge writes `@chapters/…` references into
 * revision prompts, and the CLI is told not to expand them (CLAUDE_CLI_AGENT_ENV).
 */
const FILE_REFERENCE_NOTE = `## File References

A path written as \`@path\` in a message (for example \`@chapters/01-arrival/draft.md\`) names a file relative to the book folder. Its content is not attached: Read the file before you work on it.`;

/** Appended when WebFetch is turned off in settings, so agents don't spend turns on it. */
const WEB_FETCH_OFF_NOTE = 'WebFetch is turned off in Settings. Use WebSearch for research; you cannot open web pages.';

/** Options for ClaudeCodeClient beyond the books directory. */
export type ClaudeCodeClientOptions = {
  /**
   * Absolute paths, besides the books directory, that Read/Write/Edit may
   * touch. A trailing `/**` covers a directory tree.
   */
  extraToolScopes?: string[];
  /**
   * Where the `trash` book tool puts things. Must be outside every agent file
   * scope. Omitted → agents get no book file tools.
   */
  trashDir?: string;
  /** Reads the WebFetch setting at each spawn. Omitted → WebFetch allowed. */
  loadSettings?: () => Promise<Pick<AppSettings, 'allowWebFetch'>>;
};

/** Shape of a CLI session ID (a UUID). Checked before passing one to --resume. */
const CLI_SESSION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True when `target` is `root` or inside it. Compares paths; links aren't resolved. */
function isWithinDir(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

export class ClaudeCodeClient implements IClaudeClient, IModelProvider {
  readonly providerId: ProviderId = CLAUDE_CLI_PROVIDER_ID;

  readonly reportsFileReads = true;
  readonly capabilities: ProviderCapability[] = [
    'text-completion',
    'tool-use',
    'thinking',
    'streaming',
  ];

  /** Cached availability result — CLI presence doesn't change during a session. */
  private _available: boolean | null = null;

  /** Active child processes keyed by conversationId for abort support. */
  private activeProcesses: Map<string, ChildProcess> = new Map();

  /** Maps conversationId → bookSlug for scoped idle checks. */
  private processBookMap: Map<string, string> = new Map();

  constructor(
    private booksDir: string,
    private db: IDatabaseService,
    private options: ClaudeCodeClientOptions = {},
  ) {}

  async isAvailable(): Promise<boolean> {
    if (this._available !== null) return this._available;
    try {
      await execFileAsync(resolveExecutable('claude'), ['--version']);
      this._available = true;
      return true;
    } catch {
      this._available = false;
      return false;
    }
  }

  /** Force re-check on next isAvailable() call (e.g. after user installs the CLI). */
  invalidateAvailabilityCache(): void {
    this._available = null;
  }

  hasActiveProcesses(): boolean {
    return this.activeProcesses.size > 0;
  }

  hasActiveProcessesForBook(bookSlug: string): boolean {
    for (const slug of this.processBookMap.values()) {
      if (slug === bookSlug) return true;
    }
    return false;
  }

  /**
   * Immediately kill the CLI child process for the given conversation.
   *
   * Sends SIGTERM first, then SIGKILL after a 2-second grace period if
   * the process hasn't exited. No-op if no process is active.
   */
  abortStream(conversationId: string): void {
    const child = this.activeProcesses.get(conversationId);
    if (!child) return;

    // Remove from map immediately to prevent double-abort
    this.activeProcesses.delete(conversationId);

    // Graceful termination first
    child.kill('SIGTERM');

    // Force kill after grace period if still running
    const forceKillTimer = setTimeout(() => {
      try {
        if (!child.killed) {
          child.kill('SIGKILL');
        }
      } catch {
        // Process already exited — ignore
      }
    }, ABORT_KILL_GRACE_MS);

    // Clear the timer if the process exits on its own
    child.once('close', () => {
      clearTimeout(forceKillTimer);
    });
  }

  async sendMessage(params: {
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
    resumeCliSessionId?: string;
    onEvent: (event: StreamEvent) => void;
  }): Promise<void> {
    const { model, systemPrompt, messages, bookSlug, workingDir } = params;

    // Use caller-provided sessionId or generate one
    const sessionId = params.sessionId || nanoid();
    const conversationId = params.conversationId ?? '';

    // Create tracker for this stream session
    const tracker = new StreamSessionTracker(sessionId);
    if (params.resumeCliSessionId) tracker.markResumedRun();

    // Track whether a 'done' event was emitted by processStreamEvent.
    // If the CLI exits with code 0 but no 'result' event was received
    // (e.g. the process was killed gracefully, ran out of turns, or the
    // output format omitted the result summary), we must emit a synthetic
    // 'done' so upstream consumers (ChatService, chatStore) properly
    // clean up activeStreams and reset isStreaming.
    let doneEmitted = false;

    // Wrap onEvent to persist emitted events in batches for reduced I/O pressure.
    // Non-critical events (deltas, status) are buffered and flushed periodically.
    // Critical events (done, error, callStart, filesChanged) trigger an immediate flush.
    let persistErrorLogged = false;

    const BATCH_FLUSH_INTERVAL_MS = 100;
    const BATCH_MAX_SIZE = 20;
    const CRITICAL_EVENT_TYPES = new Set(['done', 'error', 'callStart', 'filesChanged']);

    type EventRecord = { sessionId: string; conversationId: string; sequenceNumber: number; eventType: string; payload: string; timestamp: string };
    let eventBatch: EventRecord[] = [];
    let flushTimer: ReturnType<typeof setTimeout> | null = null;

    const flushBatch = () => {
      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      if (eventBatch.length === 0) return;
      const toFlush = eventBatch;
      eventBatch = [];
      try {
        this.db.persistStreamEventBatch(toFlush);
      } catch (err) {
        if (!persistErrorLogged) {
          console.error(`[ClaudeCodeClient] Stream event batch persistence failed (conversationId=${conversationId}):`, err);
          persistErrorLogged = true;
        }
      }
    };

    const wrappedOnEvent = (streamEvent: StreamEvent) => {
      if (streamEvent.type === 'done') {
        doneEmitted = true;
      }

      eventBatch.push({
        sessionId,
        conversationId,
        sequenceNumber: tracker.nextSequence(),
        eventType: streamEvent.type,
        payload: JSON.stringify(streamEvent),
        timestamp: new Date().toISOString(),
      });

      // Critical events flush immediately (done, error must be persisted NOW)
      if (CRITICAL_EVENT_TYPES.has(streamEvent.type) || eventBatch.length >= BATCH_MAX_SIZE) {
        flushBatch();
      } else if (!flushTimer) {
        flushTimer = setTimeout(flushBatch, BATCH_FLUSH_INTERVAL_MS);
      }

      // Forward ALL events to the caller immediately (no batching for UI)
      params.onEvent(streamEvent);
    };

    // Build conversation prompt from message history
    const conversationPrompt = this.buildConversationPrompt(messages);

    // Guard against runaway system prompts before writing them to disk.
    const MAX_SYSTEM_PROMPT_BYTES = 500_000;
    const promptBytes = Buffer.byteLength(systemPrompt, 'utf-8');
    if (promptBytes > MAX_SYSTEM_PROMPT_BYTES) {
      const message = `System prompt exceeds ${MAX_SYSTEM_PROMPT_BYTES / 1000}KB limit (actual: ${Math.round(promptBytes / 1000)}KB). Check the agent .md file for excessive content.`;
      params.onEvent({ type: 'error', message });
      return;
    }

    // The working directory comes from the book slug unless the caller gave
    // one. Refuse a slug that isn't a single folder name.
    if (!workingDir && bookSlug && !isSafePathSegment(bookSlug)) {
      params.onEvent({ type: 'error', message: `Invalid book slug: ${JSON.stringify(bookSlug)}` });
      return;
    }

    // Agents always run in the books folder or below. Relative paths, and the
    // CLI's idea of the project, follow the working directory.
    const cwd = workingDir || (bookSlug ? path.join(this.booksDir, bookSlug) : this.booksDir);
    if (!isWithinDir(this.booksDir, cwd)) {
      params.onEvent({ type: 'error', message: `Working directory is outside the books folder: ${cwd}` });
      return;
    }

    // WebFetch is a user setting (on by default). Read it per spawn so a
    // change in Settings applies to the next agent call.
    let webFetch = true;
    if (this.options.loadSettings) {
      try {
        webFetch = (await this.options.loadSettings()).allowWebFetch !== false;
      } catch {
        // Settings unreadable — keep the default.
      }
    }

    // The book tools are for runs on a named book. The Helper and Pitch Room
    // pass a working directory instead, and only read and write files.
    const hasBookTools = Boolean(this.options.trashDir && bookSlug && !workingDir);

    // Pass the system prompt via a temp file instead of argv.
    // Windows caps the entire CreateProcess command line at ~32,767 chars, so
    // large agent prompts (e.g. FORGE.md at ~42KB) would fail spawn() with
    // ENAMETOOLONG if passed as a --system-prompt argument. The CLI supports
    // --system-prompt-file, which sidesteps the argv limit on every platform.
    // The file goes in a fresh private directory (mkdtemp creates it 0700),
    // and the file itself is 0600.
    let systemPromptDir: string;
    let systemPromptFile: string;
    let settingsFile: string;
    let mcpConfigFile: string | undefined;
    let bookTools: BookToolsServer | undefined;
    let executable: string;
    try {
      executable = resolveExecutable('claude');
    } catch {
      params.onEvent({ type: 'error', message: CLI_NOT_FOUND_MESSAGE });
      return;
    }
    try {
      systemPromptDir = await mkdtemp(path.join(os.tmpdir(), 'novel-engine-sysprompt-'));
      systemPromptFile = path.join(systemPromptDir, 'system-prompt.md');
      const toolNotes = `${NO_SHELL_NOTE}\n\n${hasBookTools ? BOOK_TOOLS_NOTE : NO_BOOK_TOOLS_NOTE}`;
      const baseNotes = `${toolNotes}\n\n${FILE_REFERENCE_NOTE}`;
      const notes = webFetch ? baseNotes : `${baseNotes}\n\n${WEB_FETCH_OFF_NOTE}`;
      await writeFile(systemPromptFile, `${systemPrompt}\n\n${notes}`, { encoding: 'utf-8', mode: 0o600 });

      settingsFile = path.join(systemPromptDir, 'settings.json');
      await writeFile(settingsFile, JSON.stringify(buildAgentSettings(this.booksDir)), { encoding: 'utf-8', mode: 0o600 });

      if (hasBookTools) {
        bookTools = await startBookToolsServer({
          bookRoot: cwd,
          trashRoot: this.options.trashDir!,
          onMoved: (absPath) => tracker.touchFile(absPath),
        });
        mcpConfigFile = path.join(systemPromptDir, 'mcp.json');
        await writeFile(mcpConfigFile, JSON.stringify(bookTools.mcpConfig), { encoding: 'utf-8', mode: 0o600 });
      }
    } catch (err) {
      bookTools?.close();
      const message = `Failed to prepare the agent run (system prompt temp file, settings or book tools): ${err instanceof Error ? err.message : String(err)}`;
      params.onEvent({ type: 'error', message });
      return;
    }

    /** Closes the book tools and removes the run's temp directory (best effort) after the CLI exits. */
    const cleanupRun = () => {
      bookTools?.close();
      rm(systemPromptDir, { recursive: true, force: true }).catch(() => {
        // Best-effort: temp dir is cleaned by the OS eventually.
      });
    };

    const allowedTools = buildClaudeCliAllowedTools({
      scopes: [`${this.booksDir}/**`, ...(this.options.extraToolScopes ?? [])],
      webFetch,
      bookTools: hasBookTools,
    });

    const args = [
      '--print',
      '--output-format', 'stream-json',
      '--verbose',
      '--model', model,
      '--max-turns', String(params.maxTurns ?? 30),
      '--system-prompt-file', systemPromptFile,
      '--allowedTools', allowedTools,
      '--tools', [...CLAUDE_CLI_AGENT_TOOLS, ...(webFetch ? ['WebFetch'] : [])].join(','),
      // No user, project or local settings: their allow rules, env, hooks,
      // plugins and modes would widen what the agent can do. Managed settings
      // still apply, and so does --settings.
      '--setting-sources', '',
      '--settings', settingsFile,
      // Skills and slash commands can run shell commands of their own.
      '--disable-slash-commands',
      ...(mcpConfigFile ? ['--mcp-config', mcpConfigFile] : []),
      '--strict-mcp-config',
      '--add-dir', this.booksDir,
    ];

    // The Claude Code CLI uses --effort to control thinking depth.
    // When the caller requests extended thinking (thinkingBudget > 0),
    // we set --effort high to enable deep reasoning.
    if (params.thinkingBudget && params.thinkingBudget > 0) {
      args.push('--effort', 'high');
    }

    // Continue an earlier CLI session (auto-resume after max turns). The CLI
    // reloads that session's full transcript, tool results included, so the
    // model doesn't re-read files it already has. Only IDs the CLI itself
    // reported are accepted.
    if (params.resumeCliSessionId) {
      if (!CLI_SESSION_ID_PATTERN.test(params.resumeCliSessionId)) {
        params.onEvent({ type: 'error', message: `Invalid CLI session ID for resume: ${params.resumeCliSessionId}` });
        cleanupRun();
        return;
      }
      args.push('--resume', params.resumeCliSessionId);
    }

    console.log(`[ClaudeCodeClient] Spawning CLI: model=${model}, cwd=${cwd}, conversationId=${conversationId}, args=${args.length} items, systemPromptBytes=${promptBytes}`);

    return new Promise<void>((resolve, reject) => {
      let child: ChildProcessWithoutNullStreams;
      try {
        child = spawn(executable, args, {
          stdio: ['pipe', 'pipe', 'pipe'],
          env: agentRunEnv(systemPromptDir),
          cwd,
        });
      } catch (err) {
        cleanupRun();
        const message = err instanceof Error ? err.message : String(err);
        wrappedOnEvent({ type: 'error', message });
        reject(new Error(message));
        return;
      }

      console.log(`[ClaudeCodeClient] CLI spawned: pid=${child.pid ?? 'unknown'}, conversationId=${conversationId}`);

      // Track the child process for abort support
      if (conversationId) {
        this.activeProcesses.set(conversationId, child);
        if (bookSlug) {
          this.processBookMap.set(conversationId, bookSlug);
        }
      }

      let stdoutBuffer = '';
      let stderrBuffer = '';
      /** Non-JSON lines from stdout — captured for diagnostics on failure. */
      let stdoutDiagnostics: string[] = [];
      let settled = false;

      const settle = (fn: () => void) => {
        if (!settled) {
          settled = true;
          fn();
        }
      };

      child.on('error', (err: NodeJS.ErrnoException) => {
        cleanupRun();
        const message = err.code === 'ENOENT' ? CLI_NOT_FOUND_MESSAGE : err.message;
        wrappedOnEvent({ type: 'error', message });
        settle(() => reject(new Error(message)));
      });

      // Track expected stdin payload size for diagnostic logging
      const stdinBytes = Buffer.byteLength(conversationPrompt, 'utf-8');

      // Guard against EPIPE — the CLI process may exit before we finish writing
      // to stdin (e.g. invalid args, immediate crash). Without this handler the
      // error bubbles up as an uncaught exception and crashes the app.
      child.stdin.on('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'EPIPE' || err.code === 'ERR_STREAM_DESTROYED') {
          console.warn(
            `[ClaudeCodeClient] stdin ${err.code} — CLI process may have exited early ` +
            `(conversationId=${conversationId}, stdinBytes=${stdinBytes}, ` +
            `writableFinished=${child.stdin.writableFinished}, writableEnded=${child.stdin.writableEnded})`,
          );
          return;
        }
        const message = `CLI stdin error: ${err.message}`;
        wrappedOnEvent({ type: 'error', message });
        settle(() => reject(new Error(message)));
      });

      child.stdout.on('data', (chunk: Buffer) => {
        stdoutBuffer += chunk.toString();
        const lines = stdoutBuffer.split('\n');
        stdoutBuffer = lines.pop() || '';

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const event = JSON.parse(line);
            this.processStreamEvent(event, tracker, wrappedOnEvent);
          } catch {
            // Not valid JSON — save for diagnostics if the CLI fails
            if (line.trim()) {
              stdoutDiagnostics.push(line.trim());
            }
          }
        }
      });

      child.stderr.on('data', (chunk: Buffer) => {
        stderrBuffer += chunk.toString();
      });

      child.on('close', (code) => {
        cleanupRun();

        // Flush any buffered events before processing the close
        flushBatch();

        console.log(`[ClaudeCodeClient] CLI exited: pid=${child.pid ?? 'unknown'}, code=${code}, conversationId=${conversationId}`);

        // Remove from active processes map
        if (conversationId) {
          this.activeProcesses.delete(conversationId);
          this.processBookMap.delete(conversationId);
        }

        // Process any remaining data in the stdout buffer
        if (stdoutBuffer.trim()) {
          try {
            const event = JSON.parse(stdoutBuffer.trim());
            this.processStreamEvent(event, tracker, wrappedOnEvent);
          } catch {
            // Not valid JSON — capture for diagnostics on failure
            if (stdoutBuffer.trim()) {
              stdoutDiagnostics.push(stdoutBuffer.trim());
            }
          }
        }

        // Emit filesChanged using the tracker's file touch map
        const touchedPaths = Object.keys(tracker.getFileTouches());
        if (touchedPaths.length > 0) {
          wrappedOnEvent({ type: 'filesChanged', paths: touchedPaths });
        }

        if (code === 0) {
          // If the CLI exited cleanly but never sent a 'result' event
          // (which triggers the 'done' StreamEvent), emit a synthetic
          // 'done' so ChatService cleans up activeStreams and the
          // renderer resets isStreaming. Without this, the UI gets
          // stuck in a "streaming" state with the input disabled.
          if (!doneEmitted) {
            const fileTouches = tracker.getFileTouches();
            wrappedOnEvent({
              type: 'done',
              inputTokens: 0,
              outputTokens: 0,
              thinkingTokens: 0,
              filesTouched: fileTouches,
            });
          }
          settle(() => resolve());
        } else {
          // Build the most informative error message possible.
          // Priority: stderr > non-JSON stdout lines > generic fallback.
          const stderr = stderrBuffer.trim();
          const stdoutExtra = stdoutDiagnostics.join('\n').trim();
          let message: string;
          if (stderr) {
            message = stderr;
          } else if (stdoutExtra) {
            message = `Claude CLI exited with code ${code}: ${stdoutExtra}`;
          } else {
            message = `Claude CLI exited with code ${code} (no stderr/stdout diagnostics — ` +
              `pid=${child.pid ?? 'unknown'}, model=${model}, stdinBytes=${stdinBytes})`;
          }
          console.error(
            `[ClaudeCodeClient] CLI failed: code=${code}, pid=${child.pid ?? 'unknown'}, ` +
            `model=${model}, stdinBytes=${stdinBytes}, ` +
            `stderr=${stderr ? `"${stderr.slice(0, 500)}"` : '(empty)'}, ` +
            `stdoutDiagnostics=${stdoutExtra ? `"${stdoutExtra.slice(0, 500)}"` : '(none)'}`,
          );
          // The error-result branch of processStreamEvent already emitted a
          // richer `error` event for this failure — don't emit a second one.
          if (!tracker.getHasErrorResult()) {
            wrappedOnEvent({ type: 'error', message });
          }
          settle(() => reject(new Error(message)));
        }
      });

      // Write conversation prompt to stdin and close
      child.stdin.write(conversationPrompt);
      child.stdin.end();
    });
  }

  /**
   * Reconstruct conversation history as a single prompt string.
   * The last message is always the latest user message.
   */
  private buildConversationPrompt(messages: { role: MessageRole; content: string }[]): string {
    if (messages.length === 0) return '';
    if (messages.length === 1) {
      // Revision prompts and other book text can be the only message, and a
      // leading slash would make the CLI read it as a command.
      const { content } = messages[0];
      return content.trimStart().startsWith('/') ? `Human: ${content}` : content;
    }

    const parts: string[] = [];
    for (const msg of messages) {
      const roleLabel = msg.role === 'user' ? 'Human' : 'Assistant';
      parts.push(`${roleLabel}: ${msg.content}`);
    }
    return parts.join('\n\n');
  }

  /**
   * Extract a file path from a tool input object for Write/Read/Edit tools.
   */
  private extractFilePath(toolName: string, input: Record<string, unknown>): string | undefined {
    if (toolName === 'Write' || toolName === 'Read' || toolName === 'Edit') {
      return input.file_path as string | undefined;
    }
    return undefined;
  }

  /**
   * Process a parsed CLI stream-json event using the StreamSessionTracker.
   *
   * The Claude Code CLI (v2.1+) outputs high-level JSON events:
   *   - { type: "system", subtype: "init", ... }
   *   - { type: "assistant", message: { content: [...] }, ... }
   *   - { type: "user", message: { content: [{ type: "tool_result", ... }] }, ... }
   *   - { type: "result", result: "...", usage: {...}, ... }
   *
   * Each "assistant" event carries a complete message with one or more content
   * blocks (thinking, text, tool_use). We translate these into the StreamEvent
   * types that the renderer expects.
   */
  private quotaListener?: (snapshot: QuotaSnapshot) => void;

  /** Receives the quota snapshot from each `rate_limit_event` (subscription accounts only). */
  setQuotaListener(listener: (snapshot: QuotaSnapshot) => void): void {
    this.quotaListener = listener;
  }

  /** Reports `permission_denials` entries not already marked as refused. */
  private reportDenials(
    denials: unknown,
    tracker: StreamSessionTracker,
    onEvent: (event: StreamEvent) => void,
  ): void {
    if (!Array.isArray(denials)) return;
    for (const denial of denials as Array<Record<string, unknown> | null>) {
      const toolId = denial?.tool_use_id;
      const toolName = denial?.tool_name;
      if (typeof toolId !== 'string' || typeof toolName !== 'string' || tracker.isRefused(toolId)) continue;
      tracker.markRefused(toolId);
      const target = toolTarget(denial?.tool_input);
      onEvent({
        type: 'toolUse',
        tool: { toolName, toolId, status: 'error', refused: true, ...(target ? { target } : {}) },
      });
    }
  }

  private processStreamEvent(
    event: Record<string, unknown>,
    tracker: StreamSessionTracker,
    onEvent: (event: StreamEvent) => void,
  ): void {
    const eventType = event.type as string;

    // === rate_limit_event — quota windows; not part of the chat stream ===
    if (eventType === 'rate_limit_event') {
      const snapshot = parseRateLimitEvent(event);
      if (snapshot) this.quotaListener?.(snapshot);
      return;
    }

    // === result — final summary with token usage ===
    if (eventType === 'result') {
      // Listed on success and failure alike. Normally each was already marked
      // as it happened; this catches any that weren't.
      this.reportDenials(event.permission_denials, tracker, onEvent);

      // The CLI emits a `result` event even on failure (subtype
      // "error_max_turns" / "error_during_execution", is_error: true) and then
      // exits non-zero. Treating those as success previously emitted a `done`
      // event, which triggered ChatService's post-stream extraction and
      // auto-saved partial narration into pipeline output files.
      const subtype = event.subtype as string | undefined;
      const isErrorResult =
        event.is_error === true || (subtype !== undefined && subtype !== 'success');
      if (isErrorResult) {
        tracker.markErrorResult();
        const errorResultText = typeof event.result === 'string' ? event.result.trim() : '';
        // A result can carry subtype "success" with is_error: true (e.g. an API
        // 400 such as "this CLI version does not support the model"). Showing
        // "(success)" in a failure label reads as nonsense, so only include
        // the subtype when it actually names an error kind.
        const label = subtype && subtype !== 'success'
          ? `Claude CLI run failed (${subtype})`
          : 'Claude CLI run failed';
        const message = errorResultText ? `${label}: ${errorResultText}` : label;
        console.error(
          `[ClaudeCodeClient] Error result event: subtype=${subtype ?? '(none)'}, ` +
          `is_error=${event.is_error === true}`,
        );
        const isMaxTurns = subtype === 'error_max_turns';
        onEvent({
          type: 'error',
          message,
          isMaxTurns,
          // The exhausted attempt still used tokens; the auto-resume wrapper counts them.
          ...(isMaxTurns ? { usage: extractResultUsage(event, tracker) } : {}),
        });
        return;
      }

      // Fallback: if no textDelta events were received, emit the full result text
      const resultText = event.result as string | undefined;
      if (resultText && !tracker.getHasEmittedText()) {
        onEvent({ type: 'blockStart', blockType: 'text' });
        onEvent({ type: 'textDelta', text: resultText });
        onEvent({ type: 'blockEnd', blockType: 'text' });
      }


      // Infer final stage
      const stageChange = tracker.inferStage('result');
      if (stageChange) {
        onEvent({ type: 'progressStage', stage: stageChange });
      }

      const resolvedModel = tracker.getResolvedModel();
      onEvent({
        type: 'done',
        ...extractResultUsage(event, tracker),
        filesTouched: tracker.getFileTouches(),
        ...(resolvedModel ? { model: resolvedModel } : {}),
      });
      return;
    }

    // === assistant — contains content blocks (thinking, text, tool_use) ===
    if (eventType === 'assistant') {
      const message = event.message as Record<string, unknown> | undefined;
      if (!message) return;

      const contentBlocks = message.content as Array<Record<string, unknown>> | undefined;
      if (!contentBlocks || !Array.isArray(contentBlocks)) return;

      // Set on messages from inside a subagent: the Agent call's tool_use id.
      const parentToolId = typeof event.parent_tool_use_id === 'string' ? event.parent_tool_use_id : undefined;

      for (const block of contentBlocks) {
        const blockType = block.type as string | undefined;
        if (!blockType) continue;

        // A subagent's thinking and text are its own; only its tool calls are shown.
        if (parentToolId && blockType !== 'tool_use') continue;

        if (blockType === 'thinking') {
          const thinking = block.thinking as string ?? '';
          if (!thinking) continue;

          // Emit thinking block as a complete unit
          tracker.setCurrentBlockType('thinking');
          onEvent({ type: 'blockStart', blockType: 'thinking' });

          // Infer thinking progress stage
          const stageChange = tracker.inferStage('blockStart');
          if (stageChange) {
            onEvent({ type: 'progressStage', stage: stageChange });
          }

          tracker.appendThinkingBuffer(thinking);
          onEvent({ type: 'thinkingDelta', text: thinking });
          onEvent({ type: 'blockEnd', blockType: 'thinking' });

          // Extract thinking summary
          const summary = tracker.extractThinkingSummary();
          if (summary) {
            onEvent({ type: 'thinkingSummary', summary });
          }
          tracker.resetThinkingBuffer();
          tracker.setCurrentBlockType(null);
          continue;
        }

        if (blockType === 'text') {
          const text = block.text as string ?? '';
          if (!text) continue;

          // Emit text block as a complete unit.
          // When the agent loop produces multiple assistant turns (interleaved
          // with tool_use / tool_result), each turn's text arrives as a
          // separate textDelta. Insert a paragraph break between turns so the
          // accumulated response doesn't smash sentences together.
          const needsSeparator = tracker.getHasEmittedText();
          tracker.setCurrentBlockType('text');
          tracker.markTextEmitted();
          onEvent({ type: 'blockStart', blockType: 'text' });
          if (needsSeparator) {
            onEvent({ type: 'textDelta', text: '\n\n' });
          }
          onEvent({ type: 'textDelta', text });
          onEvent({ type: 'blockEnd', blockType: 'text' });
          tracker.setCurrentBlockType(null);
          continue;
        }

        if (blockType === 'tool_use') {
          const toolName = block.name as string ?? 'unknown';
          const toolId = block.id as string ?? '';
          const input = block.input as Record<string, unknown> ?? {};
          const filePath = this.extractFilePath(toolName, input);

          // Register tool meta (keyed by tool_use_id) so the tool_result can
          // recover the name and input file path even with parallel tool calls
          // or missing tool_use_result metadata.
          const target = toolTarget(input);
          const label = SUBAGENT_TOOL_NAMES.includes(toolName) && typeof input.description === 'string'
            ? input.description
            : undefined;
          const context = {
            ...(target ? { target } : {}),
            ...(label ? { label } : {}),
            ...(parentToolId ? { parentToolId } : {}),
          };
          tracker.registerTool(toolId, toolName, filePath, context);

          // Start tool timestamp
          tracker.startTool(toolId);

          // Emit tool started event
          onEvent({
            type: 'toolUse',
            tool: { toolName, toolId, filePath, status: 'started', ...context },
          });

          // Infer progress stage from tool use
          const stageChange = tracker.inferStage('toolUse', toolName, filePath);
          if (stageChange) {
            onEvent({ type: 'progressStage', stage: stageChange });
          }

          // Track the current tool for matching with the tool_result
          tracker.setCurrentToolName(toolName);
          tracker.setCurrentToolId(toolId);
          continue;
        }
      }

      return;
    }

    // === user — contains tool_result blocks (agent loop feedback) ===
    if (eventType === 'user') {
      const message = event.message as Record<string, unknown> | undefined;
      if (!message) return;

      const contentBlocks = message.content as Array<Record<string, unknown>> | undefined;
      if (!contentBlocks || !Array.isArray(contentBlocks)) return;

      for (const block of contentBlocks) {
        const blockType = block.type as string | undefined;
        if (blockType !== 'tool_result') continue;

        const toolUseId = block.tool_use_id as string ?? tracker.getCurrentToolId();
        const registered = tracker.resolveTool(toolUseId);
        const currentToolName = registered?.toolName ?? tracker.getCurrentToolName();

        // Prefer result metadata path; fall back to the path captured from tool input
        const toolResultMeta = event.tool_use_result as Record<string, unknown> | undefined;
        const fileMeta = toolResultMeta?.file as Record<string, unknown> | undefined;
        const filePath = (fileMeta?.filePath as string | undefined) ?? registered?.filePath;

        // Track files written by Write or Edit tools. Touch on RESULT (not at
        // tool start) and skip errored results so a rejected/failed tool call
        // is never counted as a written file.
        const isErrorResult = block.is_error === true;
        if (!isErrorResult && filePath && (currentToolName === 'Write' || currentToolName === 'Edit')) {
          tracker.touchFile(filePath);
        }

        const isSubagent = SUBAGENT_TOOL_NAMES.includes(currentToolName);
        const subagent = isSubagent ? subagentOutcome(isErrorResult, block.content, toolResultMeta) : {};
        // A subagent that ran out of turns returns a normal result.
        const failed = isErrorResult || subagent.outcome === 'failed' || subagent.outcome === 'turn-limit';
        const error = failed ? subagent.note ?? toolErrorText(block.content) : undefined;

        const toolInfo: ToolUseInfo = {
          toolName: currentToolName,
          toolId: toolUseId,
          filePath,
          status: failed ? 'error' : 'complete',
          ...(registered?.target ? { target: registered.target } : {}),
          ...(registered?.label ? { label: registered.label } : {}),
          ...(registered?.parentToolId ? { parentToolId: registered.parentToolId } : {}),
          ...(subagent.outcome ? { outcome: subagent.outcome } : {}),
          ...(error ? { error } : {}),
          ...(tracker.isRefused(toolUseId) ? { refused: true } : {}),
        };

        // Emit tool complete event
        onEvent({ type: 'toolUse', tool: toolInfo });

        // End tool timestamp and emit duration
        const timestamped = tracker.endTool(toolInfo);
        onEvent({ type: 'toolDuration', tool: timestamped });

        // Infer updated stage after tool completion
        const stageChange = tracker.inferStage('toolUse', currentToolName, filePath);
        if (stageChange) {
          onEvent({ type: 'progressStage', stage: stageChange });
        }

        // Clear tool state
        tracker.setCurrentToolName('');
        tracker.setCurrentToolId('');
      }

      return;
    }

    // === system — CLI initialization info (useful for diagnostics) ===
    if (eventType === 'system') {
      // Arrives before the refused call's tool_result.
      if (event.subtype === 'permission_denied' && typeof event.tool_use_id === 'string') {
        tracker.markRefused(event.tool_use_id);
        return;
      }

      // The init event names the concrete model an alias resolved to
      // (`opus` → `claude-opus-5-5`). Report it once so the UI can show it and
      // usage can be priced against it.
      const model = event.model;
      if (event.subtype === 'init' && typeof model === 'string' && model && !tracker.getResolvedModel()) {
        tracker.setResolvedModel(model);
        onEvent({ type: 'modelResolved', model });
      }
      // The init event also carries the CLI's session ID, which the
      // auto-resume wrapper needs to continue this session with --resume.
      const cliSessionId = event.session_id;
      if (event.subtype === 'init' && typeof cliSessionId === 'string' && CLI_SESSION_ID_PATTERN.test(cliSessionId)) {
        onEvent({ type: 'cliSession', sessionId: cliSessionId });
      }
      return;
    }

    // === Fallback for raw API streaming events (content_block_*) ===
    // Some CLI versions or configurations may emit raw streaming events.
    // Handle them for backward compatibility.

    if (eventType === 'content_block_start') {
      const contentBlock = event.content_block as Record<string, unknown> | undefined;
      const cbType = contentBlock?.type as string | undefined;

      if (cbType === 'tool_use') {
        const toolName = contentBlock?.name as string ?? 'unknown';
        const toolId = contentBlock?.id as string ?? '';
        tracker.setCurrentBlockType('tool_use');
        tracker.setCurrentToolName(toolName);
        tracker.setCurrentToolId(toolId);
        tracker.setToolInputBuffer('');
        tracker.startTool(toolId);
        onEvent({ type: 'toolUse', tool: { toolName, toolId, status: 'started' } });
        return;
      }

      if (cbType === 'tool_result') {
        tracker.setCurrentBlockType('tool_result');
        return;
      }

      const streamBlockType = cbType === 'thinking' ? 'thinking' as const : 'text' as const;
      tracker.setCurrentBlockType(streamBlockType);

      // Insert paragraph break between agent-loop text turns (same fix as the
      // high-level assistant event path above).
      if (streamBlockType === 'text' && tracker.getHasEmittedText()) {
        onEvent({ type: 'textDelta', text: '\n\n' });
      }
      if (streamBlockType === 'text') {
        tracker.markTextEmitted();
      }

      onEvent({ type: 'blockStart', blockType: streamBlockType });

      if (streamBlockType === 'thinking') {
        const stageChange = tracker.inferStage('blockStart');
        if (stageChange) {
          onEvent({ type: 'progressStage', stage: stageChange });
        }
      }
      return;
    }

    if (eventType === 'content_block_delta') {
      const delta = event.delta as Record<string, unknown> | undefined;
      if (!delta) return;
      const deltaType = delta.type as string | undefined;

      if (deltaType === 'input_json_delta') {
        tracker.appendToolInput(delta.partial_json as string ?? '');
        return;
      }
      if (deltaType === 'thinking_delta' || deltaType === 'thinking') {
        const text = (delta.thinking as string) ?? '';
        tracker.appendThinkingBuffer(text);
        onEvent({ type: 'thinkingDelta', text });
        return;
      }
      if (deltaType === 'text_delta' || deltaType === 'text') {
        const text = (delta.text as string) ?? '';
        tracker.markTextEmitted();
        onEvent({ type: 'textDelta', text });
        return;
      }
      return;
    }

    if (eventType === 'content_block_stop') {
      const currentBlockType = tracker.getCurrentBlockType();

      if (currentBlockType === 'tool_use') {
        const currentToolName = tracker.getCurrentToolName();
        const currentToolId = tracker.getCurrentToolId();
        const toolInputBuffer = tracker.getToolInputBuffer();

        let filePath: string | undefined;
        try {
          const input = JSON.parse(toolInputBuffer) as Record<string, unknown>;
          filePath = this.extractFilePath(currentToolName, input);
        } catch {
          // Incomplete JSON — ignore
        }

        if (filePath && (currentToolName === 'Write' || currentToolName === 'Edit')) {
          tracker.touchFile(filePath);
        }

        const toolInfo = { toolName: currentToolName, toolId: currentToolId, filePath, status: 'complete' as const };
        onEvent({ type: 'toolUse', tool: toolInfo });
        const timestamped = tracker.endTool(toolInfo);
        onEvent({ type: 'toolDuration', tool: timestamped });

        const stageChange = tracker.inferStage('toolUse', currentToolName, filePath);
        if (stageChange) {
          onEvent({ type: 'progressStage', stage: stageChange });
        }

        tracker.setToolInputBuffer('');
        tracker.setCurrentBlockType(null);
        tracker.setCurrentToolName('');
        tracker.setCurrentToolId('');
        return;
      }

      if (currentBlockType === 'tool_result') {
        tracker.setCurrentBlockType(null);
        return;
      }

      const blockType = currentBlockType || 'text';
      onEvent({ type: 'blockEnd', blockType });

      if (currentBlockType === 'thinking') {
        const summary = tracker.extractThinkingSummary();
        if (summary) {
          onEvent({ type: 'thinkingSummary', summary });
        }
        tracker.resetThinkingBuffer();
      }

      tracker.setCurrentBlockType(null);
      return;
    }
  }
}

/**
 * Token usage from a CLI result event (success or error). `input_tokens` is
 * uncached input only; cache reads/writes are reported separately and make
 * up most of the input on a Claude Code run. Thinking tokens are estimated
 * from the streamed thinking text.
 */
function extractResultUsage(
  resultEvent: Record<string, unknown>,
  tracker: StreamSessionTracker,
): StreamUsage {
  const usage = resultEvent.usage as Record<string, unknown> | undefined;
  const costUsd = extractRunCostUsd(resultEvent, tracker.isResumedRun());
  return {
    inputTokens: numberOrZero(usage?.input_tokens),
    outputTokens: numberOrZero(usage?.output_tokens),
    thinkingTokens: Math.ceil(tracker.getThinkingBuffer().length / CHARS_PER_TOKEN),
    cacheReadTokens: numberOrZero(usage?.cache_read_input_tokens),
    cacheWriteTokens: numberOrZero(usage?.cache_creation_input_tokens),
    ...(costUsd !== undefined ? { costUsd } : {}),
  };
}

function numberOrZero(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/**
 * Cost of this CLI run, as priced by the CLI itself.
 *
 * `total_cost_usd` and `modelUsage` are cumulative for the CLI session, so on
 * a `--resume` run they include the earlier runs' cost. The per-run figure is
 * the sum of `model_usage_since_last_result[*].costUSD`. When a CLI omits that
 * field, `total_cost_usd` is used for fresh runs only; a resumed run then
 * reports no cost and is estimated from MODEL_PRICING instead.
 */
export function extractRunCostUsd(
  resultEvent: Record<string, unknown>,
  isResumedRun: boolean,
): number | undefined {
  const sinceLast = resultEvent.model_usage_since_last_result;
  if (sinceLast && typeof sinceLast === 'object') {
    let total = 0;
    let found = false;
    for (const entry of Object.values(sinceLast as Record<string, unknown>)) {
      const cost = (entry as Record<string, unknown> | null)?.costUSD;
      if (typeof cost === 'number' && Number.isFinite(cost)) {
        total += cost;
        found = true;
      }
    }
    if (found) return total;
  }
  if (isResumedRun) return undefined;
  const total = resultEvent.total_cost_usd;
  return typeof total === 'number' && Number.isFinite(total) ? total : undefined;
}
