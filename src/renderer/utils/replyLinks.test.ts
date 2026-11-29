// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  chapterSlugForNumber,
  findReplyReferences,
  findTaskLine,
  linkifyReplyHtml,
  refFromElement,
} from './replyLinks';

const refs = (text: string) => findReplyReferences(text).map((m) => m.ref);

describe('findReplyReferences', () => {
  it('finds a book file path', () => {
    expect(refs('See source/story-bible.md for the rules.')).toEqual([
      { kind: 'file', path: 'source/story-bible.md' },
    ]);
  });

  it('reads a line after the path in the usual forms', () => {
    expect(refs('chapters/02-the-burger/draft.md:40')).toEqual([
      { kind: 'file', path: 'chapters/02-the-burger/draft.md', line: 40 },
    ]);
    expect(refs('chapters/02-x/draft.md, line 40')).toEqual([
      { kind: 'file', path: 'chapters/02-x/draft.md', line: 40 },
    ]);
    expect(refs('chapters/02-x/draft.md (line 40)')).toEqual([
      { kind: 'file', path: 'chapters/02-x/draft.md', line: 40 },
    ]);
    expect(refs('chapters/02-x/draft.md:40-52')).toEqual([
      { kind: 'file', path: 'chapters/02-x/draft.md', line: 40 },
    ]);
  });

  it('does not take a sentence-ending period as part of the path', () => {
    const text = 'It lives in source/pitch.md.';
    const [match] = findReplyReferences(text);
    expect(match.ref).toEqual({ kind: 'file', path: 'source/pitch.md' });
    expect(text.slice(match.start, match.end)).toBe('source/pitch.md');
  });

  it('ignores bare file names, URLs, absolute paths and parent paths', () => {
    expect(refs('Edit README.md')).toEqual([]);
    expect(refs('https://example.com/docs/page.md')).toEqual([]);
    expect(refs('/home/me/books/x/chapters/01-a/draft.md')).toEqual([]);
    expect(refs('../secrets/keys.md')).toEqual([]);
  });

  it('finds chapter plus line', () => {
    expect(refs('ch 12, line 40')).toEqual([{ kind: 'chapter', chapter: 12, line: 40 }]);
    expect(refs('Chapter 3 line 7')).toEqual([{ kind: 'chapter', chapter: 3, line: 7 }]);
    expect(refs('ch. 5 (line 9)')).toEqual([{ kind: 'chapter', chapter: 5, line: 9 }]);
    expect(refs('ch12:40')).toEqual([{ kind: 'chapter', chapter: 12, line: 40 }]);
    expect(refs('Chapter 4, lines 10-14')).toEqual([{ kind: 'chapter', chapter: 4, line: 10 }]);
  });

  it('leaves a chapter mention without a line alone', () => {
    expect(refs('Chapter 3 introduces the villain.')).toEqual([]);
    expect(refs('much 3 line 4')).toEqual([]);
  });

  it('finds Task N', () => {
    expect(refs('Task 18 is blocked by Task 2.')).toEqual([
      { kind: 'task', task: 18 },
      { kind: 'task', task: 2 },
    ]);
  });

  it('keeps matches in order', () => {
    const found = findReplyReferences('Task 3 then ch 2, line 5 then a/b.md');
    expect(found.map((m) => m.ref.kind)).toEqual(['task', 'chapter', 'file']);
  });
});

describe('linkifyReplyHtml', () => {
  it('wraps references and keeps the text unchanged', () => {
    const html = linkifyReplyHtml('<p>Fix ch 12, line 40 (Task 7).</p>');
    const div = document.createElement('div');
    div.innerHTML = html;
    expect(div.textContent).toBe('Fix ch 12, line 40 (Task 7).');
    const links = [...div.querySelectorAll('a[data-ne-ref]')];
    expect(links.map((a) => a.textContent)).toEqual(['ch 12, line 40', 'Task 7']);
    expect(refFromElement(links[0])).toEqual({ kind: 'chapter', chapter: 12, line: 40 });
    expect(refFromElement(links[1])).toEqual({ kind: 'task', task: 7 });
  });

  it('links a path inside inline code', () => {
    const html = linkifyReplyHtml('<p><code>source/pitch.md</code></p>');
    expect(html).toContain('<code><a href="#"');
    expect(html).toContain('data-path="source/pitch.md"');
  });

  it('skips code blocks and existing links', () => {
    const html = '<pre><code>Task 1 source/pitch.md</code></pre><p><a href="x">Task 2</a></p>';
    expect(linkifyReplyHtml(html)).toBe(html);
  });

  it('returns the input when nothing matches', () => {
    expect(linkifyReplyHtml('<p>Nothing here.</p>')).toBe('<p>Nothing here.</p>');
    expect(linkifyReplyHtml('')).toBe('');
  });
});

describe('chapterSlugForNumber', () => {
  const slugs = ['00-01-title-page', '01-the-start', '02-the-burger', '12-the-end', 'z01-about'];
  it('matches the numeric prefix of body chapters', () => {
    expect(chapterSlugForNumber(2, slugs)).toBe('02-the-burger');
    expect(chapterSlugForNumber(12, slugs)).toBe('12-the-end');
  });
  it('returns null when there is no such chapter', () => {
    expect(chapterSlugForNumber(9, slugs)).toBeNull();
    expect(chapterSlugForNumber(0, slugs)).toBeNull();
  });
});

describe('findTaskLine', () => {
  const plan = [
    '# Plan',
    '',
    '## Phase 0',
    '- [ ] **1. Decide POV**',
    '  - Option A',
    '- [x] **2. Fix names**',
    '- [ ] **12. Late**',
  ].join('\n');
  it('finds the checkbox line of a task', () => {
    expect(findTaskLine(plan, 1)).toBe(4);
    expect(findTaskLine(plan, 2)).toBe(6);
    expect(findTaskLine(plan, 12)).toBe(7);
  });
  it('does not confuse 1 with 12, and returns null for a missing task', () => {
    expect(findTaskLine('- [ ] **12. Late**', 1)).toBeNull();
    expect(findTaskLine(plan, 99)).toBeNull();
  });
});
