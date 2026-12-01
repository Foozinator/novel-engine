import { describe, it, expect, vi } from 'vitest';
import { QuotaService } from './QuotaService';
import type { QuotaSnapshot, QuotaWindow } from '@domain/types';

const win = (utilization: number, capturedAt = 1): QuotaWindow => ({ utilization, resetsAt: null, capturedAt });

const snap = (
  over: Partial<QuotaSnapshot> = {},
): QuotaSnapshot => ({
  providerId: 'claude-cli',
  fiveHour: win(0.1),
  isUsingOverage: false,
  capturedAt: 1,
  source: 'stream',
  ...over,
});

describe('QuotaService', () => {
  it('starts empty and keeps the latest snapshot per provider', () => {
    const onChange = vi.fn();
    const svc = new QuotaService({ probe: async () => null }, onChange);
    expect(svc.getSnapshots()).toEqual([]);
    svc.record(snap());
    svc.record(snap({ fiveHour: win(0.2) }));
    expect(svc.getSnapshots()).toHaveLength(1);
    expect(svc.getSnapshots()[0].fiveHour?.utilization).toBe(0.2);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('keeps a window the new snapshot lacks', () => {
    const svc = new QuotaService({ probe: async () => null });
    svc.record(snap({ fiveHour: win(0.1), sevenDay: win(0.7) }));
    svc.record(snap({ fiveHour: win(0.2), sevenDay: undefined }));
    const [s] = svc.getSnapshots();
    expect(s.fiveHour?.utilization).toBe(0.2);
    expect(s.sevenDay?.utilization).toBe(0.7);
  });

  it('keeps overage from a call when the probe reports none', async () => {
    const svc = new QuotaService({ probe: async () => snap({ source: 'usage-probe', isUsingOverage: false }) });
    svc.record(snap({ isUsingOverage: true }));
    expect((await svc.refresh())[0].isUsingOverage).toBe(true);
    svc.record(snap({ isUsingOverage: false }));
    expect(svc.getSnapshots()[0].isUsingOverage).toBe(false);
  });

  it('refresh records the probe result', async () => {
    const svc = new QuotaService({ probe: async () => snap({ source: 'usage-probe', fiveHour: win(0.5) }) });
    expect((await svc.refresh())[0].source).toBe('usage-probe');
  });

  it('refresh keeps the old snapshot when the probe finds nothing', async () => {
    const svc = new QuotaService({ probe: async () => null });
    svc.record(snap({ fiveHour: win(0.3) }));
    expect((await svc.refresh())[0].fiveHour?.utilization).toBe(0.3);
  });

  it('drops a probe result older than a snapshot recorded while it ran', async () => {
    let clock = 100;
    let svc!: QuotaService;
    const probe = { probe: async () => { svc.record(snap({ capturedAt: 150, fiveHour: win(0.3, 150) })); return snap({ source: 'usage-probe', fiveHour: win(0.25, 120) }); } };
    svc = new QuotaService(probe, () => {}, () => true, () => clock);
    await svc.refresh();
    expect(svc.getSnapshots()[0].fiveHour?.utilization).toBe(0.3);
    clock = 0;
  });

  it('does not probe when the gate says no', async () => {
    const probe = vi.fn(async () => snap());
    const svc = new QuotaService({ probe }, () => {}, () => false);
    await svc.refresh();
    expect(probe).not.toHaveBeenCalled();
  });
});
