import type { PassKind, PhaseType, PlanRun, Run, RunEventBody, RunLog } from '@domain/types';
import { PASS_TEMPLATES, PHASE_TYPES, PHASE_TYPE_ALIAS } from '@domain/constants';
import { currentRun, passId, runId } from './runLog';

/**
 * Plan operations on a folded run log (#87, PR 4): the plan as the spine
 * shows it, and the events that insert a pass.
 */

/** Runs that count when labels are numbered: proposed and declined ones aren't in the plan yet. */
const counts = (run: Run): boolean => run.state !== 'declined' && run.state !== 'proposed';

/** Every run of the current epoch with its numbered labels. Declined runs are left out. */
export function planView(log: RunLog): PlanRun[] {
  const counted = log.runs.filter(counts);
  const runsOfType = (type: PhaseType) => counted.filter((r) => r.type === type).length;

  // Passes of each kind, in order of first appearance.
  const passOrder = new Map<PassKind, string[]>();
  for (const run of counted) {
    const ids = passOrder.get(run.passKind) ?? [];
    if (!ids.includes(run.pass)) ids.push(run.pass);
    passOrder.set(run.passKind, ids);
  }

  const seen = new Map<PhaseType, number>();
  const view: PlanRun[] = [];
  for (const run of log.runs) {
    if (run.state === 'declined') continue;
    const def = PHASE_TYPES[run.type];

    let label = run.label ?? def.label;
    if (!run.label && counts(run)) {
      const n = (seen.get(run.type) ?? 0) + 1;
      seen.set(run.type, n);
      if (runsOfType(run.type) > 1) label = `${def.label} ${n}`;
    }

    const kindLabel = PASS_TEMPLATES[run.passKind].label;
    const ids = passOrder.get(run.passKind) ?? [];
    const passLabel = ids.length > 1 && ids.includes(run.pass) ? `${kindLabel} ${ids.indexOf(run.pass) + 1}` : kindLabel;

    view.push({
      id: run.id,
      type: run.type,
      label,
      agent: def.agent,
      state: run.state,
      origin: run.origin,
      pass: run.pass,
      passKind: run.passKind,
      passLabel,
      ...(run.legacyPhase ? { legacyPhase: run.legacyPhase } : {}),
      alias: run.legacyPhase ?? PHASE_TYPE_ALIAS[run.type] ?? null,
      ...(run.proposedBy ? { proposedBy: run.proposedBy } : {}),
      ...(run.reason ? { reason: run.reason } : {}),
    });
  }
  return view;
}

/**
 * Insert a pass of `kind` before the current run. Nothing before it changes.
 * A current run that had started goes back to planned (`deferred`) and the
 * pass's first run starts in its place, with `baseline` as its starting hashes.
 * With no current run (everything done) the pass goes at the end and its
 * first run starts.
 */
export async function addPassEvents(
  log: RunLog,
  kind: PassKind,
  baseline: (type: PhaseType) => Promise<Run['baseline']>,
): Promise<RunEventBody[]> {
  const types = PASS_TEMPLATES[kind].types;
  const current = currentRun(log);
  const at = current ? log.runs.indexOf(current) : log.runs.length;

  let after: string | null = at > 0 ? log.runs[at - 1].id : null;
  const pass = passId(log.maxPass + 1);
  const bodies: RunEventBody[] = [];
  types.forEach((type, i) => {
    const id = runId(log.maxRun + 1 + i);
    bodies.push({ e: 'planned', run: id, type, pass, passKind: kind, after, origin: 'author' });
    after = id;
  });

  if (!current || current.state === 'active') {
    if (current) bodies.push({ e: 'deferred', run: current.id });
    bodies.push({
      e: 'started',
      run: runId(log.maxRun + 1),
      baseline: (await baseline(types[0])) ?? null,
    });
  }
  return bodies;
}
