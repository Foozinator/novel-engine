import type { RunToolReport, SubagentRun, ToolFailure, ToolUseInfo } from './types';

/** Tool names that start a subagent. The CLI renamed `Task` to `Agent` in 2.1.63. */
export const SUBAGENT_TOOL_NAMES: readonly string[] = ['Agent', 'Task'];

export const EMPTY_TOOL_REPORT: RunToolReport = { failures: [], subagents: [] };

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
 * the event changes nothing (a successful call that isn't a subagent).
 */
export function addToolToReport(report: RunToolReport, tool: ToolUseInfo): RunToolReport {
  let next = report;

  if (SUBAGENT_TOOL_NAMES.includes(tool.toolName)) {
    const run: SubagentRun = { toolId: tool.toolId, label: tool.label, outcome: tool.outcome };
    next = { ...next, subagents: upsert(next.subagents, run) };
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

/** True when the report has anything worth keeping with the message. */
export function hasToolReport(report: RunToolReport): boolean {
  return report.failures.length > 0 || report.subagents.length > 0;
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
