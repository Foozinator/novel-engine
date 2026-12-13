import { describe, expect, it } from 'vitest';
import type { PipelinePhase, PipelinePhaseId, PlanRun, RunState } from '@domain/types';
import { currentPlanRun, stageRows } from './spineRows';

const phase = (id: PipelinePhaseId, status: PipelinePhase['status']): PipelinePhase => ({
  id,
  label: id,
  agent: null,
  status,
  description: '',
});

function run(id: string, state: RunState, extra: Partial<PlanRun> = {}): PlanRun {
  return {
    id,
    type: 'read',
    label: 'Read',
    agent: 'Ghostlight',
    state,
    origin: 'template',
    pass: 'p1',
    passKind: 'assess',
    passLabel: 'Assess',
    alias: 'first-read',
    ...extra,
  };
}

describe('stageRows', () => {
  const phases = [phase('first-read', 'complete'), phase('first-assessment', 'active')];

  it('shows a legacy row with the state its run has in the plan', () => {
    // The projection calls first-read active (an added pass reuses its row); the plan says it's done.
    const rows = stageRows(
      ['first-read', 'first-assessment'],
      [phase('first-read', 'active'), phase('first-assessment', 'locked')],
      [run('r1', 'done', { legacyPhase: 'first-read' }), run('r2', 'planned', { legacyPhase: 'first-assessment', alias: 'first-assessment' })],
    );
    expect(rows.map((r) => (r.kind === 'phase' ? r.phase.status : r.kind))).toEqual(['complete', 'locked']);
  });

  it('puts an added run after the legacy run it follows and takes its status from the alias row', () => {
    const plan = [
      run('r1', 'done', { legacyPhase: 'first-read' }),
      run('r2', 'active', { pass: 'p2', passKind: 'read', passLabel: 'Read', label: 'Read 2' }),
      run('r3', 'planned', { legacyPhase: 'first-assessment', alias: 'first-assessment' }),
    ];
    const rows = stageRows(
      ['first-read', 'first-assessment'],
      [phase('first-read', 'pending-completion'), phase('first-assessment', 'locked')],
      plan,
    );
    expect(rows.map((r) => r.kind)).toEqual(['phase', 'added', 'phase']);
    expect(rows[1]).toMatchObject({ phase: { id: 'first-read', label: 'Read 2', status: 'pending-completion' } });
    expect(currentPlanRun(plan)?.id).toBe('r2');
  });

  it('collapses finished passes of one kind into a row with a count', () => {
    const plan = [
      run('r1', 'done', { legacyPhase: 'first-read' }),
      run('r2', 'done', { pass: 'p2', passKind: 'read', passLabel: 'Read 1', label: 'Read 2' }),
      run('r3', 'skipped', { pass: 'p3', passKind: 'read', passLabel: 'Read 2', label: 'Read 3' }),
      run('r4', 'planned', { legacyPhase: 'first-assessment', alias: 'first-assessment' }),
    ];
    const rows = stageRows(['first-read', 'first-assessment'], phases, plan);
    expect(rows.map((r) => r.kind)).toEqual(['phase', 'collapsed', 'phase']);
    expect(rows[1]).toMatchObject({ kind: 'collapsed', count: 2, labels: ['Read 2', 'Read 3'] });
  });

  it('leaves a half-finished pass expanded and shows proposed runs apart', () => {
    const plan = [
      run('r1', 'done', { legacyPhase: 'first-read' }),
      run('r2', 'done', { pass: 'p2', passKind: 'revision', passLabel: 'Revision pass', label: 'Read 2' }),
      run('r3', 'active', { pass: 'p2', passKind: 'revision', passLabel: 'Revision pass', type: 'assessment', label: 'Assessment', alias: 'first-assessment' }),
      run('r4', 'proposed', { pass: 'p3', origin: 'agent', proposedBy: 'Lumen' }),
      run('r5', 'planned', { legacyPhase: 'first-assessment', alias: 'first-assessment' }),
    ];
    const rows = stageRows(['first-read', 'first-assessment'], phases, plan);
    expect(rows.map((r) => r.kind)).toEqual(['phase', 'added', 'added', 'proposed', 'phase']);
  });

  it('with no plan, shows the legacy rows as they are', () => {
    const rows = stageRows(['first-read', 'first-assessment'], phases, []);
    expect(rows.map((r) => (r.kind === 'phase' ? r.phase.status : r.kind))).toEqual(['complete', 'active']);
  });
});
