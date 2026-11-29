import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChapterJobStatus } from '@domain/types';
import { useChapterJobStore, resetChapterJobListener } from './chapterJobStore';
import { useBookStore } from './bookStore';
import { usePipelineStore } from './pipelineStore';
import { useFileChangeStore } from './fileChangeStore';
import { useChatStore } from './chatStore';
import { installNovelEngineMock, type NovelEngineMock } from '../../test/novelEngineMock';
import { resetStoresBeforeEach } from '../../test/resetStores';

resetStoresBeforeEach(useChapterJobStore, useBookStore, usePipelineStore, useFileChangeStore, useChatStore);

const BOOK = 'book-x';

function status(over: Partial<ChapterJobStatus> = {}): ChapterJobStatus {
  return {
    bookSlug: BOOK, state: 'running', step: 'drafting', stageLabel: 'Drafting the next chapter…', conversationId: 'c1',
    chapterSlug: null, outcome: null, auditSeverity: null, fixed: false, motifAuditRan: false, warnings: [],
    error: null, startedAt: '2026-11-27T12:00:00.000Z', finishedAt: null, ...over,
  };
}

let mock: NovelEngineMock;

beforeEach(() => {
  resetChapterJobListener();
  mock = installNovelEngineMock();
});

afterEach(() => {
  resetChapterJobListener();
  vi.restoreAllMocks();
});

