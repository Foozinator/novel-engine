import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useBookStore } from '../../stores/bookStore';
import * as companion from '../Workbench/CompanionPane';
import { MessageBubble } from './MessageBubble';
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

  it('lists tool activity with a pluralised file count', () => {
    render(
      <MessageBubble
        message={makeMessage({ role: 'assistant' })}
        toolActivity={['chapters/01-a/draft.md', 'source/story-bible.md']}
      />,
    );

    expect(screen.getByText('2 files written')).toBeInTheDocument();
    expect(screen.getByText('chapters/01-a/draft.md')).toBeInTheDocument();
    expect(screen.getByText('source/story-bible.md')).toBeInTheDocument();
  });

  it('uses the singular label for a single written file', () => {
    render(
      <MessageBubble
        message={makeMessage({ role: 'assistant' })}
        toolActivity={['source/pitch.md']}
      />,
    );

    expect(screen.getByText('1 file written')).toBeInTheDocument();
  });

  it('hides the tool activity panel when there is none', () => {
    render(<MessageBubble message={makeMessage({ role: 'assistant' })} toolActivity={[]} />);
    expect(screen.queryByText(/files? written/)).toBeNull();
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
