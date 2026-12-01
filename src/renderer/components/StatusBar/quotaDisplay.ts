import type { QuotaSnapshot, QuotaWindow } from '@domain/types';

export type QuotaLevel = 'ok' | 'warn' | 'high';

export type QuotaPart = {
  label: string;          // '5h' | 'wk'
  text: string;           // '30%' or 'reset'
  level: QuotaLevel;
  tooltip: string;
};

const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * True once the window's reset time has passed, so the stored figure is stale.
 * Windows with only a text reset label (idle probe) are judged by snapshot age.
 */
function isReset(window: QuotaWindow, capturedAt: number, windowMs: number, now: number): boolean {
  if (window.resetsAt !== null) return window.resetsAt * 1000 <= now;
  return now - capturedAt > windowMs;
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
  windowMs: number,
  now: number,
): QuotaPart | null {
  if (!window) return null;
  if (isReset(window, snapshot.capturedAt, windowMs, now)) {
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
    describe('5h', snapshot.fiveHour, snapshot, FIVE_HOURS_MS, now),
    describe('wk', snapshot.sevenDay, snapshot, SEVEN_DAYS_MS, now),
  ].filter((p): p is QuotaPart => p !== null);
}
