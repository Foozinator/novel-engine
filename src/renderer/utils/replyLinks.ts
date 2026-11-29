/**
 * Reference parser for chat replies (#117). Finds three forms in the text an
 * agent wrote and turns them into links without changing that text:
 *
 *   - a book file path, optionally with a line: `chapters/02-x/draft.md:40`
 *   - a chapter plus line: "ch 12, line 40", "Chapter 12 line 40", "ch12:40"
 *   - a task: "Task 18" (opens `source/project-tasks.md` at its checkbox line)
 *
 * Pure functions plus one DOM pass (`linkifyReplyHtml`). Resolving a
 * reference to a pane lives in `openReference.ts`.
 */

export type ReplyReference =
  | { kind: 'file'; path: string; line?: number }
  | { kind: 'chapter'; chapter: number; line: number }
  | { kind: 'task'; task: number };

export type ReplyReferenceMatch = { start: number; end: number; ref: ReplyReference };

const FILE_EXT = 'md|json|txt|csv|html|xml|yaml|yml';

// Paths need a directory part, so "README.md" in prose stays plain text. The
// lookbehind rejects the middle of absolute paths, URLs and longer words.
const FILE_RE = new RegExp(
  `(?<![\\w/.\\-:@~])((?:\\.\\/)?(?:[\\w.\\-]+\\/)+[\\w.\\-]+\\.(?:${FILE_EXT}))(?![\\w/])` +
    // Optional line: ":40", ", line 40", " (line 40)", ":40-52"
    `(?::(\\d+)(?:[-–]\\d+)?|[,\\s]*\\(?\\s*lines?\\s+(\\d+)(?:\\s*[-–]\\s*\\d+)?)?`,
  'gi',
);

const CHAPTER_RE =
  /(?<![\w])ch(?:apter)?\.?\s*(\d+)(?:\s*[,:;]?\s*\(?\s*(?:lines?|ln)\.?\s*#?(\d+)(?:\s*[-–]\s*\d+)?|:(\d+))/gi;

const TASK_RE = /(?<![\w])Task\s+(\d+)(?![\d.]*\d)/g;

/** Find every reference in `text`, in order, without overlaps. */
export function findReplyReferences(text: string): ReplyReferenceMatch[] {
  const found: ReplyReferenceMatch[] = [];

  for (const m of text.matchAll(FILE_RE)) {
    const path = m[1].replace(/^\.\//, '');
    if (path.split('/').includes('..')) continue;
    const lineText = m[2] ?? m[3];
    const ref: ReplyReference = { kind: 'file', path };
    if (lineText) ref.line = parseInt(lineText, 10);
    found.push({ start: m.index, end: m.index + m[0].length, ref });
  }
  for (const m of text.matchAll(CHAPTER_RE)) {
    found.push({
      start: m.index,
      end: m.index + m[0].length,
      ref: { kind: 'chapter', chapter: parseInt(m[1], 10), line: parseInt(m[2] ?? m[3], 10) },
    });
  }
  for (const m of text.matchAll(TASK_RE)) {
    found.push({
      start: m.index,
      end: m.index + m[0].length,
      ref: { kind: 'task', task: parseInt(m[1], 10) },
    });
  }

  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const result: ReplyReferenceMatch[] = [];
  for (const match of found) {
    if (result.length > 0 && match.start < result[result.length - 1].end) continue;
    result.push(match);
  }
  return result;
}

/** Attributes carried on a reply link, read back by `refFromElement`. */
function refToAttrs(ref: ReplyReference): Record<string, string> {
  switch (ref.kind) {
    case 'file':
      return {
        'data-ne-ref': 'file',
        'data-path': ref.path,
        ...(ref.line ? { 'data-line': String(ref.line) } : {}),
      };
    case 'chapter':
      return { 'data-ne-ref': 'chapter', 'data-chapter': String(ref.chapter), 'data-line': String(ref.line) };
    case 'task':
      return { 'data-ne-ref': 'task', 'data-task': String(ref.task) };
  }
}

/** Read a reference back from a clicked link; null when it isn't one of ours. */
export function refFromElement(el: Element | null): ReplyReference | null {
  const link = el?.closest('a[data-ne-ref]');
  if (!link) return null;
  const line = link.getAttribute('data-line');
  switch (link.getAttribute('data-ne-ref')) {
    case 'file': {
      const path = link.getAttribute('data-path');
      return path ? { kind: 'file', path, ...(line ? { line: parseInt(line, 10) } : {}) } : null;
    }
    case 'chapter': {
      const chapter = link.getAttribute('data-chapter');
      return chapter && line ? { kind: 'chapter', chapter: parseInt(chapter, 10), line: parseInt(line, 10) } : null;
    }
    case 'task': {
      const task = link.getAttribute('data-task');
      return task ? { kind: 'task', task: parseInt(task, 10) } : null;
    }
    default:
      return null;
  }
}

/**
 * Wrap references in already-rendered (sanitized) reply HTML with
 * `<a href="#" data-ne-ref=…>`. Text inside existing links and code blocks is
 * left alone; inline `code` is linked, since agents often quote paths in
 * backticks. Link text is the matched text, unchanged.
 */
export function linkifyReplyHtml(html: string): string {
  if (!html) return html;
  const template = document.createElement('template');
  template.innerHTML = html;

  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = (node as Text).parentElement;
    if (parent?.closest('a, pre')) continue;
    textNodes.push(node as Text);
  }

  let changed = false;
  for (const node of textNodes) {
    const text = node.data;
    const matches = findReplyReferences(text);
    if (matches.length === 0) continue;
    changed = true;
    const fragment = document.createDocumentFragment();
    let cursor = 0;
    for (const { start, end, ref } of matches) {
      if (start > cursor) fragment.append(text.slice(cursor, start));
      const a = document.createElement('a');
      a.setAttribute('href', '#');
      a.className = 'ne-reply-link';
      for (const [name, value] of Object.entries(refToAttrs(ref))) a.setAttribute(name, value);
      a.textContent = text.slice(start, end);
      fragment.append(a);
      cursor = end;
    }
    if (cursor < text.length) fragment.append(text.slice(cursor));
    node.replaceWith(fragment);
  }
  return changed ? template.innerHTML : html;
}

/** Chapter number → slug among book chapters ("02-the-burger" is chapter 2). */
export function chapterSlugForNumber(chapter: number, slugs: string[]): string | null {
  return (
    slugs.find((slug) => {
      const m = slug.match(/^(\d+)-/);
      // "00-01-title-page" is front matter, not chapter 0.
      return m !== null && chapter > 0 && parseInt(m[1], 10) === chapter;
    }) ?? null
  );
}

/** 1-based line of Task N's `- [ ] **N.` checkbox line, or null. */
export function findTaskLine(content: string, task: number): number | null {
  const re = new RegExp(`^\\s*[-*]\\s+\\[[ xX]\\]\\s+\\*\\*${task}\\.`);
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const index = lines.findIndex((line) => re.test(line));
  return index === -1 ? null : index + 1;
}
