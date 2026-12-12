import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuditResult } from '@domain/types';
import { createChapterSteps, type ChapterStepsServices } from './chapterSteps';
import { makeFakeSettings } from '../test/fakes';
import { makeFakeEvents, type FakeEvents } from '../test/fakeHost';

const verdict: AuditResult = { chapter: '01-first', violations: [], summary: { total: 2, by_type: {}, severity: 'moderate' } };

let events: FakeEvents;
let services: ChapterStepsServices & {
  chat: { sendMessage: ReturnType<typeof vi.fn> };
  audit: { auditChapter: ReturnType<typeof vi.fn>; fixChapter: ReturnType<typeof vi.fn>; runMotifAudit: ReturnType<typeof vi.fn> };
  fs: { getBookMeta: ReturnType<typeof vi.fn> };
  notifications: { notifyChatError: ReturnType<typeof vi.fn>; notifyChatComplete: ReturnType<typeof vi.fn> };
  statistics: { recordWordCountSnapshot: ReturnType<typeof vi.fn> };
  version: { snapshotFile: ReturnType<typeof vi.fn> };
};

beforeEach(() => {
  events = makeFakeEvents();
  services = {
    chat: { sendMessage: vi.fn(async () => ({ changedFiles: [] })) },
    audit: {
      auditChapter: vi.fn(async () => verdict),
      fixChapter: vi.fn(async () => undefined),
      runMotifAudit: vi.fn(async () => undefined),
    },
    fs: { getBookMeta: vi.fn(async () => ({ title: 'My Novel' })) },
    settings: makeFakeSettings({ model: 'opus' }),
    notifications: { notifyChatError: vi.fn(async () => undefined), notifyChatComplete: vi.fn(async () => undefined) },
    statistics: { recordWordCountSnapshot: vi.fn(async () => undefined) },
    version: { snapshotFile: vi.fn(async () => null) },
  } as unknown as typeof services;
});

describe('sendChat (the job\'s draft call)', () => {
  const params = { agentName: 'Verity' as const, message: 'write', conversationId: 'conv-1', bookSlug: 'book-a', callId: 'call-1' };

  it('looks the same as a chat sent by hand: tagged events, notification, files announced and snapshotted', async () => {
    services.chat.sendMessage.mockImplementation(async ({ onEvent }: { onEvent: (e: Record<string, unknown>) => void }) => {
      onEvent({ type: 'textDelta', text: 'Once' });
      return { changedFiles: ['chapters/01-one/draft.md'] };
    });

    await createChapterSteps(services, events).sendChat(params);

    expect(events.broadcast).toHaveBeenCalledWith('chat:streamEvent', {
      type: 'textDelta', text: 'Once', callId: 'call-1', conversationId: 'conv-1', source: 'chat',
    });
    expect(services.notifications.notifyChatComplete).toHaveBeenCalledWith('Verity', 'My Novel');
    expect(events.broadcast).toHaveBeenCalledWith('chat:filesChanged', ['chapters/01-one/draft.md'], 'book-a');
    expect(services.version.snapshotFile).toHaveBeenCalledWith('book-a', 'chapters/01-one/draft.md', 'agent');
    expect(services.statistics.recordWordCountSnapshot).toHaveBeenCalledWith('book-a');
  });

  it('generates a callId when none is given', async () => {
    const { callId: _omit, ...withoutCallId } = params;
    await createChapterSteps(services, events).sendChat(withoutCallId);
    const sent = services.chat.sendMessage.mock.calls[0][0] as { callId: string };
    expect(sent.callId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('notifies an error instead, and announces nothing when no file changed', async () => {
    services.chat.sendMessage.mockImplementation(async ({ onEvent }: { onEvent: (e: Record<string, unknown>) => void }) => {
      onEvent({ type: 'error', message: 'CLI crashed' });
      return { changedFiles: [] };
    });

    await createChapterSteps(services, events).sendChat(params);

    expect(services.notifications.notifyChatError).toHaveBeenCalledWith('Verity', 'CLI crashed');
    expect(services.notifications.notifyChatComplete).not.toHaveBeenCalled();
    expect(events.broadcast).not.toHaveBeenCalledWith('chat:filesChanged', expect.anything(), expect.anything());
    expect(services.version.snapshotFile).not.toHaveBeenCalled();
  });

  it('survives a failed snapshot or notification', async () => {
    services.chat.sendMessage.mockResolvedValue({ changedFiles: ['a.md'] });
    services.version.snapshotFile.mockRejectedValue(new Error('db closed'));
    services.notifications.notifyChatComplete.mockRejectedValue(new Error('no notifier'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(createChapterSteps(services, events).sendChat(params)).resolves.toBeUndefined();
  });
});

describe('audit, fix and motif audit', () => {
  it('auditChapter announces the call and tags its events as an audit', async () => {
    services.audit.auditChapter.mockImplementation(async ({ onEvent }: { onEvent: (e: Record<string, unknown>) => void }) => {
      onEvent({ type: 'textDelta', text: 'checking' });
      return verdict;
    });

    const result = await createChapterSteps(services, events).auditChapter({
      bookSlug: 'book-a', chapterSlug: '01-first', conversationId: 'conv-1', callId: 'call-2',
    });

    expect(result).toBe(verdict);
    expect(events.broadcast).toHaveBeenCalledWith('chat:streamEvent', {
      type: 'callStart', callId: 'call-2', conversationId: 'conv-1', agentName: 'Verity', model: 'unknown', bookSlug: 'book-a',
    });
    expect(events.broadcast).toHaveBeenCalledWith('chat:streamEvent', {
      type: 'textDelta', text: 'checking', callId: 'call-2', conversationId: 'conv-1', source: 'audit',
    });
  });

  it('audit() makes up ids when the caller gives none', async () => {
    await createChapterSteps(services, events).audit('book-a', '01-first');
    const start = events.broadcast.mock.calls.find(([, e]) => (e as { type?: string })?.type === 'callStart')?.[1] as { callId: string; conversationId: string };
    expect(start.callId).toMatch(/^audit:/);
    expect(start.conversationId).toMatch(/^audit-/);
  });

  it('fixChapter passes the audit result and tags events as a fix', async () => {
    await createChapterSteps(services, events).fixChapter({
      bookSlug: 'book-a', chapterSlug: '01-first', conversationId: 'conv-1', auditResult: verdict, callId: 'call-3',
    });
    expect(services.audit.fixChapter.mock.calls[0][0]).toMatchObject({
      bookSlug: 'book-a', chapterSlug: '01-first', conversationId: 'conv-1', auditResult: verdict,
    });
    const onEvent = (services.audit.fixChapter.mock.calls[0][0] as { onEvent: (e: unknown) => void }).onEvent;
    onEvent({ type: 'done' });
    expect(events.broadcast).toHaveBeenCalledWith('chat:streamEvent', { type: 'done', callId: 'call-3', conversationId: 'conv-1', source: 'fix' });
  });

  it('runMotifAudit loads the settings and tags events as a motif audit', async () => {
    await createChapterSteps(services, events).runMotifAudit({ bookSlug: 'book-a', callId: 'call-4' });
    const call = services.audit.runMotifAudit.mock.calls[0][0] as { bookSlug: string; appSettings: { model: string }; onEvent: (e: unknown) => void };
    expect(call).toMatchObject({ bookSlug: 'book-a', appSettings: { model: 'opus' } });
    call.onEvent({ type: 'done' });
    expect(events.broadcast).toHaveBeenCalledWith('chat:streamEvent', expect.objectContaining({ callId: 'call-4', source: 'motif-audit' }));
  });
});
