import { describe, it, expect, vi } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import type { DraftChapterChange, DraftSummary } from '@domain/types';
import { DraftsTab } from './DraftsTab';
import { useBookStore } from '../../../stores/bookStore';
import { useFileChangeStore } from '../../../stores/fileChangeStore';
import { renderApp } from '../../../../test/renderWithState';
import { resetStoresBeforeEach } from '../../../../test/resetStores';

resetStoresBeforeEach(useBookStore, useFileChangeStore);

const DRAFTS: DraftSummary[] = [
  { draft: 2, reason: 'Before Revision', takenAt: '2026-01-02T10:00:00Z', chapters: 2, words: 1500 },
  { draft: 1, reason: 'Imported manuscript', takenAt: '2026-01-01T10:00:00Z', chapters: 2, words: 1400 },
];

const CHANGES: DraftChapterChange[] = [
  { slug: '01-one', change: 'changed', fromWords: 700, toWords: 720 },
  { slug: '02-two', change: 'same', fromWords: 700, toWords: 700 },
  { slug: '03-three', change: 'added', fromWords: 0, toWords: 300 },
];

function renderDrafts(drafts: DraftSummary[] = DRAFTS) {
  const bridge = {
    list: vi.fn(async () => drafts),
    compare: vi.fn(async () => CHANGES),
    diff: vi.fn(async () => ({ hunks: [], totalAdditions: 0, totalDeletions: 0 })),
    restore: vi.fn(async () => ({ restored: ['01-one'], removed: ['03-three'], savedAs: 3 })),
  };
  renderApp(<DraftsTab />, {
    stores: [[useBookStore, { activeSlug: 'book-a' }]],
    bridge: { drafts: bridge },
  });
  return bridge;
}

describe('DraftsTab', () => {
  it('says when drafts are saved if there are none', async () => {
    renderDrafts([]);

    expect(await screen.findByText(/No drafts yet/)).toBeInTheDocument();
  });

  it('lists drafts with why they were taken and their size', async () => {
    renderDrafts();

    expect(await screen.findByText('Draft 2')).toBeInTheDocument();
    expect(screen.getByText('Imported manuscript')).toBeInTheDocument();
    expect(screen.getByText(/1,500 words/)).toBeInTheDocument();
  });

  it('compares a draft with the manuscript, listing only chapters that differ', async () => {
    const bridge = renderDrafts();

    fireEvent.click((await screen.findAllByRole('button', { name: 'Compare' }))[1]);

    expect(await screen.findByText('01-one')).toBeInTheDocument();
    expect(screen.getByText('Changed, +20 words')).toBeInTheDocument();
    expect(screen.getByText('New, 300 words')).toBeInTheDocument();
    expect(screen.queryByText('02-two')).not.toBeInTheDocument();
    expect(screen.getByText('1 chapter unchanged.')).toBeInTheDocument();
    expect(bridge.compare).toHaveBeenCalledWith('book-a', 1, 'current');

    fireEvent.click(screen.getByText('01-one'));
    expect(await screen.findByText('No differences found')).toBeInTheDocument();
    expect(bridge.diff).toHaveBeenCalledWith('book-a', 1, 'current', '01-one');
  });

  it('says what a restore will do before doing it', async () => {
    const bridge = renderDrafts();

    fireEvent.click((await screen.findAllByRole('button', { name: 'Restore' }))[0]);

    expect(await screen.findByText(/1 chapter not in Draft 2 will be removed: 03-three/)).toBeInTheDocument();
    expect(bridge.restore).not.toHaveBeenCalled();

    const buttons = screen.getAllByRole('button', { name: 'Restore' });
    fireEvent.click(buttons[1]);

    expect(await screen.findByText(/The text from before is Draft 3/)).toBeInTheDocument();
    expect(bridge.restore).toHaveBeenCalledWith('book-a', 2);
  });
});
