import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useBookStore } from '../../stores/bookStore';
import * as companion from '../Workbench/CompanionPane';
import { MessageBubble } from './MessageBubble';
import type { FileAccess, Message, RunToolReport } from '@domain/types';
import { installNovelEngineMock, makeMessage } from '../../../test/novelEngineMock';

beforeEach(() => {
  installNovelEngineMock();
});

describe('MessageBubble', () => {
  it('renders a user message as plain right-aligned text (no markdown)', () => {
    render(
      <MessageBubble message={makeMessage({ role: 'user', content: '**not bold**' })} />,
    );

    // Markdown is NOT parsed for user messages — literal asterisks remain.
    expect(screen.getByText('**not bold**')).toBeInTheDocument();
    expect(document.querySelector('strong')).toBeNull();
    expect(document.querySelector('.justify-end')).not.toBeNull();
  });

  it('renders assistant content as parsed markdown', () => {
    render(
      <MessageBubble
        message={makeMessage({ role: 'assistant', content: 'A **bold** word' })}
      />,
    );

    const strong = document.querySelector('strong');
    expect(strong).not.toBeNull();
    expect(strong).toHaveTextContent('bold');
    expect(document.querySelector('.justify-start')).not.toBeNull();
  });

  it('shows a collapsed thinking block with a token estimate when the message has thinking', () => {
    // 400 chars / CHARS_PER_TOKEN (4) = 100 tokens
    const thinking = 'x'.repeat(400);
    render(
      <MessageBubble message={makeMessage({ role: 'assistant', thinking })} />,
    );

    expect(screen.getByText('Agent Thinking')).toBeInTheDocument();
    expect(screen.getByText('~100 tokens')).toBeInTheDocument();
  });

  it('omits the thinking block when thinking is empty', () => {
    render(<MessageBubble message={makeMessage({ role: 'assistant' })} />);
    expect(screen.queryByText('Agent Thinking')).toBeNull();
  });

  describe('files used (#244)', () => {
    const report = (files: FileAccess[], extra: Partial<RunToolReport> = {}): Message =>
      makeMessage({ role: 'assistant', toolReport: { failures: [], subagents: [], files, ...extra } });
    const file = (toolId: string, kind: FileAccess['kind'], path: string): FileAccess => ({ toolId, kind, path });

    it('shows reads and writes on one collapsed line, grouped by folder', () => {
      render(
        <MessageBubble
          message={report([
            file('1', 'read', 'series/saga/series-bible.md'),
            file('2', 'read', 'source/voice-profile.md'),
            file('3', 'read', 'source/voice-profile.md'),
            file('4', 'supplied', 'chapters/01-a/draft.md'),
            file('5', 'write', 'chapters/02-b/draft.md'),
            file('6', 'write', 'about.json'),
          ])}
        />,
      );

      const summary = screen.getByText('Read 3 · Wrote 2');
      expect(summary.closest('details')).not.toHaveAttribute('open');
      const text = screen.getByTestId('file-activity').textContent;
      expect(text).toContain('source/voice-profile.md×2');
      expect(text).toContain('Chapters01-a/draft.mdsupplied');
      expect(text).toContain('Seriessaga/series-bible.md');
      expect(text).toContain('Otherabout.json');
      // The tool-problem box is for failures, not ordinary reads.
      expect(screen.queryByTestId('tool-report')).toBeNull();
    });

    it('shows no row for a reply that used no files', () => {
      render(<MessageBubble message={report([])} />);
      expect(screen.queryByTestId('file-activity')).toBeNull();
    });

    it('says so when the provider does not report reads', () => {
      render(<MessageBubble message={report([file('1', 'write', 'source/pitch.md')], { readsUnreported: true })} />);
      expect(screen.getByText('Wrote 1')).toBeInTheDocument();
      expect(screen.getByText(/this provider doesn't report them/)).toBeInTheDocument();
    });
  });

  describe('reply links (#117)', () => {
    beforeEach(() => {
      useBookStore.setState({
        activeSlug: 'my-book',
        chapters: [
          { slug: '01-a', wordCount: 1 },
          { slug: '12-the-end', wordCount: 1 },
        ],
      });
    });

    it('opens a chapter and line from "ch 12, line 40"', () => {
      const open = vi.spyOn(companion, 'openCompanionLocation').mockImplementation(() => {});
      render(<MessageBubble message={makeMessage({ role: 'assistant', content: 'Cut it at ch 12, line 40.' })} />);
      fireEvent.click(screen.getByText('ch 12, line 40'));
      expect(open).toHaveBeenCalledWith('chapters/12-the-end/draft.md', 40);
      open.mockRestore();
    });

    it('opens a file path at its line', () => {
      const open = vi.spyOn(companion, 'openCompanionLocation').mockImplementation(() => {});
      render(<MessageBubble message={makeMessage({ role: 'assistant', content: 'See `source/story-bible.md:12`.' })} />);
      fireEvent.click(screen.getByText('source/story-bible.md:12'));
      expect(open).toHaveBeenCalledWith('source/story-bible.md', 12);
      open.mockRestore();
    });

    it('opens project-tasks.md at the task checkbox line', async () => {
      const mock = installNovelEngineMock();
      mock.files.read.mockResolvedValue('# Plan\n\n- [ ] **1. A**\n- [ ] **2. B**\n');
      const open = vi.spyOn(companion, 'openCompanionLocation').mockImplementation(() => {});
      render(<MessageBubble message={makeMessage({ role: 'assistant', content: 'Start with Task 2.' })} />);
      fireEvent.click(screen.getByText('Task 2'));
      await vi.waitFor(() => expect(open).toHaveBeenCalledWith('source/project-tasks.md', 4));
      open.mockRestore();
    });

    it('leaves references as plain text when no book is open', () => {
      useBookStore.setState({ activeSlug: '' });
      render(<MessageBubble message={makeMessage({ role: 'assistant', content: 'Task 2 in ch 3, line 4' })} />);
      expect(document.querySelector('a[data-ne-ref]')).toBeNull();
    });
  });
});
