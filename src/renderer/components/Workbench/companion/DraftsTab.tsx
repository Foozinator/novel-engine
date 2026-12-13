import { useEffect, useState } from 'react';
import type { DraftChapterChange, DraftChapterDiff, DraftRef, DraftSummary } from '@domain/types';
import { useBookStore } from '../../../stores/bookStore';
import { useFileChangeStore } from '../../../stores/fileChangeStore';
import { DiffViewer } from '../../Files/DiffViewer';
import { Icon } from '../../common/Icon';

const BUTTON_CLASS =
  'rounded-md border border-ne-line bg-ne-bg2 px-2 py-1 text-[11px] text-ne-ink-dim transition-colors hover:border-ne-brass/50 hover:text-ne-ink disabled:opacity-50';

const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

function plural(n: number, word: string): string {
  return `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
}

function takenAt(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function changeNote(change: DraftChapterChange): string {
  if (change.change === 'added') return `New, ${plural(change.toWords, 'word')}`;
  if (change.change === 'removed') return `Removed, was ${plural(change.fromWords, 'word')}`;
  const delta = change.toWords - change.fromWords;
  if (delta === 0) return 'Changed';
  return `Changed, ${delta > 0 ? '+' : '−'}${plural(Math.abs(delta), 'word')}`;
}

/** One draft against the manuscript or a later draft, chapter by chapter. */
function DraftComparison({
  bookSlug,
  draft,
  drafts,
  revision,
  onBack,
}: {
  bookSlug: string;
  draft: number;
  drafts: DraftSummary[];
  revision: number;
  onBack: () => void;
}): React.ReactElement {
  const [to, setTo] = useState<DraftRef>('current');
  const [changes, setChanges] = useState<DraftChapterChange[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [diff, setDiff] = useState<DraftChapterDiff | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    window.novelEngine.drafts
      .compare(bookSlug, draft, to)
      .then((list) => {
        if (!cancelled) setChanges(list);
      })
      .catch((err) => {
        if (!cancelled) setError(message(err));
      });
    return () => {
      cancelled = true;
    };
  }, [bookSlug, draft, to, revision]);

  useEffect(() => {
    setDiff(null);
    if (!open) return;
    let cancelled = false;
    window.novelEngine.drafts
      .diff(bookSlug, draft, to, open)
      .then((result) => {
        if (!cancelled) setDiff(result);
      })
      .catch((err) => {
        if (!cancelled) setError(message(err));
      });
    return () => {
      cancelled = true;
    };
  }, [bookSlug, draft, to, open, revision]);

  const changed = changes?.filter((c) => c.change !== 'same') ?? [];
  const same = (changes?.length ?? 0) - changed.length;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-ne-line-soft px-3 py-2">
        <button onClick={onBack} title="All drafts" className={`flex items-center gap-1 ${BUTTON_CLASS}`}>
          <Icon name="chevronRight" size={10} strokeWidth={2} className="rotate-180" />
          Drafts
        </button>
        <span className="text-[11.5px] font-medium text-ne-ink">Draft {draft} compared with</span>
        <select
          aria-label="Compare with"
          value={String(to)}
          onChange={(e) => {
            setChanges(null);
            setTo(e.target.value === 'current' ? 'current' : Number(e.target.value));
          }}
          className="rounded-md border border-ne-line bg-ne-bg2 px-1.5 py-1 text-[11px] text-ne-ink"
        >
          <option value="current">the manuscript now</option>
          {drafts
            .filter((d) => d.draft > draft)
            .map((d) => (
              <option key={d.draft} value={d.draft}>
                Draft {d.draft}
              </option>
            ))}
        </select>
      </div>
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-4 py-3">
        {error && <div className="rounded bg-ne-sable/10 px-2 py-1 text-[11px] text-ne-sable">{error}</div>}
        {!error && changes === null && <div className="text-[11px] text-ne-ink-faint">Comparing…</div>}
        {changes !== null && changed.length === 0 && (
          <div className="text-[11px] text-ne-ink-faint">The chapters are the same.</div>
        )}
        {changed.map((change) => (
          <div key={change.slug}>
            <button
              onClick={() => setOpen(open === change.slug ? null : change.slug)}
              aria-expanded={open === change.slug}
              className="flex w-full items-baseline gap-2 rounded-md border border-ne-line bg-ne-bg1 px-2.5 py-1.5 text-left transition-colors hover:border-ne-brass/50"
            >
              <span className="min-w-0 flex-1 truncate text-[11.5px] font-medium text-ne-ink">{change.slug}</span>
              <span className="shrink-0 text-[10px] text-ne-ink-faint">{changeNote(change)}</span>
            </button>
            {open === change.slug && diff && <DiffViewer diff={diff} className="mt-1" />}
          </div>
        ))}
        {changed.length > 0 && same > 0 && (
          <div className="pt-1 text-[10px] text-ne-ink-faint">{plural(same, 'chapter')} unchanged.</div>
        )}
      </div>
    </div>
  );
}

/** What restoring a draft will do, shown before it is done. */
function RestoreConfirm({
  draft,
  changes,
  busy,
  onConfirm,
  onCancel,
}: {
  draft: number;
  changes: DraftChapterChange[];
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}): React.ReactElement {
  // Compared from the draft to now: "added" since the draft is what goes away.
  const removed = changes.filter((c) => c.change === 'added').map((c) => c.slug);
  const written = changes.filter((c) => c.change === 'changed' || c.change === 'removed').length;

  return (
    <div className="mt-2 rounded-md border border-ne-brass/35 bg-ne-bg2 p-2 text-[11px] text-ne-ink-dim">
      {written + removed.length === 0 ? (
        <p>The chapters already match Draft {draft}.</p>
      ) : (
        <>
          <p>
            Restore Draft {draft}? {plural(written, 'chapter')} will be written back. The current text is kept as a
            draft first.
          </p>
          {removed.length > 0 && (
            <p className="mt-1 text-ne-sable">
              {plural(removed.length, 'chapter')} not in Draft {draft} will be removed: {removed.join(', ')}
            </p>
          )}
        </>
      )}
      <div className="mt-2 flex gap-2">
        {written + removed.length > 0 && (
          <button onClick={onConfirm} disabled={busy} className={BUTTON_CLASS}>
            {busy ? 'Restoring…' : 'Restore'}
          </button>
        )}
        <button onClick={onCancel} disabled={busy} className={BUTTON_CLASS}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** The book's draft snapshots: compare them and restore one (#87). */
export function DraftsTab(): React.ReactElement {
  const activeSlug = useBookStore((s) => s.activeSlug);
  const revision = useFileChangeStore((s) => s.revision);
  const notifyChange = useFileChangeStore((s) => s.notifyChange);
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const [comparing, setComparing] = useState<number | null>(null);
  const [confirming, setConfirming] = useState<{ draft: number; changes: DraftChapterChange[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    // Another book's drafts must not stay on screen: their numbers mean nothing here.
    setDrafts([]);
    setComparing(null);
    setConfirming(null);
    setError(null);
    setDone(null);
  }, [activeSlug]);

  useEffect(() => {
    if (!activeSlug) return;
    let cancelled = false;
    window.novelEngine.drafts
      .list(activeSlug)
      .then((list) => {
        if (!cancelled) setDrafts(list);
      })
      .catch(() => {
        if (!cancelled) setDrafts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSlug, revision]);

  const askRestore = async (draft: number): Promise<void> => {
    setError(null);
    setDone(null);
    try {
      setConfirming({ draft, changes: await window.novelEngine.drafts.compare(activeSlug, draft, 'current') });
    } catch (err) {
      setError(message(err));
    }
  };

  const restore = async (draft: number): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const result = await window.novelEngine.drafts.restore(activeSlug, draft);
      setDone(
        `Draft ${draft} is restored.` +
          (result.savedAs !== null ? ` The text from before is Draft ${result.savedAs}.` : ''),
      );
      setConfirming(null);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
      notifyChange();
    }
  };

  if (comparing !== null) {
    return (
      <DraftComparison
        bookSlug={activeSlug}
        draft={comparing}
        drafts={drafts}
        revision={revision}
        onBack={() => setComparing(null)}
      />
    );
  }

  return (
    <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-4">
      {error && <div className="rounded bg-ne-sable/10 px-2 py-1 text-[11px] text-ne-sable">{error}</div>}
      {done && <div className="rounded bg-ne-lumen/10 px-2 py-1 text-[11px] text-ne-lumen">{done}</div>}
      {drafts.length === 0 && (
        <p className="pt-6 text-center text-sm text-ne-ink-faint">
          No drafts yet. A copy of the manuscript is saved when a revision or fix step starts, when you import a book,
          and before a restore.
        </p>
      )}
      {drafts.map((d) => (
        <div key={d.draft} className="rounded-md border border-ne-line bg-ne-bg1 px-2.5 py-2">
          <div className="flex items-baseline gap-2">
            <span className="text-[12px] font-semibold text-ne-ink">Draft {d.draft}</span>
            <span className="min-w-0 flex-1 truncate text-[11px] text-ne-ink-dim">{d.reason}</span>
          </div>
          <div className="mt-0.5 text-[10px] tabular-nums text-ne-ink-faint">
            {takenAt(d.takenAt)} · {plural(d.chapters, 'chapter')} · {plural(d.words, 'word')}
          </div>
          <div className="mt-1.5 flex gap-2">
            <button onClick={() => setComparing(d.draft)} className={BUTTON_CLASS}>
              Compare
            </button>
            <button onClick={() => void askRestore(d.draft)} disabled={busy} className={BUTTON_CLASS}>
              Restore
            </button>
          </div>
          {confirming?.draft === d.draft && (
            <RestoreConfirm
              draft={d.draft}
              changes={confirming.changes}
              busy={busy}
              onConfirm={() => void restore(d.draft)}
              onCancel={() => setConfirming(null)}
            />
          )}
        </div>
      ))}
    </div>
  );
}
