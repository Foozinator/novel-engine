import { describe, expect, it, vi } from 'vitest';
import type { IChapterJobSteps, IChatService, IFileSystemService } from '@domain/interfaces';
import type { AuditResult, AuditSeverity, ChapterJobStatus, Message } from '@domain/types';
import { AUTO_DRAFT_PROMPT, MAX_AUDIT_FIX_RETRIES } from '@domain/constants';
import { ChapterDraftJobService, bodyChapterCount, shouldFixSeverity } from './ChapterDraftJobService';

const BOOK = 'my-book';

function audit(severity: AuditSeverity, total = 4): AuditResult {
  return { chapter: '01-one', violations: [], summary: { total, by_type: {}, severity } };
}

const message = (role: 'user' | 'assistant', content: string): Message =>
  ({ id: `${role}-${Math.random()}`, conversationId: 'conv-1', role, content, thinking: '', createdAt: '' }) as unknown as Message;

/** A book, a conversation and a set of agent steps, all recorded and scriptable. */
function setup(opts: { chapters?: string[]; conversations?: unknown[]; idle?: () => boolean } = {}) {
  const chapters = [...(opts.chapters ?? [])];
  const messages: Message[] = [];
  const created = { id: 'conv-1' };

  const chat = {
    isCliIdle: vi.fn(opts.idle ?? (() => true)),
    getConversations: vi.fn(async () => opts.conversations ?? []),
    createConversation: vi.fn(async () => created),
    getMessages: vi.fn(async () => [...messages]),
    abortStream: vi.fn(),
  };
  const fs = {
    countWordsPerChapter: vi.fn(async () => chapters.map((slug) => ({ slug, wordCount: 100 }))),
  };
  const steps = {
    // By default Verity writes the next chapter and says so.
    sendChat: vi.fn(async () => {
      chapters.push(`${String(chapters.length + 1).padStart(2, '0')}-chapter`);
      messages.push(message('assistant', 'Chapter written.'));
    }),
    auditChapter: vi.fn(async () => audit('clean', 0)),
    fixChapter: vi.fn(async () => undefined),
    runMotifAudit: vi.fn(async () => undefined),
  };
  const sleep = vi.fn(async () => undefined);
  const service = new ChapterDraftJobService(
    chat as unknown as IChatService,
    fs as unknown as IFileSystemService,
    steps as unknown as IChapterJobSteps,
    sleep,
    () => new Date('2026-11-27T12:00:00.000Z'),
  );
  return { service, chat, fs, steps, sleep, chapters, messages };
}

/** Resolves with the final status once the book's job is no longer running. */
function finished(service: ChapterDraftJobService, bookSlug = BOOK): Promise<ChapterJobStatus> {
  return new Promise((resolve) => {
    const off = service.onChange((s) => {
      if (s.bookSlug === bookSlug && s.state !== 'running') {
        off();
        resolve(s);
      }
    });
  });
}

async function runToEnd(service: ChapterDraftJobService): Promise<ChapterJobStatus> {
  const done = finished(service);
  await service.start(BOOK);
  return done;
}

describe('bodyChapterCount', () => {
  it('counts story chapters only', () => {
    expect(bodyChapterCount(['00-0-copyright', '00-1-dedication', '01-one', '02-two', 'z0-about', 'z1-also'])).toBe(2);
    expect(bodyChapterCount([])).toBe(0);
  });
});

describe('shouldFixSeverity', () => {
  it('fixes moderate and heavy, not clean or minor', () => {
    expect(shouldFixSeverity('clean')).toBe(false);
    expect(shouldFixSeverity('minor')).toBe(false);
    expect(shouldFixSeverity('moderate')).toBe(true);
    expect(shouldFixSeverity('heavy')).toBe(true);
  });
});

