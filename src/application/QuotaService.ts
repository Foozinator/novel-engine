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
  ) {}

  getSnapshots(): QuotaSnapshot[] {
    return [...this.snapshots.values()];
  }

  record(snapshot: QuotaSnapshot): void {
    this.snapshots.set(snapshot.providerId, snapshot);
    this.onChange(this.getSnapshots());
  }

  async refresh(): Promise<QuotaSnapshot[]> {
    const snapshot = await this.probe.probe();
    if (snapshot) this.record(snapshot);
    return this.getSnapshots();
  }
}
