import { useState } from 'react';
import { ADDABLE_PASS_KINDS, PASS_TEMPLATES } from '@domain/constants';
import type { PassKind, PlanRun } from '@domain/types';
import { Icon } from '../common/Icon';
import { usePipelineStore } from '../../stores/pipelineStore';
import type { SpineRow } from './spineRows';

/** A finished pass (or several of one kind in a row) as one line with a count. */
export function CollapsedPassRow({ row }: { row: Extract<SpineRow, { kind: 'collapsed' }> }): React.ReactElement {
  const name = row.count > 1 ? PASS_TEMPLATES[row.passKind].label : row.passLabel;
  return (
    <div
      className="relative flex w-full items-center gap-2.5 py-[5px] pl-[52px] pr-3.5 text-[11.5px] text-ne-ink-faint"
      title={row.labels.join(' · ')}
    >
      <span className="absolute bottom-0 left-[29px] top-0 w-[2px] bg-ne-brass/30" />
      <span className="absolute left-[25px] z-[1] grid h-[10px] w-[10px] place-items-center rounded-full bg-ne-brass/60 ring-[3px] ring-ne-bg1" />
      <span className="flex-1">{name}</span>
      {row.count > 1 && <span className="rounded-full bg-ne-bg3 px-1.5 text-[10px] tabular-nums">×{row.count}</span>}
    </div>
  );
}

/** A run an agent proposed: it waits for the author's Approve or Decline. */
export function ProposedRunRow({ run, slug }: { run: PlanRun; slug: string }): React.ReactElement {
  const { approveRun, declineRun } = usePipelineStore();
  const [error, setError] = useState<string | null>(null);

  const decide = (fn: typeof approveRun) => async () => {
    try {
      await fn(slug, run.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="relative my-0.5 ml-[44px] mr-3 rounded-[8px] border border-dashed border-ne-brass/40 bg-ne-bg2 p-2">
      <div className="text-[12px] font-medium text-ne-ink-dim">{run.label}</div>
      <div className="mt-0.5 text-[10.5px] text-ne-ink-faint">
        {run.proposedBy ? `${run.proposedBy} proposed this run` : 'Proposed run'}
        {run.reason ? ` — ${run.reason}` : ''}
      </div>
      {error && <div className="mt-1 text-[10px] text-ne-sable">{error}</div>}
      <div className="mt-1.5 flex gap-1.5">
        <button
          onClick={() => void decide(approveRun)()}
          className="flex-1 rounded-[6px] bg-ne-brass px-2 py-1 text-[11px] font-semibold text-ne-bg0 hover:brightness-110"
        >
          Approve
        </button>
        <button
          onClick={() => void decide(declineRun)()}
          className="flex-1 rounded-[6px] border border-ne-line px-2 py-1 text-[11px] text-ne-ink-dim hover:border-ne-brass/50"
        >
          Decline
        </button>
      </div>
    </div>
  );
}

/** The footer button: add a pass before the current run. */
export function AddPassMenu({ slug }: { slug: string }): React.ReactElement {
  const { addPass } = usePipelineStore();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async (kind: PassKind) => {
    setOpen(false);
    try {
      setError(null);
      await addPass(slug, kind);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="relative shrink-0 border-t border-ne-line-soft px-3 py-2">
      {error && <div className="mb-1.5 rounded bg-ne-sable/10 px-2 py-1 text-[10px] text-ne-sable">{error}</div>}
      {open && (
        <div role="menu" className="mb-1.5 rounded-[8px] border border-ne-line bg-ne-bg2 p-1">
          <div className="px-2 pb-1 pt-0.5 text-[10px] text-ne-ink-faint">Inserted before the current step</div>
          {ADDABLE_PASS_KINDS.map((kind) => (
            <button
              key={kind}
              role="menuitem"
              onClick={() => void add(kind)}
              className="block w-full rounded px-2 py-1 text-left text-[12px] text-ne-ink-dim hover:bg-ne-ink/5 hover:text-ne-ink"
            >
              {PASS_TEMPLATES[kind].label}
            </button>
          ))}
        </div>
      )}
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-center gap-1.5 rounded-[7px] border border-ne-line px-2.5 py-[6px] text-[11px] font-medium text-ne-ink-dim transition-colors hover:border-ne-brass/50 hover:text-ne-ink"
      >
        <Icon name="plus" size={11} strokeWidth={2.2} />
        Add a pass
      </button>
    </div>
  );
}
