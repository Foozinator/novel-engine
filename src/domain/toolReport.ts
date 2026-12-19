import type { FileAccess, FileAccessKind, FileUse, RunToolReport, StreamEvent, SubagentRun, ToolFailure, ToolUseInfo } from './types';

/** Tool names that start a subagent. The CLI renamed `Task` to `Agent` in 2.1.63. */
export const SUBAGENT_TOOL_NAMES: readonly string[] = ['Agent', 'Task'];

export const EMPTY_TOOL_REPORT: RunToolReport = { failures: [], subagents: [] };

const FILE_TOOL_KINDS: Partial<Record<string, FileAccessKind>> = { Read: 'read', Write: 'write', Edit: 'write' };

function upsert<T extends { toolId: string }>(list: T[], entry: T): T[] {
  const index = list.findIndex((item) => item.toolId === entry.toolId);
  if (index === -1) return [...list, entry];
  const next = [...list];
  // Later events add detail; an absent field never erases an earlier one.
  const defined = Object.fromEntries(Object.entries(entry).filter(([, v]) => v !== undefined));
  next[index] = { ...next[index], ...defined };
  return next;
}

/**
 * Folds one `toolUse` event into a run's report. Returns the same object when
 * the event changes nothing (a successful call that uses no file and isn't a subagent).
 */
export function addToolToReport(report: RunToolReport, tool: ToolUseInfo): RunToolReport {
  let next = report;

  if (SUBAGENT_TOOL_NAMES.includes(tool.toolName)) {
    const run: SubagentRun = { toolId: tool.toolId, label: tool.label, outcome: tool.outcome };
    next = { ...next, subagents: upsert(next.subagents, run) };
  }

  const kind = FILE_TOOL_KINDS[tool.toolName];
  const path = tool.displayPath ?? tool.filePath;
  if (kind && path && tool.status === 'complete') {
    next = { ...next, files: upsert(next.files ?? [], { toolId: tool.toolId, kind, path }) };
  } else if (tool.status === 'error' && next.files?.some((f) => f.toolId === tool.toolId)) {
    next = { ...next, files: next.files.filter((f) => f.toolId !== tool.toolId) };
  }

  if (tool.status === 'error') {
    const failure: ToolFailure = {
      toolId: tool.toolId,
      toolName: tool.toolName,
      target: tool.target ?? tool.filePath,
      error: tool.error,
      refused: tool.refused === true,
      parentToolId: tool.parentToolId,
    };
    next = { ...next, failures: upsert(next.failures, failure) };
  }

  return next;
}

/** Adds the files the app put in the prompt itself. Paths are book-relative. */
export function addSuppliedFiles(report: RunToolReport, paths: readonly string[]): RunToolReport {
  let files: FileAccess[] = report.files ?? [];
  for (const path of paths) files = upsert(files, { toolId: `supplied:${path}`, kind: 'supplied', path });
  return paths.length > 0 ? { ...report, files } : report;
}

/** Folds any stream event into a run's report; events that say nothing about tools change nothing. */
export function addEventToReport(report: RunToolReport, event: StreamEvent): RunToolReport {
  switch (event.type) {
    case 'toolUse':
      return addToolToReport(report, event.tool);
    case 'filesSupplied':
      return addSuppliedFiles(report, event.paths);
    case 'readsUnreported':
      return report.readsUnreported ? report : { ...report, readsUnreported: true };
    default:
      return report;
  }
}

/** True when the run had failed or refused calls, or started subagents. */
export function hasToolProblems(report: RunToolReport): boolean {
  return report.failures.length > 0 || report.subagents.length > 0;
}

/** True when the report has anything worth keeping with the message. */
export function hasToolReport(report: RunToolReport): boolean {
  return hasToolProblems(report) || (report.files?.length ?? 0) > 0 || report.readsUnreported === true;
}

/** The files a run read (or was supplied) and wrote, each listed once, in path order. */
export function summarizeFiles(report: RunToolReport): { read: FileUse[]; written: FileUse[] } {
  const read = new Map<string, FileUse>();
  const written = new Map<string, FileUse>();
  for (const { kind, path } of report.files ?? []) {
    const group = kind === 'write' ? written : read;
    const use = group.get(path) ?? { path, count: 0, supplied: false };
    if (kind === 'supplied') use.supplied = true;
    else use.count += 1;
    group.set(path, use);
  }
  const sorted = (group: Map<string, FileUse>): FileUse[] =>
    [...group.values()].sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
  return { read: sorted(read), written: sorted(written) };
}

/**
 * Shortens a tool's file path for the author: relative to the run's working
 * folder or book, else `books/...` for another book, else relative to the data
 * folder (`series/...`, `author-profile.md`). Other paths stay as they are.
 */
export function toDisplayPath(
  filePath: string,
  roots: { booksDir: string; dataDir: string; bookSlug?: string; workingDir?: string },
): string {
  const slashed = (p: string): string => p.replace(/\\/g, '/').replace(/\/+$/, '');
  const target = slashed(filePath).replace(/^(\.\/)+/, '');
  // Windows paths are case-insensitive.
  const fold = (p: string): string => (/^[A-Za-z]:/.test(p) ? p.toLowerCase() : p);
  const within = (root: string): string | null => {
    const prefix = `${slashed(root)}/`;
    return fold(target).startsWith(fold(prefix)) ? target.slice(prefix.length) : null;
  };

  const booksDir = slashed(roots.booksDir);
  const runRoot = roots.workingDir ?? (roots.bookSlug ? `${booksDir}/${roots.bookSlug}` : undefined);
  const inRun = runRoot ? within(runRoot) : null;
  if (inRun !== null) return inRun;
  const inBooks = within(booksDir);
  if (inBooks !== null) return `books/${inBooks}`;
  return within(roots.dataDir) ?? target;
}

export function countToolProblems(report: RunToolReport): { failed: number; refused: number } {
  const refused = report.failures.filter((f) => f.refused).length;
  return { failed: report.failures.length - refused, refused };
}

export function formatToolSummary(report: RunToolReport): string {
  const { failed, refused } = countToolProblems(report);
  return `${failed} tool call${failed === 1 ? '' : 's'} failed, ${refused} refused.`;
}

/** Refused calls grouped by tool and target. */
export function groupRefusals(report: RunToolReport): { toolName: string; target?: string; count: number }[] {
  const groups = new Map<string, { toolName: string; target?: string; count: number }>();
  for (const f of report.failures) {
    if (!f.refused) continue;
    const key = JSON.stringify([f.toolName, f.target ?? '']);
    const group = groups.get(key);
    if (group) group.count += 1;
    else groups.set(key, { toolName: f.toolName, target: f.target, count: 1 });
  }
  return [...groups.values()];
}

/** Tools refused more than once: the sign of a missing permission rule. */
export function repeatedlyRefusedTools(report: RunToolReport): { toolName: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const f of report.failures) {
    if (f.refused) counts.set(f.toolName, (counts.get(f.toolName) ?? 0) + 1);
  }
  return [...counts].filter(([, count]) => count > 1).map(([toolName, count]) => ({ toolName, count }));
}
