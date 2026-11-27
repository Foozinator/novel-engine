import { create } from 'zustand';
import type { ChapterJobStatus } from '@domain/types';
import { useBookStore } from './bookStore';
import { useChatStore } from './chatStore';
import { useFileChangeStore } from './fileChangeStore';
import { usePipelineStore } from './pipelineStore';

/**
 * The server-side "Draft next chapter" job (#73), as the page sees it.
 *
 * The job runs on the server and finishes if this page closes, so the page only
 * mirrors it: it reads the status when it opens (`load`) and follows
 * `chapterJob:event` pushes. It keeps no loop of its own, unlike `autoDraftStore`.
 */

type ChapterJobState = {
  /** Last known status per book. */
  statuses: Record<string, ChapterJobStatus>;

  /** Read a book's current or last job from the server. */
  load: (bookSlug: string) => Promise<void>;

  /** Start a job. Rejects with the server's reason when it refuses (a job or an agent is already working). */
  start: (bookSlug: string) => Promise<void>;

  /** Stop a book's running job. */
  stop: (bookSlug: string) => Promise<void>;

  /** Follow status pushes. Safe to call from several components: it subscribes once. */
  listen: () => void;
};

let unsubscribe: (() => void) | null = null;

function refreshAfterJob(status: ChapterJobStatus): void {
  const { bookSlug, conversationId } = status;
  usePipelineStore.getState().loadPipeline(bookSlug);
  if (useBookStore.getState().activeSlug === bookSlug) {
    useFileChangeStore.getState().notifyChange();
    useBookStore.getState().refreshWordCount();
  }
  // The job's stream events carry a call ID this page never made, so an open
  // chat pane did not show them. Reload it, as the desktop auto-draft loop does.
  const chat = useChatStore.getState();
  if (conversationId && chat.activeConversation?.id === conversationId) {
    void chat.setActiveConversation(conversationId);
  }
}

export const useChapterJobStore = create<ChapterJobState>((set, get) => ({
  statuses: {},

  load: async (bookSlug) => {
    try {
      const status = await window.novelEngine.chapterJob.status(bookSlug);
      set((s) => ({ statuses: { ...s.statuses, [bookSlug]: status } }));
    } catch (err) {
      console.error('Failed to load the chapter job status:', err);
    }
  },

  start: async (bookSlug) => {
    const status = await window.novelEngine.chapterJob.start(bookSlug);
    set((s) => ({ statuses: { ...s.statuses, [bookSlug]: status } }));
  },

  stop: async (bookSlug) => {
    await window.novelEngine.chapterJob.stop(bookSlug);
  },

  listen: () => {
    if (unsubscribe) return;
    unsubscribe = window.novelEngine.chapterJob.onEvent((status) => {
      const was = get().statuses[status.bookSlug];
      set((s) => ({ statuses: { ...s.statuses, [status.bookSlug]: status } }));
      // The chapter, its audit and any fix are on disk once the job leaves "running".
      if (was?.state === 'running' && status.state !== 'running') refreshAfterJob(status);
    });
  },
}));

/** For tests: forget the subscription so a fresh bridge mock can be listened to. */
export function resetChapterJobListener(): void {
  unsubscribe?.();
  unsubscribe = null;
}
