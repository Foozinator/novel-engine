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
 *
 * With `--version` it prints the version the web build shows in Settings → About
 * instead (#106). `package.json` says 0.2.0 on every tag (only the installer CI
 * rewrites it), so the container takes the version from the release tag at the
 * built commit. Order: `SPUR_VERSION` (1.2.3 or 1.2.3-rc1, a leading `v` is
 * dropped), else the highest release tag on the commit, else `<package version>+
 * <first 7 characters of the commit>`, else the package version. A `SPUR_VERSION`
 * that isn't a version makes the script fail, so a typo stops the build.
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

// The shape release.yml accepts: 1.2.3, or 1.2.3-rc1 (one alphanumeric word, no dots).
const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z]+))?$/;

/** Names of the `refs/tags/` files under `dir`, as `v1.2.3`, with the commit id each holds. */
function looseTags(dir, prefix = '', depth = 0) {
  const found = [];
  if (depth > 4) return found;
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const e of entries) {
    if (e.isDirectory()) found.push(...looseTags(path.join(dir, e.name), `${prefix}${e.name}/`, depth + 1));
    else if (e.isFile()) found.push([`${prefix}${e.name}`, read(path.join(dir, e.name))]);
  }
  return found;
}

/**
 * Release tags (`v1.2.3`, `1.2.3-rc1`) that point at `revision`. Reads loose tags
 * and packed-refs, including the peeled line after an annotated tag. A loose
 * annotated tag names a tag object, which can't be followed without the object
 * store, so it is skipped: release.yml makes lightweight tags.
 */
function tagsAt(gitDir, revision) {
  const names = [];
  for (const [name, sha] of looseTags(path.join(gitDir, 'refs', 'tags'))) {
    if (sha === revision) names.push(name);
  }
  let last = '';
  for (const line of read(path.join(gitDir, 'packed-refs')).split('\n')) {
    if (line.startsWith('^')) {
      if (last && line.slice(1).trim() === revision) names.push(last);
      continue;
    }
    last = '';
    const [sha, ref] = line.split(' ');
    const name = ref && ref.startsWith('refs/tags/') ? ref.slice('refs/tags/'.length) : '';
    if (!name) continue;
    if (sha === revision) names.push(name);
    else last = name;
  }
  return names;
}

/** Highest first; a release outranks its own release candidates. */
function compareVersions(a, b) {
  const x = VERSION.exec(a);
  const y = VERSION.exec(b);
  for (let i = 1; i <= 3; i += 1) {
    if (Number(x[i]) !== Number(y[i])) return Number(y[i]) - Number(x[i]);
  }
  if (!x[4] !== !y[4]) return x[4] ? 1 : -1;
  return (x[4] || '') < (y[4] || '') ? 1 : -1;
}

/** The version to show for this build. See the header for the order. */
function versionOf(gitDir, env, packageVersion) {
  const given = (env.SPUR_VERSION || '').trim().replace(/^v/, '');
  if (given) return VERSION.test(given) ? given : '';

  const revision = revisionOf(gitDir, env);
  if (revision) {
    const tags = tagsAt(gitDir, revision)
      .map((t) => t.replace(/^v/, ''))
      .filter((t) => VERSION.test(t))
      .sort(compareVersions);
    if (tags.length > 0) return tags[0];
    return `${packageVersion}+${revision.slice(0, 7)}`;
  }
  return packageVersion;
}

module.exports = { revisionOf, versionOf };

if (require.main === module) {
  const args = process.argv.slice(2);
  const wantVersion = args.includes('--version');
  const gitDir = path.resolve(args.find((a) => !a.startsWith('--')) || '.git');
  if (wantVersion) {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf-8'));
    const version = versionOf(gitDir, process.env, pkg.version);
    if (!version) {
      process.stderr.write(`SPUR_VERSION must look like 1.2.3 or 1.2.3-rc1 (got "${process.env.SPUR_VERSION}").\n`);
      process.exit(1);
    }
    process.stdout.write(version);
  } else {
    process.stdout.write(revisionOf(gitDir, process.env));
  }
}
