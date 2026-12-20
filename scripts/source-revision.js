#!/usr/bin/env node

/**
 * Prints the git commit the build is made from, or nothing (#94).
 *
 * The container build has no `git` and no full `.git` folder, so this reads the
 * few files the Dockerfile copies in: HEAD, packed-refs and refs/. The server
 * uses the result to link to the source of the running version (AGPL section 13).
 *
 * Usage: node scripts/source-revision.js [git-dir]   (default: ./.git)
 * `SPUR_REVISION` (a full commit id) wins over anything on disk.
 */

const fs = require('fs');
const path = require('path');

const SHA = /^[0-9a-f]{40}$/;

function read(file) {
  try {
    return fs.readFileSync(file, 'utf-8').trim();
  } catch {
    return '';
  }
}

function revisionOf(gitDir, env) {
  const given = (env.SPUR_REVISION || '').trim().toLowerCase();
  if (given) return SHA.test(given) ? given : '';

  const head = read(path.join(gitDir, 'HEAD'));
  if (SHA.test(head)) return head;
  const ref = /^ref:\s*(refs\/[A-Za-z0-9._\/-]+)$/.exec(head)?.[1];
  if (!ref || ref.includes('..')) return '';

  const loose = read(path.join(gitDir, ref));
  if (SHA.test(loose)) return loose;
  for (const line of read(path.join(gitDir, 'packed-refs')).split('\n')) {
    const [sha, name] = line.split(' ');
    if (name === ref && SHA.test(sha)) return sha;
  }
  return '';
}

module.exports = { revisionOf };

if (require.main === module) {
  process.stdout.write(revisionOf(path.resolve(process.argv[2] || '.git'), process.env));
}