describe('ChapterDraftJobService: a drafted chapter', () => {
  it('drafts with Verity in her first-draft conversation, audits, and finishes', async () => {
    const { service, steps, chat } = setup();
    const status = await runToEnd(service);

    expect(chat.createConversation).toHaveBeenCalledWith({
      bookSlug: BOOK, agentName: 'Verity', pipelinePhase: 'first-draft', purpose: 'pipeline',
    });
    expect(steps.sendChat).toHaveBeenCalledWith(expect.objectContaining({
      agentName: 'Verity', message: AUTO_DRAFT_PROMPT, conversationId: 'conv-1', bookSlug: BOOK,
    }));
    expect(steps.auditChapter).toHaveBeenCalledWith(expect.objectContaining({ chapterSlug: '01-chapter', conversationId: 'conv-1' }));
    expect(steps.fixChapter).not.toHaveBeenCalled();
    expect(steps.runMotifAudit).not.toHaveBeenCalled();
    expect(status).toMatchObject({
      state: 'done', outcome: 'drafted', chapterSlug: '01-chapter', conversationId: 'conv-1',
      auditSeverity: 'clean', fixed: false, motifAuditRan: false, warnings: [], error: null, step: null, stageLabel: null,
      startedAt: '2026-11-27T12:00:00.000Z', finishedAt: '2026-11-27T12:00:00.000Z',
    });
  });

  it('reuses Verity\'s existing first-draft conversation instead of creating another', async () => {
    const { service, chat, steps } = setup({
      conversations: [
        { id: 'other', agentName: 'Spark', pipelinePhase: 'pitch', purpose: 'pipeline' },
        { id: 'conv-9', agentName: 'Verity', pipelinePhase: 'first-draft', purpose: 'pipeline' },
      ],
    });
    await runToEnd(service);
    expect(chat.createConversation).not.toHaveBeenCalled();
    expect(steps.sendChat).toHaveBeenCalledWith(expect.objectContaining({ conversationId: 'conv-9' }));
  });

  it.each(['moderate', 'heavy'] as const)('fixes the chapter when the audit is %s', async (severity) => {
    const { service, steps } = setup();
    const result = audit(severity, 7);
    steps.auditChapter.mockResolvedValue(result);
    const status = await runToEnd(service);

    expect(steps.fixChapter).toHaveBeenCalledWith(expect.objectContaining({
      chapterSlug: '01-chapter', conversationId: 'conv-1', auditResult: result,
    }));
    expect(status).toMatchObject({ state: 'done', auditSeverity: severity, fixed: true });
  });

  it('does not fix a minor audit', async () => {
    const { service, steps } = setup();
    steps.auditChapter.mockResolvedValue(audit('minor', 2));
    const status = await runToEnd(service);
    expect(steps.fixChapter).not.toHaveBeenCalled();
    expect(status).toMatchObject({ auditSeverity: 'minor', fixed: false });
  });

  it('keeps going when the audit returns nothing', async () => {
    const { service, steps } = setup();
    steps.auditChapter.mockResolvedValue(null as unknown as AuditResult);
    const status = await runToEnd(service);
    expect(steps.fixChapter).not.toHaveBeenCalled();
    expect(status).toMatchObject({ state: 'done', outcome: 'drafted', auditSeverity: null });
  });

  it('runs the motif audit on every third chapter and not on the others', async () => {
    for (const [existing, expected] of [[0, false], [1, false], [2, true], [3, false], [5, true]] as const) {
      const chapters = Array.from({ length: existing }, (_, i) => `0${i + 1}-old`);
      const { service, steps } = setup({ chapters });
      const status = await runToEnd(service);
      expect(steps.runMotifAudit.mock.calls.length > 0, `chapter number ${existing + 1}`).toBe(expected);
      expect(status.motifAuditRan).toBe(expected);
    }
  });

  it('does not count front matter or back matter toward every third chapter', async () => {
    const front = ['00-0-copyright', '00-1-dedication'];
    // Chapter 1 of the story: five folders is not "the third chapter".
    const first = setup({ chapters: front });
    expect((await runToEnd(first.service)).motifAuditRan).toBe(false);
    // Chapter 3 of the story, with front and back matter around it.
    const third = setup({ chapters: [...front, '01-a', '02-b', 'z0-about'] });
    expect((await runToEnd(third.service)).motifAuditRan).toBe(true);
  });

  it('a failing motif audit is a warning, not a failure', async () => {
    const { service, steps } = setup({ chapters: ['01-a', '02-b'] });
    steps.runMotifAudit.mockRejectedValue(new Error('ledger locked'));
    const status = await runToEnd(service);
    expect(status).toMatchObject({ state: 'done', outcome: 'drafted', motifAuditRan: false });
    expect(status.warnings).toEqual(['Motif audit failed: ledger locked']);
  });
});

