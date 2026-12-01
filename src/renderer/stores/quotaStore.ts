import { create } from 'zustand';
import type { QuotaSnapshot } from '@domain/types';

type QuotaState = {
  snapshots: QuotaSnapshot[];
  _cleanup: (() => void) | null;

  /** Load the current snapshots, subscribe to changes, and run one idle refresh. */
  init: () => void;
  destroy: () => void;
  /** Idle probe: reads quota without a model call. */
  refresh: () => Promise<void>;
};

export const useQuotaStore = create<QuotaState>((set, get) => ({
  snapshots: [],
  _cleanup: null,

  init: () => {
    if (get()._cleanup) return;
    const unsubscribe = window.novelEngine.quota.onChanged((snapshots) => set({ snapshots }));
    set({ _cleanup: unsubscribe });
    window.novelEngine.quota.get().then((snapshots) => set({ snapshots })).catch(() => {});
    void get().refresh();
  },

  destroy: () => {
    get()._cleanup?.();
    set({ _cleanup: null });
  },

  refresh: async () => {
    try {
      set({ snapshots: await window.novelEngine.quota.refresh() });
    } catch {
      // Quota is informational; leave what we have.
    }
  },
}));
