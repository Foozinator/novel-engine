import { describe, it, expect } from 'vitest';
import { describeQuota } from './quotaDisplay';
import type { QuotaSnapshot } from '@domain/types';

const NOW = 1_800_000_000_000;

const base = (over: Partial<QuotaSnapshot> = {}): QuotaSnapshot => ({
  providerId: 'claude-cli',
  fiveHour: { utilization: 0.3, resetsAt: NOW / 1000 + 3600 },
  sevenDay: { utilization: 0.29, resetsAt: NOW / 1000 + 86400 },
  isUsingOverage: false,
  capturedAt: NOW,
  source: 'stream',
  ...over,
});

describe('describeQuota', () => {
  it('is empty without a snapshot', () => {
    expect(describeQuota(undefined, NOW)).toEqual([]);
  });

  it('formats percentages', () => {
    const parts = describeQuota(base(), NOW);
    expect(parts.map((p) => `${p.label} ${p.text}`)).toEqual(['5h 30%', 'wk 29%']);
    expect(parts.every((p) => p.level === 'ok')).toBe(true);
  });

  it('goes amber at 75% and red at 90% or in overage', () => {
    const parts = describeQuota(base({
      fiveHour: { utilization: 0.8, resetsAt: NOW / 1000 + 10 },
      sevenDay: { utilization: 0.95, resetsAt: NOW / 1000 + 10 },
    }), NOW);
    expect(parts.map((p) => p.level)).toEqual(['warn', 'high']);
    expect(describeQuota(base({ isUsingOverage: true }), NOW)[0].level).toBe('high');
  });

  it('shows a window as reset once resetsAt has passed', () => {
    const parts = describeQuota(base({ fiveHour: { utilization: 0.9, resetsAt: NOW / 1000 - 1 } }), NOW);
    expect(parts[0]).toMatchObject({ label: '5h', text: 'reset', level: 'ok' });
  });

  it('judges probe windows (no resetsAt) by snapshot age', () => {
    const probe = base({ fiveHour: { utilization: 0.4, resetsAt: null, resetsLabel: 'Dec 1' }, capturedAt: NOW - 6 * 3600_000 });
    expect(describeQuota(probe, NOW)[0].text).toBe('reset');
    expect(describeQuota({ ...probe, capturedAt: NOW - 3600_000 }, NOW)[0].text).toBe('40%');
  });
});
