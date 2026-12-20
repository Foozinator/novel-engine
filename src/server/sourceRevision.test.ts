import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// A plain CommonJS script: the Docker build runs it without any compile step.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { revisionOf } = require('../../scripts/source-revision.js') as {
  revisionOf: (gitDir: string, env: Record<string, string | undefined>) => string;
};

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spur-git-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const write = (name: string, text: string): void => {
  fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
  fs.writeFileSync(path.join(dir, name), text);
};

describe('source-revision', () => {
  it('reads a detached HEAD', () => {
    write('HEAD', `${A}\n`);
    expect(revisionOf(dir, {})).toBe(A);
  });

  it('follows a branch to its loose ref, then to packed-refs', () => {
    write('HEAD', 'ref: refs/heads/main\n');
    write('refs/heads/main', `${A}\n`);
    expect(revisionOf(dir, {})).toBe(A);

    fs.rmSync(path.join(dir, 'refs'), { recursive: true });
    write('packed-refs', `# pack-refs\n${B} refs/heads/other\n${B} refs/heads/main\n`);
    expect(revisionOf(dir, {})).toBe(B);
  });

  it('gives nothing for a missing folder, a bad ref or a path out of the folder', () => {
    expect(revisionOf(path.join(dir, 'none'), {})).toBe('');
    write('HEAD', 'ref: refs/heads/../../etc/passwd\n');
    expect(revisionOf(dir, {})).toBe('');
    write('HEAD', 'ref: refs/heads/gone\n');
    expect(revisionOf(dir, {})).toBe('');
  });

  it('prefers SPUR_REVISION, and ignores one that is not a full commit id', () => {
    write('HEAD', `${A}\n`);
    expect(revisionOf(dir, { SPUR_REVISION: B.toUpperCase() })).toBe(B);
    expect(revisionOf(dir, { SPUR_REVISION: 'main' })).toBe('');
  });
});