describe('ChapterDraftJobService: audit failures', () => {
  it('retries a transient audit failure and then succeeds', async () => {
    const { service, steps, sleep } = setup();
    steps.auditChapter.mockRejectedValueOnce(new Error('Request timed out')).mockResolvedValue(audit('clean', 0));
    const status = await runToEnd(service);
    expect(steps.auditChapter).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalled();
    expect(status).toMatchObject({ state: 'done', auditSeverity: 'clean', warnings: [] });
  });

  it('gives up after the retry limit and says the audit was skipped', async () => {
    const { service, steps } = setup();
    steps.auditChapter.mockRejectedValue(new Error('network error'));
    const status = await runToEnd(service);
    expect(steps.auditChapter).toHaveBeenCalledTimes(MAX_AUDIT_FIX_RETRIES);
    expect(status.state).toBe('done');
    expect(status.warnings).toEqual(['Audit/fix of 01-chapter skipped: network error']);
  });

  it('does not retry a failure that is not transient', async () => {
    const { service, steps } = setup();
    steps.auditChapter.mockRejectedValue(new Error('schema mismatch'));
    const status = await runToEnd(service);
    expect(steps.auditChapter).toHaveBeenCalledTimes(1);
    expect(status).toMatchObject({ state: 'done', outcome: 'drafted' });
    expect(status.warnings[0]).toContain('schema mismatch');
  });

  it('a failed fix keeps the chapter and the audit result, with a warning', async () => {
    const { service, steps } = setup();
    steps.auditChapter.mockResolvedValue(audit('heavy', 9));
    steps.fixChapter.mockRejectedValue(new Error('fix rejected'));
    const status = await runToEnd(service);
    expect(status).toMatchObject({ state: 'done', auditSeverity: 'heavy', fixed: false });
    expect(status.warnings[0]).toContain('fix rejected');
  });
});

