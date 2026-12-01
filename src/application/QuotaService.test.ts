import { describe, it, expect, vi } from 'vitest';
import { QuotaService } from './QuotaService';
import type { QuotaSnapshot } from '@domain/types';

const snap = (utilization: number, source: QuotaSnapshot['source'] = 'stream'): QuotaSnapshot => ({
  providerId: 'claude-cli',
  fiveHour: { utilization, resetsAt: null },
  isUsingOverage: false,
  capturedAt: 1,
  source,
});

describe('QuotaService', () => {
  it('starts empty and keeps the latest snapshot per provider', () => {
    const onChange = vi.fn();
    const svc = new QuotaService({ probe: async () => null }, onChange);
    expect(svc.getSnapshots()).toEqual([]);
    svc.record(snap(0.1));
    svc.record(snap(0.2));
    expect(svc.getSnapshots()).toHaveLength(1);
    expect(svc.getSnapshots()[0].fiveHour?.utilization).toBe(0.2);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('refresh records the probe result', async () => {
    const svc = new QuotaService({ probe: async () => snap(0.5, 'usage-probe') });
    const out = await svc.refresh();
    expect(out[0].source).toBe('usage-probe');
  });

  it('refresh keeps the old snapshot when the probe finds nothing', async () => {
    const svc = new QuotaService({ probe: async () => null });
    svc.record(snap(0.3));
    expect((await svc.refresh())[0].fiveHour?.utilization).toBe(0.3);
  });
});
