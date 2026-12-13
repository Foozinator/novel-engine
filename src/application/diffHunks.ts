import { structuredPatch } from 'diff';
import type { DiffHunk, DiffLine, DiffLineType } from '@domain/types';

export function computeDiff(oldContent: string, newContent: string, fileName: string): DiffHunk[] {
  const patch = structuredPatch(
    fileName,
    fileName,
    oldContent,
    newContent,
    '', // old header
    '', // new header
    { context: 3 }, // 3 lines of context around changes
  );

  return patch.hunks.map((hunk) => {
    const lines: DiffLine[] = [];
    let oldLine = hunk.oldStart;
    let newLine = hunk.newStart;

    for (const rawLine of hunk.lines) {
      const prefix = rawLine[0];
      const text = rawLine.slice(1);

      if (prefix === '-') {
        lines.push({
          type: 'remove' as DiffLineType,
          content: text,
          oldLineNumber: oldLine,
          newLineNumber: undefined,
        });
        oldLine++;
      } else if (prefix === '+') {
        lines.push({
          type: 'add' as DiffLineType,
          content: text,
          oldLineNumber: undefined,
          newLineNumber: newLine,
        });
        newLine++;
      } else {
        // Context line (space prefix or no prefix)
        lines.push({
          type: 'context' as DiffLineType,
          content: text,
          oldLineNumber: oldLine,
          newLineNumber: newLine,
        });
        oldLine++;
        newLine++;
      }
    }

    return {
      oldStart: hunk.oldStart,
      oldLines: hunk.oldLines,
      newStart: hunk.newStart,
      newLines: hunk.newLines,
      lines,
    };
  });
}
