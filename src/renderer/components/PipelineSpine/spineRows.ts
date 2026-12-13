import { PHASE_TYPES } from '@domain/constants';
import type { PassKind, PipelinePhase, PipelinePhaseId, PlanRun } from '@domain/types';

/**
 * What the spine shows (#87, PR 4): the 15 legacy rows, each with the state
 * its run has in the plan, and the runs of added passes between them.
 * Repeats collapse: finished passes of one kind in a row become a single
 * row with a count.
 */
export type SpineRow =
  | { kind: 'phase'; phase: PipelinePhase; run: PlanRun | null }
  | { kind: 'added'; phase: PipelinePhase; run: PlanRun }
  | { kind: 'proposed'; run: PlanRun }
  | { kind: 'collapsed'; key: string; passKind: PassKind; passLabel: string; count: number; labels: string[] };

const finished = (run: PlanRun): boolean => run.state === 'done' || run.state === 'skipped';

/** The run the pipeline is on: the active one, else the first planned. */
export function currentPlanRun(plan: PlanRun[]): PlanRun | null {
  return plan.find((r) => r.state === 'active') ?? plan.find((r) => r.state === 'planned') ?? null;
}

/** A legacy row's status, from its run's place in the plan. */
function legacyStatus(phase: PipelinePhase, run: PlanRun | null): PipelinePhase['status'] {
  if (!run) return phase.status;
  if (finished(run)) return 'complete';
  if (run.state === 'active') {
    return phase.status === 'active' || phase.status === 'pending-completion' ? phase.status : 'active';
  }
  return 'locked';
}

function addedPhase(run: PlanRun, phases: Map<PipelinePhaseId, PipelinePhase>): PipelinePhase {
  const alias = run.alias ? phases.get(run.alias) : undefined;
  let status: PipelinePhase['status'] = 'locked';
  if (finished(run)) status = 'complete';
  else if (run.state === 'active') {
    status = alias && (alias.status === 'active' || alias.status === 'pending-completion') ? alias.status : 'active';
  }
  return {
    id: run.alias ?? 'second-assessment',
    label: run.label,
    agent: run.agent,
    status,
    description: `${run.passLabel} · ${PHASE_TYPES[run.type].label}`,
  };
}

/**
 * Rows for the legacy phases `ids` (one stage), each followed by the added
 * runs that come after it in the plan. Runs before the first legacy row
 * lead the first stage (`leading`).
 */
export function stageRows(
  ids: PipelinePhaseId[],
  phases: PipelinePhase[],
  plan: PlanRun[],
  leading = false,
): SpineRow[] {
  const byId = new Map(phases.map((p) => [p.id, p]));

  // Added runs keyed by the legacy run they follow ('' before the first).
  const after = new Map<string, PlanRun[]>();
  let anchor = '';
  for (const run of plan) {
    if (run.legacyPhase) anchor = run.legacyPhase;
    else after.set(anchor, [...(after.get(anchor) ?? []), run]);
  }

  const rows: SpineRow[] = [];
  if (leading) rows.push(...addedRows(after.get('') ?? [], byId, plan));
  for (const id of ids) {
    const phase = byId.get(id);
    if (!phase) continue;
    const run = plan.find((r) => r.legacyPhase === id) ?? null;
    rows.push({ kind: 'phase', phase: { ...phase, status: legacyStatus(phase, run) }, run });
    rows.push(...addedRows(after.get(id) ?? [], byId, plan));
  }
  return rows;
}

function addedRows(runs: PlanRun[], phases: Map<PipelinePhaseId, PipelinePhase>, plan: PlanRun[]): SpineRow[] {
  const rows: SpineRow[] = [];
  for (const run of runs) {
    if (run.state === 'proposed') {
      rows.push({ kind: 'proposed', run });
      continue;
    }
    const passDone = plan.filter((r) => r.pass === run.pass).every(finished);
    if (!passDone) {
      rows.push({ kind: 'added', phase: addedPhase(run, phases), run });
      continue;
    }
    // A finished pass: one row per pass, merged with the finished pass of the same kind before it.
    const last = rows[rows.length - 1];
    if (last?.kind === 'collapsed' && last.key.startsWith(`${run.passKind}:`)) {
      if (!last.labels.includes(run.label)) last.labels.push(run.label);
      if (!last.key.split(':').includes(run.pass)) {
        last.key += `:${run.pass}`;
        last.count += 1;
      }
    } else {
      rows.push({
        kind: 'collapsed',
        key: `${run.passKind}:${run.pass}`,
        passKind: run.passKind,
        passLabel: run.passLabel,
        count: 1,
        labels: [run.label],
      });
    }
  }
  return rows;
}