describe('chapterJobStore', () => {
  it('load reads the server status, so a page that comes back sees progress or the result', async () => {
    mock.chapterJob.status.mockResolvedValue(status({ state: 'done', outcome: 'drafted', chapterSlug: '03-storm' }));
    await useChapterJobStore.getState().load(BOOK);
    expect(mock.chapterJob.status).toHaveBeenCalledWith(BOOK);
    expect(useChapterJobStore.getState().statuses[BOOK]).toMatchObject({ state: 'done', chapterSlug: '03-storm' });
  });

  it('load keeps the old status when the server cannot be reached', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    useChapterJobStore.setState({ statuses: { [BOOK]: status() } });
    mock.chapterJob.status.mockRejectedValue(new Error('offline'));
    await useChapterJobStore.getState().load(BOOK);
    expect(useChapterJobStore.getState().statuses[BOOK]?.state).toBe('running');
  });

  it('start records the running status', async () => {
    mock.chapterJob.start.mockResolvedValue(status());
    await useChapterJobStore.getState().start(BOOK);
    expect(mock.chapterJob.start).toHaveBeenCalledWith(BOOK);
    expect(useChapterJobStore.getState().statuses[BOOK]?.state).toBe('running');
  });

  it('start passes the server\'s refusal to the caller', async () => {
    mock.chapterJob.start.mockRejectedValue(new Error('A chapter job is already running for this book.'));
    await expect(useChapterJobStore.getState().start(BOOK)).rejects.toThrow(/already running/);
    expect(useChapterJobStore.getState().statuses[BOOK]).toBeUndefined();
  });

  it('stop asks the server to stop', async () => {
    await useChapterJobStore.getState().stop(BOOK);
    expect(mock.chapterJob.stop).toHaveBeenCalledWith(BOOK);
  });

  it('listen follows pushes, and subscribes only once however often it is called', () => {
    useChapterJobStore.getState().listen();
    useChapterJobStore.getState().listen();
    expect(mock.listenerCount('chapterJob:event')).toBe(1);

    mock.emit('chapterJob:event', status({ stageLabel: 'Auditing 03-storm…', step: 'auditing' }));
    expect(useChapterJobStore.getState().statuses[BOOK]).toMatchObject({ step: 'auditing' });
  });

  it('refreshes the pipeline, files and word count when a running job ends', () => {
    const loadPipeline = vi.spyOn(usePipelineStore.getState(), 'loadPipeline').mockImplementation(() => Promise.resolve());
    usePipelineStore.setState({ loadPipeline } as never);
    const notifyChange = vi.fn();
    useFileChangeStore.setState({ notifyChange } as never);
    const refreshWordCount = vi.fn();
    useBookStore.setState({ activeSlug: BOOK, refreshWordCount } as never);

    useChapterJobStore.getState().listen();
    mock.emit('chapterJob:event', status());
    expect(loadPipeline).not.toHaveBeenCalled(); // still running

    mock.emit('chapterJob:event', status({ state: 'done', outcome: 'drafted', chapterSlug: '03-storm' }));
    expect(loadPipeline).toHaveBeenCalledWith(BOOK);
    expect(notifyChange).toHaveBeenCalled();
    expect(refreshWordCount).toHaveBeenCalled();
  });

  it('reloads the open chat when it is the job\'s conversation, so the new messages show', () => {
    const setActiveConversation = vi.fn(async () => undefined);
    useChatStore.setState({ activeConversation: { id: 'c1' }, setActiveConversation } as never);
    useChapterJobStore.setState({ statuses: { [BOOK]: status() } });

    useChapterJobStore.getState().listen();
    mock.emit('chapterJob:event', status({ state: 'done', outcome: 'drafted', chapterSlug: '03-storm' }));
    expect(setActiveConversation).toHaveBeenCalledWith('c1');
  });

  it('leaves the chat alone when another conversation is open', () => {
    const setActiveConversation = vi.fn(async () => undefined);
    useChatStore.setState({ activeConversation: { id: 'unrelated' }, setActiveConversation } as never);
    useChapterJobStore.setState({ statuses: { [BOOK]: status() } });

    useChapterJobStore.getState().listen();
    mock.emit('chapterJob:event', status({ state: 'done', outcome: 'drafted' }));
    expect(setActiveConversation).not.toHaveBeenCalled();
  });

  it('re-reads every known book after a reconnect, since pushes sent while offline were lost', async () => {
    useChapterJobStore.setState({ statuses: { [BOOK]: status(), 'book-y': status({ bookSlug: 'book-y', state: 'done' }) } });
    mock.chapterJob.status.mockImplementation(async (slug: string) => status({ bookSlug: slug, state: 'done', outcome: 'drafted' }));

    useChapterJobStore.getState().listen();
    window.dispatchEvent(new Event('spur:reconnected'));

    await vi.waitFor(() => expect(mock.chapterJob.status).toHaveBeenCalledTimes(2));
    expect(mock.chapterJob.status).toHaveBeenCalledWith(BOOK);
    expect(mock.chapterJob.status).toHaveBeenCalledWith('book-y');
    await vi.waitFor(() => expect(useChapterJobStore.getState().statuses[BOOK]?.state).toBe('done'));
  });

  it('refreshes the book when the re-read shows a job ended while the page was away', async () => {
    const loadPipeline = vi.fn(() => Promise.resolve());
    usePipelineStore.setState({ loadPipeline } as never);
    useChapterJobStore.setState({ statuses: { [BOOK]: status() } });
    mock.chapterJob.status.mockResolvedValue(status({ state: 'done', outcome: 'drafted', chapterSlug: '03-storm' }));

    await useChapterJobStore.getState().load(BOOK);
    expect(loadPipeline).toHaveBeenCalledWith(BOOK);
  });

  it('does not refresh when a re-read finds the job unchanged', async () => {
    const loadPipeline = vi.fn(() => Promise.resolve());
    usePipelineStore.setState({ loadPipeline } as never);
    useChapterJobStore.setState({ statuses: { [BOOK]: status() } });
    mock.chapterJob.status.mockResolvedValue(status());
    await useChapterJobStore.getState().load(BOOK);
    expect(loadPipeline).not.toHaveBeenCalled();
  });

  it('stops listening for reconnects after the listener is reset', async () => {
    useChapterJobStore.setState({ statuses: { [BOOK]: status() } });
    useChapterJobStore.getState().listen();
    resetChapterJobListener();
    window.dispatchEvent(new Event('spur:reconnected'));
    await Promise.resolve();
    expect(mock.chapterJob.status).not.toHaveBeenCalled();
  });

  it('does not refresh the open book\'s files for another book\'s job', () => {
    const notifyChange = vi.fn();
    useFileChangeStore.setState({ notifyChange } as never);
    useBookStore.setState({ activeSlug: 'some-other-book' } as never);
    useChapterJobStore.setState({ statuses: { [BOOK]: status() } });

    useChapterJobStore.getState().listen();
    mock.emit('chapterJob:event', status({ state: 'failed', error: 'x' }));
    expect(notifyChange).not.toHaveBeenCalled();
  });
});
