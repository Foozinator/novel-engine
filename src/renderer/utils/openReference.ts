import { useBookStore } from '../stores/bookStore';
import { openCompanionLocation } from '../components/Workbench/CompanionPane';
import { chapterSlugForNumber, findTaskLine, type ReplyReference } from './replyLinks';

const TASKS_PATH = 'source/project-tasks.md';

/**
 * Open the companion pane at the place a chat-reply link points to (#117).
 * Does nothing when no book is active, or when a chapter number names no
 * chapter. A missing file still opens, so the pane says so.
 */
export async function openReference(ref: ReplyReference): Promise<void> {
  const { activeSlug, chapters } = useBookStore.getState();
  if (!activeSlug) return;

  switch (ref.kind) {
    case 'file':
      openCompanionLocation(ref.path, ref.line);
      return;
    case 'chapter': {
      const slug = chapterSlugForNumber(
        ref.chapter,
        chapters.map((c) => c.slug),
      );
      if (slug) openCompanionLocation(`chapters/${slug}/draft.md`, ref.line);
      return;
    }
    case 'task': {
      let line: number | null = null;
      try {
        line = findTaskLine(await window.novelEngine.files.read(activeSlug, TASKS_PATH), ref.task);
      } catch {
        // No task plan yet: open it anyway and let the pane say so.
      }
      openCompanionLocation(TASKS_PATH, line ?? undefined);
      return;
    }
  }
}
