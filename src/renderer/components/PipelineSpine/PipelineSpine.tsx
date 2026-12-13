import { useEffect, useState } from 'react';
import type { PipelinePhase, PlanRun } from '@domain/types';
import { useBookStore } from '../../stores/bookStore';
import { usePipelineStore } from '../../stores/pipelineStore';
import { useWorkspaceStore } from '../../stores/workspaceStore';
import { useViewStore } from '../../stores/viewStore';
import { useResizeHandle } from '../../hooks/useResizeHandle';
import { ResizeHandle } from '../Layout/ResizeHandle';
import { Icon } from '../common/Icon';
import { PhaseDot, PhaseNode } from './PhaseNode';
import { STAGES } from './stages';
import { usePhaseAction } from './usePhaseAction';
import { AddPassMenu, CollapsedPassRow, ProposedRunRow } from './PassRows';
import { currentPlanRun, stageRows, type SpineRow } from './spineRows';
import { coverUrl } from '../../utils/assetUrl';

const SPINE_DEFAULT = 282;
const SPINE_MIN = 220;
const SPINE_MAX = 420;
const SPINE_COLLAPSED = 44;
const COLLAPSED_KEY = 'novel-engine:pipeline-spine-collapsed';

function loadCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === 'true';
  } catch {
    return false;
  }
}

function persistCollapsed(value: boolean): void {
  try {
    localStorage.setItem(COLLAPSED_KEY, String(value));
  } catch {
    // localStorage might be unavailable
  }
}

function CollapseToggle({
  collapsed,
  onToggle,
}: {
  collapsed: boolean;
  onToggle: () => void;
}): React.ReactElement {
  const label = collapsed ? 'Expand pipeline' : 'Collapse pipeline';
  return (
    <button
      onClick={onToggle}
      aria-label={label}
      aria-expanded={!collapsed}
      title={label}
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-ne-line bg-ne-bg1 text-ne-ink-faint transition-colors hover:border-ne-brass/50 hover:text-ne-brass-hi"
    >
      <Icon name="chevronRight" size={11} strokeWidth={2} className={collapsed ? '' : 'rotate-180'} />
    </button>
  );
}

const PRIMARY_BTN_CLASS =
  'flex w-full items-center justify-center gap-2 rounded-[7px] bg-gradient-to-b from-ne-brass-hi to-ne-brass px-2.5 py-[7px] text-xs font-semibold text-ne-bg0 transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50';

const SECONDARY_BTN_CLASS =
  'flex w-full items-center justify-center gap-2 rounded-[7px] border border-ne-line px-2.5 py-[6px] text-[11px] font-medium text-ne-ink-dim transition-colors hover:border-ne-brass/50 hover:text-ne-ink';

/**
 * Action card under the pipeline's current phase — renders the shared
 * usePhaseAction state (same triggers as PipelineTracker), spine-skinned.
 */
function CurrentPhaseCard({
  phase,
  activeSlug,
  addedRun = null,
}: {
  phase: PipelinePhase;
  activeSlug: string;
  /** Set when the current run is an added pass. */
  addedRun?: PlanRun | null;
}): React.ReactElement {
  const action = usePhaseAction(phase, activeSlug, addedRun);

  return (
    <div className="mx-3 mb-1 ml-[44px] mt-0.5 rounded-[10px] border border-ne-brass/35 bg-ne-bg2 p-2.5">
      {action.error && (
        <div className="mb-2 rounded bg-ne-sable/10 px-2 py-1 text-[10px] text-ne-sable">
          {action.error}
        </div>
      )}
      {action.micro && (
        <div className="mb-2 flex justify-between gap-2 text-[10.5px] text-ne-ink-dim">
          <span className="truncate">{action.micro.label}</span>
          <b className="shrink-0 font-semibold text-ne-brass-hi">{action.micro.value}</b>
        </div>
      )}
      {action.micro?.detail && (
        <div className="mb-2 text-[10px] leading-snug text-ne-ink-dim" data-testid="micro-detail">
          {action.micro.detail}
        </div>
      )}
      {action.primary && (
        <button className={PRIMARY_BTN_CLASS} onClick={action.primary.onClick} disabled={action.busy}>
          {action.primary.icon && <Icon name={action.primary.icon} size={11} strokeWidth={2.4} />}
          {action.busy ? 'Building…' : action.primary.label}
        </button>
      )}

      {/* Pending revision-queue phases keep queue access alongside the gate */}
      {action.isPending && action.isRevisionQueuePhase && (
        <button className={`${SECONDARY_BTN_CLASS} mt-1.5`} onClick={action.openRevisionQueue}>
          Open Revision Queue
        </button>
      )}

      {/* Auto Draft may still be finishing while first-draft awaits confirmation */}
      {action.isPending && action.isFirstDraft && action.autoDraftRunning && (
        <button className={`${SECONDARY_BTN_CLASS} mt-1.5`} onClick={action.stopAutoDraft}>
          {action.confirming === 'stop' ? 'Confirm stop?' : 'Stop Auto Draft'}
        </button>
      )}

      {/* Revision's dedicated gate: archive reports + advance to Second Read */}
      {phase.id === 'revision' && (
        <button
          className={`${SECONDARY_BTN_CLASS} mt-1.5 ${
            action.confirming === 'complete-revision' ? 'border-ne-lumen/60 text-ne-lumen' : ''
          }`}
          onClick={action.completeRevisionAction}
          title="Archive revision reports and advance the pipeline to Second Read"
        >
          {action.confirming === 'complete-revision' ? 'Confirm complete?' : 'Complete Revision'}
        </button>
      )}
    </div>
  );
}

