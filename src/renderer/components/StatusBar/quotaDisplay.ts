import type { QuotaSnapshot, QuotaWindow } from '@domain/types';

export type QuotaLevel = 'ok' | 'warn' | 'high';

export type QuotaPart = {
  label: string;          // '5h' | 'wk'
  text: string;           // '30%' or 'reset'
  level: QuotaLevel;
  tooltip: string;
};

/**
 * A figure read from `/usage` text has no machine-readable reset time. The
 * idle probe re-reads it every 10 minutes, so one older than this means the
 * probe has stopped, and the figure is hidden rather than shown stale.
 */
const LABEL_ONLY_MAX_AGE_MS = 30 * 60 * 1000;

/** True once the window's reset time has passed, so the stored figure is stale. */
function isReset(window: QuotaWindow, now: number): boolean {
  return window.resetsAt !== null && window.resetsAt * 1000 <= now;
}

function levelFor(utilization: number, overage: boolean): QuotaLevel {
  if (overage || utilization >= 0.9) return 'high';
  if (utilization >= 0.75) return 'warn';
  return 'ok';
}

function describe(
  label: string,
  window: QuotaWindow | undefined,
  snapshot: QuotaSnapshot,
  now: number,
): QuotaPart | null {
  if (!window) return null;
  if (window.resetsAt === null && now - window.capturedAt > LABEL_ONLY_MAX_AGE_MS) return null;
  if (isReset(window, now)) {
    return { label, text: 'reset', level: 'ok', tooltip: 'This window has reset. The figure updates on the next call.' };
  }
  const percent = Math.round(window.utilization * 100);
  const resets = window.resetsAt !== null
    ? `Resets ${new Date(window.resetsAt * 1000).toLocaleString()}.`
    : window.resetsLabel ? `Resets ${window.resetsLabel}.` : '';
  const overage = snapshot.isUsingOverage ? ' Using extra usage.' : '';
  return {
    label,
    text: `${percent}%`,
    level: levelFor(window.utilization, snapshot.isUsingOverage),
    tooltip: `${resets}${overage}`.trim(),
  };
}

/** The status-bar parts for one provider's snapshot. Empty when it has no windows. */
export function describeQuota(snapshot: QuotaSnapshot | undefined, now: number = Date.now()): QuotaPart[] {
  if (!snapshot) return [];
  return [
    describe('5h', snapshot.fiveHour, snapshot, now),
    describe('wk', snapshot.sevenDay, snapshot, now),
  ].filter((p): p is QuotaPart => p !== null);
}
