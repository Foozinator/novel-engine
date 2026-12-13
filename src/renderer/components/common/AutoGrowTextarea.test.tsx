import { describe, it, expect, afterEach, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { AutoGrowTextarea } from './AutoGrowTextarea';

// jsdom has no layout, so give the textarea a line height and a content height we control.
let contentHeight = 0;

function stubLayout(): void {
  vi.spyOn(window, 'getComputedStyle').mockReturnValue({
    lineHeight: '20px',
    paddingTop: '8px',
    paddingBottom: '8px',
    borderTopWidth: '1px',
    borderBottomWidth: '1px',
  } as unknown as CSSStyleDeclaration);
  vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockImplementation(() => contentHeight);
}

function Harness({ min, max }: { min?: number; max?: number }) {
  const [value, setValue] = useState('');
  return <AutoGrowTextarea aria-label="reply" value={value} onChange={(e) => setValue(e.target.value)} minLines={min} maxLines={max} />;
}

afterEach(() => {
  vi.restoreAllMocks();
  contentHeight = 0;
});

describe('AutoGrowTextarea (#194)', () => {
  it('starts five lines tall by default: 5 x 20px + 16px padding + 2px border', () => {
    stubLayout();
    contentHeight = 18; // empty: one line of content
    render(<Harness />);

    const box = screen.getByLabelText('reply') as HTMLTextAreaElement;
    expect(box.style.height).toBe('118px');
    expect(box.rows).toBe(5);
  });

  it('grows with its content between the minimum and the maximum', () => {
    stubLayout();
    render(<Harness />);
    const box = screen.getByLabelText('reply') as HTMLTextAreaElement;

    contentHeight = 8 * 20 + 16; // eight lines of text
    fireEvent.change(box, { target: { value: 'x' } });

    expect(box.style.height).toBe(`${8 * 20 + 16 + 2}px`);
    expect(box.style.overflowY).toBe('hidden');
  });

  it('stops at fourteen lines and scrolls', () => {
    stubLayout();
    render(<Harness />);
    const box = screen.getByLabelText('reply') as HTMLTextAreaElement;

    contentHeight = 30 * 20 + 16;
    fireEvent.change(box, { target: { value: 'x' } });

    expect(box.style.height).toBe(`${14 * 20 + 16 + 2}px`);
    expect(box.style.overflowY).toBe('auto');
  });

  it('honors custom minLines and maxLines', () => {
    stubLayout();
    contentHeight = 10;
    render(<Harness min={3} max={4} />);

    expect((screen.getByLabelText('reply') as HTMLTextAreaElement).style.height).toBe(`${3 * 20 + 18}px`);
  });
});