/**
 * The Workspace's left panel: book header + the pipeline as navigation.
 * Replaces Dashboard's PipelineCard and the right-dock PipelineTracker
 * (both stay mounted until SESSION-14).
 *
 * Collapses to a narrow rail of phase nodes (persisted). The rail keeps
 * selection and the current-phase marker; the phase's actions stay in
 * the workbench header.
 */
export function PipelineSpine(): React.ReactElement {
  const { phases, plan } = usePipelineStore();
  const { activeSlug, books, totalWordCount } = useBookStore();
  const { selectedPhaseId, selectPhase } = useWorkspaceStore();
  const [coverError, setCoverError] = useState(false);
  const [collapsed, setCollapsed] = useState(loadCollapsed);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      persistCollapsed(!prev);
      return !prev;
    });
  };

  const { width, isDragging, onMouseDown, resetWidth } = useResizeHandle({
    direction: 'left', // handle on right edge: dragging right = wider
    initialWidth: SPINE_DEFAULT,
    minWidth: SPINE_MIN,
    maxWidth: SPINE_MAX,
    storageKey: 'novel-engine:pipeline-spine-width',
  });

  useEffect(() => {
    setCoverError(false);
  }, [activeSlug]);

  const book = books.find((b) => b.slug === activeSlug) ?? null;

  // Overall progress. With a plan, every run counts (added passes too); proposed ones don't until approved.
  const planned = plan.filter((r) => r.state !== 'proposed');
  const total = plan.length > 0 ? planned.length : phases.length;
  const completed =
    plan.length > 0
      ? planned.filter((r) => r.state === 'done' || r.state === 'skipped').length
      : phases.filter((p) => p.status === 'complete').length;
  const isComplete = total > 0 && completed === total;
  const phaseNumber = isComplete ? total : completed + 1;
  const current = currentPlanRun(plan);
  const currentAdded = current && !current.legacyPhase ? current : null;
  const currentPhaseId = plan.length > 0 ? null : (phases.find((p) => p.status === 'active' || p.status === 'pending-completion')?.id ?? null);

  const stages = STAGES.map((stage, i) => ({
    label: stage.label,
    rows: stageRows(stage.phaseIds, phases, plan, i === 0),
  }));

  /** The added pass's current run owns its alias row's selection; the legacy row doesn't. */
  const isRowSelected = (row: Extract<SpineRow, { kind: 'phase' | 'added' }>): boolean => {
    if (selectedPhaseId !== row.phase.id) return false;
    return row.kind === 'added' ? currentAdded?.id === row.run.id : currentAdded?.alias !== row.phase.id;
  };
  const isRowCurrent = (row: Extract<SpineRow, { kind: 'phase' | 'added' }>): boolean =>
    plan.length > 0 ? row.run !== null && current?.id === row.run.id : currentPhaseId === row.phase.id;

  const onSelectPhase = (phase: PipelinePhase) => {
    if (phase.id === 'query-agents') {
      useViewStore.getState().navigate('query-manager');
    } else {
      selectPhase(phase.id);
    }
  };

  if (collapsed) {
    return (
      <div
        data-tour="pipeline-spine"
        className="flex h-full shrink-0 flex-col items-center border-r border-ne-line bg-ne-bg1"
        style={{ width: SPINE_COLLAPSED }}
      >
        <div className="flex shrink-0 justify-center pb-2 pt-4">
          <CollapseToggle collapsed onToggle={toggleCollapsed} />
        </div>
        <div className="min-h-0 w-full flex-1 overflow-y-auto pb-4">
          {stages.map((stage) => (
            <div key={stage.label} className="pt-2.5" title={stage.label}>
              {stage.rows.map((row) =>
                row.kind === 'phase' || row.kind === 'added' ? (
                  <PhaseDot
                    key={row.kind === 'added' ? row.run.id : row.phase.id}
                    phase={row.phase}
                    isSelected={isRowSelected(row)}
                    onSelect={() => onSelectPhase(row.phase)}
                  />
                ) : null,
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      data-tour="pipeline-spine"
      className="relative flex h-full shrink-0 flex-col border-r border-ne-line bg-ne-bg1"
      style={{ width }}
    >
      {/* Book header */}
      <div className="relative shrink-0 border-b border-ne-line-soft px-4 pb-3.5 pt-4">
        <div className="absolute right-3 top-3">
          <CollapseToggle collapsed={false} onToggle={toggleCollapsed} />
        </div>
        {book ? (
          <>
            <div className="flex items-center gap-3 pr-7">
              {coverError ? (
                <div className="flex h-[57px] w-[38px] shrink-0 items-center justify-center rounded border border-ne-line bg-ne-bg2 text-ne-ink-faint">
                  <Icon name="manuscript" size={16} />
                </div>
              ) : (
                <img
                  src={coverUrl(book.slug)}
                  alt=""
                  className="h-[57px] w-[38px] shrink-0 rounded border border-ne-line object-cover shadow-md"
                  onError={() => setCoverError(true)}
                />
              )}
              <div className="min-w-0">
                <div className="truncate font-ne-serif text-base font-medium text-ne-ink">
                  {book.title}
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <span className="rounded-full border border-ne-brass/30 bg-ne-brass-dim px-2 py-px text-[10px] font-semibold uppercase tracking-wide text-ne-brass-hi">
                    {book.status}
                  </span>
                  <span className="text-[11px] tabular-nums text-ne-ink-faint">
                    {totalWordCount.toLocaleString()} w
                  </span>
                </div>
              </div>
            </div>
            <div className="mt-3">
              <div className="mb-1.5 flex justify-between text-[10.5px] text-ne-ink-faint">
                <span>Pipeline</span>
                <span>{total > 0 ? `Phase ${phaseNumber} of ${total}` : '—'}</span>
              </div>
              <div className="h-[3px] overflow-hidden rounded-full bg-ne-bg3">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: total > 0 ? `${(completed / total) * 100}%` : '0%',
                    background: isComplete
                      ? 'var(--ne-lumen)'
                      : 'linear-gradient(90deg, var(--ne-brass), var(--ne-brass-hi))',
                  }}
                />
              </div>
            </div>
          </>
        ) : (
          <div className="text-xs text-ne-ink-faint">No book selected</div>
        )}
      </div>

      {/* Spine */}
      <div className="min-h-0 flex-1 overflow-y-auto pb-4 pt-2.5">
        {phases.length === 0 ? (
          <div className="px-4 py-3 text-xs text-ne-ink-faint">No pipeline yet</div>
        ) : (
          stages.map((stage) => (
            <div key={stage.label}>
              <div className="pb-1.5 pl-[52px] pr-4 pt-3.5 text-[9.5px] font-bold tracking-[.14em] text-ne-ink-faint">
                {stage.label}
              </div>
              {stage.rows.map((row) => {
                if (row.kind === 'collapsed') return <CollapsedPassRow key={row.key} row={row} />;
                if (row.kind === 'proposed') {
                  return activeSlug ? <ProposedRunRow key={row.run.id} run={row.run} slug={activeSlug} /> : null;
                }
                return (
                  <div key={row.kind === 'added' ? row.run.id : row.phase.id}>
                    <PhaseNode
                      phase={row.phase}
                      isSelected={isRowSelected(row)}
                      onSelect={() => onSelectPhase(row.phase)}
                    />
                    {isRowCurrent(row) && activeSlug && (
                      <CurrentPhaseCard
                        phase={row.phase}
                        activeSlug={activeSlug}
                        addedRun={row.kind === 'added' ? row.run : null}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>

      {plan.length > 0 && activeSlug && <AddPassMenu slug={activeSlug} />}

      {/* Right-edge drag handle */}
      <ResizeHandle
        side="right"
        isDragging={isDragging}
        onMouseDown={onMouseDown}
        onDoubleClick={resetWidth}
      />
    </div>
  );
}
