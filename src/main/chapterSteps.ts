import { randomUUID } from 'node:crypto';
import type {
  IAuditService,
  IChapterJobSteps,
  IChatService,
  IFileSystemService,
  ISettingsService,
  IStatisticsService,
  IVersionService,
} from '@domain/interfaces';
import type { AuditResult, FileVersionSource, SendMessageParams, StreamEvent, StreamEventSource } from '@domain/types';
import type { EventSink } from './host';
import type { NotificationManager } from './notifications';

/**
 * The agent calls that both a person (through IPC channels) and the chapter job
 * (#73) make. Each does more than call a service: it broadcasts stream events
 * tagged with `callId`, `conversationId` and `source`, notifies, and snapshots
 * what the agent wrote. Keeping that here means a job's calls look to every
 * connected page like the same calls made by hand.
 *
 * Electron-free. `handlers.ts` and `composeApp` each build one; it holds no state.
 */

export interface ChapterStepsServices {
  chat: IChatService;
  audit: IAuditService;
  fs: IFileSystemService;
  settings: ISettingsService;
  notifications: Pick<NotificationManager, 'notifyChatError' | 'notifyChatComplete'>;
  statistics: IStatisticsService;
  version: IVersionService;
}

export interface ChapterSteps extends IChapterJobSteps {
  /** `chat:send`: stream, notify, announce and snapshot changed files. */
  sendChatMessage(params: SendMessageParams): Promise<void>;
  /** `verity:auditChapter`. Ids are optional: a missing one gets a generated value. */
  audit(bookSlug: string, chapterSlug: string, callId?: string, conversationId?: string): Promise<AuditResult | null>;
  /** `verity:fixChapter` and `verity:fixChapterWithAudit`. */
  fix(bookSlug: string, chapterSlug: string, conversationId: string, auditResult: AuditResult, callId?: string): Promise<void>;
  /** `verity:runMotifAudit`. */
  motifAudit(bookSlug: string, callId?: string): Promise<void>;
}

export function createChapterSteps(services: ChapterStepsServices, events: EventSink): ChapterSteps {
  const snapshotChangedFiles = (bookSlug: string, changedPaths: string[], source: FileVersionSource = 'agent'): void => {
    for (const filePath of changedPaths) {
      services.version.snapshotFile(bookSlug, filePath, source).catch((err) => {
        console.warn('[versions] Auto-snapshot failed for', filePath, err);
      });
    }
  };

  const broadcastVerityEvent = (callId: string, conversationId: string, source: StreamEventSource) =>
    (streamEvent: StreamEvent): void => {
      events.broadcast('chat:streamEvent', { ...streamEvent, callId, conversationId, source });
    };

  /** A synthetic callStart so audit/fix calls appear in the CLI Activity Monitor. */
  const emitVerityCallStart = (callId: string, conversationId: string, bookSlug: string): void => {
    events.broadcast('chat:streamEvent', { type: 'callStart', callId, conversationId, agentName: 'Verity', model: 'unknown', bookSlug });
  };

  async function sendChatMessage(params: SendMessageParams): Promise<void> {
    // The caller's callId lets its stores filter events to their own call and
    // prevents stream bleed between books running at once.
    const callId = params.callId ?? randomUUID();

    let hadError = false;
    let errorText = '';

    const result = await services.chat.sendMessage({
      ...params,
      callId,
      onEvent: (streamEvent) => {
        if (streamEvent.type === 'error') {
          hadError = true;
          errorText = streamEvent.message;
        }
        // Broadcast to every client, not only the caller: a page that reloaded
        // mid-call re-subscribes and keeps receiving live events.
        events.broadcast('chat:streamEvent', { ...streamEvent, callId, conversationId: params.conversationId, source: 'chat' });
      },
    });

    // OS notification (only shown when no window is focused and the setting is on).
    if (hadError) {
      services.notifications.notifyChatError(params.agentName, errorText).catch(() => {});
    } else {
      const bookTitle = await services.fs.getBookMeta(params.bookSlug)
        .then((meta) => meta.title)
        .catch(() => undefined);
      services.notifications.notifyChatComplete(params.agentName, bookTitle).catch(() => {});
    }

    // Tell pages which files changed, scoped to the book so another book's
    // pipeline view is not refreshed.
    const changedFiles = result.changedFiles;
    if (changedFiles.length > 0) {
      events.broadcast('chat:filesChanged', changedFiles, params.bookSlug);
      snapshotChangedFiles(params.bookSlug, changedFiles);
      services.statistics.recordWordCountSnapshot(params.bookSlug).catch(() => {});
    }
  }

  async function audit(bookSlug: string, chapterSlug: string, rendererCallId?: string, rendererConversationId?: string): Promise<AuditResult | null> {
    const callId = rendererCallId ?? `audit:${randomUUID()}`;
    const broadcastConversationId = rendererConversationId ?? `audit-${randomUUID()}`;
    emitVerityCallStart(callId, broadcastConversationId, bookSlug);
    return services.audit.auditChapter({
      bookSlug,
      chapterSlug,
      conversationId: rendererConversationId,
      onEvent: broadcastVerityEvent(callId, broadcastConversationId, 'audit'),
    });
  }

  async function fix(bookSlug: string, chapterSlug: string, conversationId: string, auditResult: AuditResult, rendererCallId?: string): Promise<void> {
    const sessionId = randomUUID();
    const callId = rendererCallId ?? `fix:${sessionId}`;
    emitVerityCallStart(callId, conversationId, bookSlug);
    await services.audit.fixChapter({
      bookSlug,
      chapterSlug,
      auditResult,
      conversationId,
      sessionId,
      onEvent: broadcastVerityEvent(callId, conversationId, 'fix'),
    });
  }

  async function motifAudit(bookSlug: string, rendererCallId?: string): Promise<void> {
    const appSettings = await services.settings.load();
    const sessionId = randomUUID();
    const callId = rendererCallId ?? `motif-audit:${sessionId}`;
    emitVerityCallStart(callId, `motif-audit-${sessionId}`, bookSlug);
    await services.audit.runMotifAudit({
      bookSlug,
      appSettings,
      onEvent: broadcastVerityEvent(callId, `motif-audit-${sessionId}`, 'motif-audit'),
      sessionId,
    });
  }

  return {
    sendChatMessage,
    audit,
    fix,
    motifAudit,
    sendChat: sendChatMessage,
    auditChapter: ({ bookSlug, chapterSlug, conversationId, callId }) => audit(bookSlug, chapterSlug, callId, conversationId),
    fixChapter: ({ bookSlug, chapterSlug, conversationId, auditResult, callId }) => fix(bookSlug, chapterSlug, conversationId, auditResult, callId),
    runMotifAudit: ({ bookSlug, callId }) => motifAudit(bookSlug, callId),
  };
}