describe('ChapterDraftJobService: when no chapter is drafted', () => {
  it('finishes as book-complete when Verity answers DRAFT_COMPLETE', async () => {
    const { service, steps, messages } = setup({ chapters: ['01-a'] });
    steps.sendChat.mockImplementation(async () => {
      messages.push(message('assistant', 'DRAFT_COMPLETE'));
    });
    const status = await runToEnd(service);
    expect(status).toMatchObject({ state: 'done', outcome: 'book-complete', chapterSlug: null });
    expect(steps.auditChapter).not.toHaveBeenCalled();
  });

  it('fails when the agent saved no reply', async () => {
    const { service, steps } = setup();
    steps.sendChat.mockImplementation(async () => undefined);
    const status = await runToEnd(service);
    expect(status.state).toBe('failed');
    expect(status.error).toContain('did not respond');
  });

  it('fails when the send call itself throws', async () => {
    const { service, steps } = setup();
    steps.sendChat.mockRejectedValue(new Error('spawn claude ENOENT'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const status = await runToEnd(service);
    expect(status.state).toBe('failed');
    expect(status.error).toContain('did not respond');
  });

  it('fails when Verity replied but wrote no chapter', async () => {
    const { service, steps, messages } = setup();
    steps.sendChat.mockImplementation(async () => {
      messages.push(message('assistant', 'I have updated the outline.'));
    });
    const status = await runToEnd(service);
    expect(status.state).toBe('failed');
    expect(status.error).toContain('did not write a new chapter');
    expect(status.error).toContain('I have updated the outline.');
  });

  it('quotes only the start of a long reply, on one line', async () => {
    const { service, steps, messages } = setup();
    steps.sendChat.mockImplementation(async () => {
      messages.push(message('assistant', `I need a voice profile.\n\n${'More detail. '.repeat(100)}`));
    });
    const status = await runToEnd(service);
    expect(status.error).toContain('I need a voice profile. More detail.');
    expect(status.error).not.toContain('\n');
    expect((status.error ?? '').length).toBeLessThan(450);
  });

  it('fails when the chapter list cannot be read', async () => {
    const { service, fs } = setup();
    fs.countWordsPerChapter.mockRejectedValue(new Error('EACCES'));
    const status = await runToEnd(service);
    expect(status.state).toBe('failed');
    expect(status.error).toContain('chapter list could not be read');
  });
});

describe('ChapterDraftJobService: one job per book', () => {
  it('refuses a second start while one runs, and allows one after it ends', async () => {
    const { service, steps } = setup();
    let release: () => void = () => {};
    steps.sendChat.mockImplementation(() => new Promise<void>((r) => (release = r)));

    const started = await service.start(BOOK);
    expect(started.state).toBe('running');
    await expect(service.start(BOOK)).rejects.toThrow(/already running/);

    steps.sendChat.mockImplementation(async () => undefined);
    release();
    const done = await finished(service);
    expect(done.state).toBe('failed'); // the released call saved no reply; irrelevant to the refusal

    await expect(service.start(BOOK)).resolves.toMatchObject({ state: 'running' });
    await finished(service);
  });

  it('runs jobs for different books independently', async () => {
    const { service, steps } = setup();
    let release: () => void = () => {};
    steps.sendChat.mockImplementation(() => new Promise<void>((r) => (release = r)));
    await service.start('book-a');
    await expect(service.start('book-b')).resolves.toMatchObject({ bookSlug: 'book-b', state: 'running' });
    expect(service.getStatus('book-a').state).toBe('running');
    release();
  });

  it('refuses to start while an agent is already working on the book', async () => {
    const { service, steps } = setup({ idle: () => false });
    await expect(service.start(BOOK)).rejects.toThrow(/already working/);
    expect(steps.sendChat).not.toHaveBeenCalled();
    expect(service.getStatus(BOOK).state).toBe('idle');
  });

  it('refuses two starts made in the same tick', async () => {
    const { service } = setup();
    const results = await Promise.allSettled([service.start(BOOK), service.start(BOOK)]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    await finished(service);
  });
});

describe('ChapterDraftJobService: stop', () => {
  it('aborts the draft call and ends as stopped, without auditing', async () => {
    const { service, steps, chat } = setup();
    let release: () => void = () => {};
    steps.sendChat.mockImplementation(() => new Promise<void>((r) => (release = r)));

    const done = finished(service);
    await service.start(BOOK);
    await vi.waitFor(() => expect(service.getStatus(BOOK).conversationId).toBe('conv-1'));

    service.stop(BOOK);
    expect(chat.abortStream).toHaveBeenCalledWith('conv-1');
    release();
    const status = await done;
    expect(status.state).toBe('stopped');
    expect(steps.auditChapter).not.toHaveBeenCalled();
  });

  it('a stop before the conversation is known cancels the job without spending a draft call', async () => {
    const { service, steps, chat } = setup();
    let release: () => void = () => {};
    chat.getConversations.mockImplementation(() => new Promise((r) => (release = () => r([]))));

    const done = finished(service);
    await service.start(BOOK);
    service.stop(BOOK); // the conversation id is not known yet: nothing to abort, but the flag is set
    expect(chat.abortStream).not.toHaveBeenCalled();
    release();

    const status = await done;
    expect(status.state).toBe('stopped');
    expect(steps.sendChat).not.toHaveBeenCalled();
  });

  it('a stop during the chapter-list read also cancels before drafting', async () => {
    const { service, steps, fs } = setup();
    let release: () => void = () => {};
    fs.countWordsPerChapter.mockImplementation(() => new Promise((r) => (release = () => r([]))));

    const done = finished(service);
    await service.start(BOOK);
    await vi.waitFor(() => expect(service.getStatus(BOOK).conversationId).toBe('conv-1'));
    service.stop(BOOK);
    release();

    expect((await done).state).toBe('stopped');
    expect(steps.sendChat).not.toHaveBeenCalled();
  });

  it('does nothing for a book with no running job', () => {
    const { service, chat } = setup();
    service.stop(BOOK);
    expect(chat.abortStream).not.toHaveBeenCalled();
  });
});

describe('ChapterDraftJobService: status and events', () => {
  it('reports idle for a book that has never had a job', () => {
    const { service } = setup();
    expect(service.getStatus('anything')).toMatchObject({
      bookSlug: 'anything', state: 'idle', step: null, chapterSlug: null, outcome: null, warnings: [], error: null,
    });
  });

  it('keeps the last result for a page that comes back later', async () => {
    const { service } = setup();
    await runToEnd(service);
    expect(service.getStatus(BOOK)).toMatchObject({ state: 'done', outcome: 'drafted', chapterSlug: '01-chapter' });
  });

  it('pushes each step as it happens, in order', async () => {
    const { service, steps } = setup({ chapters: ['01-a', '02-b'] });
    steps.auditChapter.mockResolvedValue(audit('heavy', 3));
    const seen: Array<string | null> = [];
    service.onChange((s) => seen.push(s.state === 'running' ? s.step : s.state));
    await runToEnd(service);
    const order = seen.filter((v, i) => v !== seen[i - 1]);
    expect(order).toEqual([null, 'drafting', 'auditing', 'fixing', 'motif-audit', 'done']);
  });

  it('gives listeners copies and stops calling one that unsubscribed', async () => {
    const { service } = setup();
    const listener = vi.fn();
    const off = service.onChange(listener);
    off();
    await runToEnd(service);
    expect(listener).not.toHaveBeenCalled();

    const captured: ChapterJobStatus[] = [];
    service.onChange((s) => captured.push(s));
    await runToEnd(service);
    captured[0].warnings.push('tampered');
    expect(service.getStatus(BOOK).warnings).toEqual([]);
  });

  it('survives a throwing listener', async () => {
    const { service } = setup();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    service.onChange(() => {
      throw new Error('boom');
    });
    await expect(runToEnd(service)).resolves.toMatchObject({ state: 'done' });
  });
});
