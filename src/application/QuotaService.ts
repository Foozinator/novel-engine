import type { IQuotaProbe, IQuotaService } from '@domain/interfaces';
import type { QuotaSnapshot } from '@domain/types';

/**
 * Keeps the latest quota snapshot per provider (fork issue #51). Figures come
 * from the provider's own calls and from the idle probe. Nothing is persisted:
 * a stale figure is worse than none, so the display starts empty each launch
 * until the first refresh.
 */
export class QuotaService implements IQuotaService {
  private snapshots = new Map<string, QuotaSnapshot>();

  constructor(
    private probe: IQuotaProbe,
    private onChange: (snapshots: QuotaSnapshot[]) => void = () => {},
    /** Gate for the idle probe, e.g. Claude CLI installed and no call running. Omitted → always. */
    private canProbe: () => Promise<boolean> | boolean = () => true,
    private now: () => number = () => Date.now(),
  ) {}

  getSnapshots(): QuotaSnapshot[] {
    return [...this.snapshots.values()];
  }

  /**
   * Stores the snapshot. A window the new snapshot lacks is kept from the
   * previous one (a call may report only one window). The idle probe can't see
   * overage, so it keeps the flag from the last call.
   */
  record(snapshot: QuotaSnapshot): void {
    const previous = this.snapshots.get(snapshot.providerId);
    const merged: QuotaSnapshot = {
      ...snapshot,
      ...(snapshot.fiveHour ?? previous?.fiveHour ? { fiveHour: snapshot.fiveHour ?? previous?.fiveHour } : {}),
      ...(snapshot.sevenDay ?? previous?.sevenDay ? { sevenDay: snapshot.sevenDay ?? previous?.sevenDay } : {}),
      isUsingOverage:
        snapshot.source === 'usage-probe' ? (previous?.isUsingOverage ?? false) : snapshot.isUsingOverage,
    };
    this.snapshots.set(snapshot.providerId, merged);
    this.onChange(this.getSnapshots());
  }

  async refresh(): Promise<QuotaSnapshot[]> {
    if (!(await this.canProbe())) return this.getSnapshots();
    const startedAt = this.now();
    const snapshot = await this.probe.probe();
    if (snapshot) {
      // A call that finished while the probe ran has fresher figures.
      const current = this.snapshots.get(snapshot.providerId);
      if (!current || current.capturedAt <= startedAt) this.record(snapshot);
    }
    return this.getSnapshots();
  }
}
