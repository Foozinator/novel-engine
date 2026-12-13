import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ChapterJobStatus, PipelinePhase, PipelinePhaseId } from '@domain/types';
import { usePhaseAction } from './usePhaseAction';
import { useChapterJobStore, resetChapterJobListener } from '../../stores/chapterJobStore';
import { useAutoDraftStore } from '../../stores/autoDraftStore';
import { usePipelineStore } from '../../stores/pipelineStore';
import { useDashboardStore } from '../../stores/dashboardStore';
import { DESKTOP_RUNTIME } from '../../runtime';
import { installNovelEngineMock, type NovelEngineMock } from '../../../test/novelEngineMock';
import { resetStoresBeforeEach } from '../../../test/resetStores';

resetStoresBeforeEach(useChapterJobStore, useAutoDraftStore, usePipelineStore, useDashboardStore);

const BOOK = 'book-x';

const firstDraft: PipelinePhase = {
  id: 'first-draft' as PipelinePhaseId, label: 'First Draft', agent: 'Verity', status: 'active', description: '',
};

function job(over: Partial<ChapterJobStatus> = {}): ChapterJobStatus {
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
  mock.files.exists.mockResolvedValue(false);
  mock.chapterJob.status.mockResolvedValue(job({ state: 'idle', step: null, stageLabel: null, startedAt: null }));
});

afterEach(() => {
  resetChapterJobListener();
  delete window.__spurRuntime;
  vi.restoreAllMocks();
});

const asBrowser = () => {
  window.__spurRuntime = { ...DESKTOP_RUNTIME, kind: 'browser', autoDraft: false, chapterJob: true };
};

describe('usePhaseAction: first-draft phase on the desktop', () => {
  it('still offers Auto Draft, and does not touch the chapter job', () => {
    const { result } = renderHook(() => usePhaseAction(firstDraft, BOOK));
    expect(result.current.primary?.label).toBe('Start Auto Draft');
    expect(mock.chapterJob.status).not.toHaveBeenCalled();
    expect(mock.listenerCount('chapterJob:event')).toBe(0);
  });
});

describe('usePhaseAction: first-draft phase in the browser (#73)', () => {
  it('offers Draft next chapter, not Auto Draft, and starts the server job on click', async () => {
    asBrowser();
    mock.chapterJob.start.mockResolvedValue(job());
    const { result } = renderHook(() => usePhaseAction(firstDraft, BOOK));

    expect(result.current.primary).toMatchObject({ label: 'Draft next chapter', icon: 'play' });
    await waitFor(() => expect(mock.chapterJob.status).toHaveBeenCalledWith(BOOK));

    await act(async () => result.current.primary?.onClick());
    expect(mock.chapterJob.start).toHaveBeenCalledWith(BOOK);
    await waitFor(() => expect(result.current.primary?.label).toBe('Stop drafting'));
    expect(result.current.micro).toEqual({ label: 'Drafting the next chapter…', value: 'running' });
    expect(result.current.autoDraftRunning).toBe(true);
  });

  it('shows a job that is already running when the page opens', async () => {
    asBrowser();
    mock.chapterJob.status.mockResolvedValue(job({ step: 'auditing', stageLabel: 'Auditing 03-storm…', chapterSlug: '03-storm' }));
    const { result } = renderHook(() => usePhaseAction(firstDraft, BOOK));

    await waitFor(() => expect(result.current.primary?.label).toBe('Stop drafting'));
    expect(result.current.micro).toEqual({ label: 'Auditing 03-storm…', value: '03-storm' });
  });

  it('asks twice before stopping, then stops the server job', async () => {
    asBrowser();
    mock.chapterJob.status.mockResolvedValue(job());
    const { result } = renderHook(() => usePhaseAction(firstDraft, BOOK));
    await waitFor(() => expect(result.current.primary?.label).toBe('Stop drafting'));

    act(() => result.current.primary?.onClick());
    expect(result.current.primary?.label).toBe('Confirm stop?');
    expect(mock.chapterJob.stop).not.toHaveBeenCalled();

    await act(async () => result.current.primary?.onClick());
    expect(mock.chapterJob.stop).toHaveBeenCalledWith(BOOK);
  });

  it('follows pushed status changes through to the result', async () => {
    asBrowser();
    const { result } = renderHook(() => usePhaseAction(firstDraft, BOOK));
    await waitFor(() => expect(mock.listenerCount('chapterJob:event')).toBe(1));

    act(() => mock.emit('chapterJob:event', job({ state: 'done', outcome: 'drafted', chapterSlug: '04-rain', step: null, stageLabel: null })));
    expect(result.current.micro).toEqual({ label: 'Chapter drafted', value: '04-rain' });
    expect(result.current.primary?.label).toBe('Draft next chapter');

    act(() => mock.emit('chapterJob:event', job({
      state: 'done', outcome: 'drafted', chapterSlug: '04-rain', step: null, stageLabel: null, warnings: ['Audit/fix of 04-rain skipped: network error'],
    })));
    expect(result.current.micro).toEqual({ label: 'Chapter drafted', value: '04-rain', detail: 'Audit/fix of 04-rain skipped: network error' });

    act(() => mock.emit('chapterJob:event', job({ state: 'done', outcome: 'book-complete', step: null, stageLabel: null })));
    expect(result.current.micro).toEqual({ label: 'Draft complete', value: 'no chapters left' });

    act(() => mock.emit('chapterJob:event', job({ state: 'failed', error: 'Verity did not write a new chapter', step: null, stageLabel: null })));
    expect(result.current.micro).toMatchObject({ label: 'Draft failed', detail: 'Verity did not write a new chapter' });

    act(() => mock.emit('chapterJob:event', job({ state: 'stopped', step: null, stageLabel: null })));
    expect(result.current.micro?.label).toBe('Draft stopped');
  });

  it('shows the server\'s reason when it refuses to start', async () => {
    asBrowser();
    mock.chapterJob.start.mockRejectedValue(new Error('An agent is already working on this book.'));
    const { result } = renderHook(() => usePhaseAction(firstDraft, BOOK));
    await waitFor(() => expect(mock.chapterJob.status).toHaveBeenCalled());

    await act(async () => result.current.primary?.onClick());
    await waitFor(() => expect(result.current.error).toBe('An agent is already working on this book.'));
  });

  it('leaves other phases alone', async () => {
    asBrowser();
    const scaffold: PipelinePhase = { ...firstDraft, id: 'scaffold' as PipelinePhaseId, label: 'Scaffold', agent: 'Sable' };
    const { result } = renderHook(() => usePhaseAction(scaffold, BOOK));
    expect(result.current.primary?.label).toBe('Open Scaffold');
  });
});
