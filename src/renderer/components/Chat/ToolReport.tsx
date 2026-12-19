import type { RunToolReport, SubagentRun, ToolFailure } from '@domain/types';
import { formatToolSummary, groupRefusals, hasToolProblems, repeatedlyRefusedTools } from '@domain/toolReport';

const OUTCOME_LABELS: Record<NonNullable<SubagentRun['outcome']>, string> = {
  completed: 'finished',
  failed: 'failed',
  'turn-limit': 'stopped at its turn limit',
};

/** The last three segments of a path; anything else unchanged. */
function shortTarget(target: string): string {
  const parts = target.split(/[\\/]/);
  return /^([A-Za-z]:|\/)/.test(target) && parts.length > 3 ? `…/${parts.slice(-3).join('/')}` : target;
}

function FailedCall({ failure }: { failure: ToolFailure }): React.ReactElement {
  return (
    <details>
      <summary className="cursor-pointer text-red-600 dark:text-red-400" title={failure.target}>
        ✗ {failure.toolName} failed
        {failure.target && <span className="ml-1 font-mono">{shortTarget(failure.target)}</span>}
      </summary>
      <pre className="mt-1 ml-3 whitespace-pre-wrap break-words font-mono text-zinc-600 dark:text-zinc-400">
        {failure.error ?? 'No error text was reported.'}
      </pre>
    </details>
  );
}

/**
 * What went wrong in a run: failed calls (error text one click away), refused
 * calls by tool and target, and each subagent with its own failures under it.
 */
export function ToolReport({ report }: { report: RunToolReport }): React.ReactElement | null {
  if (!hasToolProblems(report)) return null;

  const failed = report.failures.filter((f) => !f.refused);
  const subagentIds = new Set(report.subagents.map((s) => s.toolId));
  // An Agent call's own failure shows on its subagent line.
  const topLevel = failed.filter((f) => !subagentIds.has(f.toolId) && !subagentIds.has(f.parentToolId ?? ''));
  const refusals = groupRefusals(report);
  const gaps = repeatedlyRefusedTools(report);

  return (
    <div
      data-testid="tool-report"
      className="mt-2 space-y-1 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-100/50 dark:bg-zinc-900/50 px-3 py-2 text-xs text-zinc-600 dark:text-zinc-400"
    >
      {report.failures.length > 0 && (
        <div className="font-medium text-amber-700 dark:text-amber-400">⚠ {formatToolSummary(report)}</div>
      )}

      {topLevel.map((f) => (
        <FailedCall key={f.toolId} failure={f} />
      ))}

      {report.subagents.map((agent) => {
        const own = failed.find((f) => f.toolId === agent.toolId);
        const inside = report.failures.filter((f) => f.parentToolId === agent.toolId);
        const bad = inside.length > 0 || (agent.outcome !== undefined && agent.outcome !== 'completed');
        return (
          <div key={agent.toolId}>
            <div className={bad ? 'text-red-600 dark:text-red-400' : undefined}>
              Subagent{agent.label ? `: ${agent.label}` : ''} —{' '}
              {agent.outcome ? OUTCOME_LABELS[agent.outcome] : 'no result reported'}
              {inside.length > 0 && `, ${inside.length} call${inside.length === 1 ? '' : 's'} failed or refused inside`}
            </div>
            <div className="ml-4 space-y-1">
              {own?.error && <pre className="whitespace-pre-wrap break-words font-mono">{own.error}</pre>}
              {inside.filter((f) => !f.refused).map((f) => (
                <FailedCall key={f.toolId} failure={f} />
              ))}
              {inside.filter((f) => f.refused).map((f) => (
                <div key={f.toolId} title={f.target}>
                  Refused: {f.toolName}
                  {f.target && <span className="ml-1 font-mono">{shortTarget(f.target)}</span>}
                </div>
              ))}
            </div>
          </div>
        );
      })}

      {refusals.length > 0 && (
        <div>
          <div className="font-medium">Permission denials</div>
          {refusals.map((r) => (
            <div key={`${r.toolName}:${r.target ?? ''}`} title={r.target}>
              {r.toolName}
              {r.target && <span className="ml-1 font-mono">{shortTarget(r.target)}</span>}
              <span className="ml-1">×{r.count}</span>
            </div>
          ))}
          {gaps.map((g) => (
            <div key={g.toolName} className="text-amber-700 dark:text-amber-400">
              {g.toolName} was refused {g.count} times. This looks like an allowlist gap.
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
