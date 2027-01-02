import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// A plain CommonJS script: the Docker build runs it without any compile step.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { revisionOf, versionOf } = require('../../scripts/source-revision.js') as {
  revisionOf: (gitDir: string, env: Record<string, string | undefined>) => string;
  versionOf: (gitDir: string, env: Record<string, string | undefined>, packageVersion: string) => string;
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

describe('version (#106)', () => {
  const PKG = '0.2.0';
  const C = 'c'.repeat(40);

  it('is the release tag at the built commit, not the package version', () => {
    write('HEAD', `${A}\n`);
    write('refs/tags/v1.0.0', `${A}\n`);
    write('refs/tags/v0.9.4', `${B}\n`);
    expect(versionOf(dir, {}, PKG)).toBe('1.0.0');
  });

  it('reads packed tags, lightweight and the peeled line of an annotated one', () => {
    write('HEAD', 'ref: refs/heads/main\n');
    write('refs/heads/main', `${A}\n`);
    write('packed-refs', `# pack-refs with: peeled fully-peeled sorted\n${B} refs/tags/v0.9.4\n${C} refs/tags/v1.0.0\n^${A}\n`);
    expect(versionOf(dir, {}, PKG)).toBe('1.0.0');

    write('packed-refs', `${A} refs/tags/v1.1.0-rc1\n${B} refs/tags/v1.0.0\n^${C}\n`);
    expect(versionOf(dir, {}, PKG)).toBe('1.1.0-rc1');
  });

  it('takes the highest tag on the commit, and a release over its candidates', () => {
    write('HEAD', `${A}\n`);
    write('refs/tags/v1.0.0-rc1', `${A}\n`);
    write('refs/tags/v1.0.0-rc2', `${A}\n`);
    expect(versionOf(dir, {}, PKG)).toBe('1.0.0-rc2');
    write('refs/tags/v1.0.0', `${A}\n`);
    write('refs/tags/v0.10.0', `${A}\n`);
    expect(versionOf(dir, {}, PKG)).toBe('1.0.0');
  });

  it('ignores tags that are not releases and an annotated loose tag it cannot follow', () => {
    write('HEAD', `${A}\n`);
    write('refs/tags/backup-before-merge', `${A}\n`);
    write('refs/tags/v1.0.0', `${B}\n`);
    expect(versionOf(dir, {}, PKG)).toBe(`${PKG}+${A.slice(0, 7)}`);
  });

  it('falls back to the package version and commit when no tag matches, or just the package version', () => {
    write('HEAD', `${A}\n`);
    expect(versionOf(dir, {}, PKG)).toBe('0.2.0+aaaaaaa');
    expect(versionOf(path.join(dir, 'none'), {}, PKG)).toBe(PKG);
  });

  it('prefers SPUR_VERSION, drops a leading v, and gives nothing for a value that is not a version', () => {
    write('HEAD', `${A}\n`);
    write('refs/tags/v1.0.0', `${A}\n`);
    expect(versionOf(dir, { SPUR_VERSION: 'v2.0.0-rc1' }, PKG)).toBe('2.0.0-rc1');
    expect(versionOf(dir, { SPUR_VERSION: '1.2' }, PKG)).toBe('');
    expect(versionOf(dir, { SPUR_VERSION: '1.0.0-rc.1' }, PKG)).toBe('');
  });
});
