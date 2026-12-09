import type { IFileSystemService, IRunLogService } from '@domain/interfaces';
import type { RunEventBody } from '@domain/types';
import { PHASE_TYPES, phaseTypeOutputs } from '@domain/constants';
import { archiveGroup, archivePath, archiveVersions } from './archives';
import { countWords, sha256Text } from './runLog';

/**
 * Archive-before-overwrite for every run type (#87).
 *
 * The app keeps each earlier version of a run's outputs as `-vN` files and
 * says so in the run log (`archived` events), so a report can be found by
 * the run that produced it.
 */

async function read(fs: IFileSystemService, bookSlug: string, path: string): Promise<string | null> {
  try {
    return await fs.readFile(bookSlug, path);
  } catch {
    return null;
  }
}

/**
 * Note the newest archive of each path in the log, unless it is noted
 * already. The content hash is read from the archive file itself.
 */
export async function recordArchives(
  fs: IFileSystemService,
  runLog: IRunLogService,
  bookSlug: string,
  paths: readonly string[],
): Promise<void> {
  const found: { path: string; to: string; sha256: string }[] = [];
  for (const path of paths) {
    const versions = await archiveVersions(fs, bookSlug, path);
    const newest = versions[versions.length - 1];
    if (newest === undefined) continue;
    const to = archivePath(path, newest);
    const content = await read(fs, bookSlug, to);
    if (content !== null) found.push({ path, to, sha256: sha256Text(content) });
  }
  if (found.length === 0) return;

  await runLog.update(bookSlug, async (log) => {
    const bodies: RunEventBody[] = [];
    for (const f of found) {
      if (log.archived.some((a) => a.path === f.path && a.to === f.to)) continue;
      bodies.push({ e: 'archived', ...f });
    }
    return bodies;
  });
}

/**
 * Before an agent works on a run, keep a copy of an earlier output that the
 * agent could overwrite: a live output that matches what a run recorded, or
 * that is unchanged since this run started (so an author's edit to an earlier
 * report is kept). A file the agent is already writing is neither. Stubs
 * under the type's minimum word count are not kept. Copies only, so nothing disappears under a message that was just a
 * question. Returns a status line for the author, or null.
 */
export async function archiveBeforeRun(
  fs: IFileSystemService,
  runLog: IRunLogService,
  bookSlug: string,
  runId: string,
): Promise<string | null> {
  const log = await runLog.load(bookSlug);
  const run = log.runs.find((r) => r.id === runId);
  if (!run || run.type === 'build') return null;

  const paths = phaseTypeOutputs(run.type, bookSlug);
  if (paths.length === 0 || PHASE_TYPES[run.type].agent === null) return null;

  const recorded = new Set(
    log.runs.flatMap((r) => r.outputs.map((o) => `${o.path}\0${o.sha256}`)),
  );
  let earlier = false;
  for (const path of paths) {
    const content = await read(fs, bookSlug, path);
    if (content === null || countWords(content) < PHASE_TYPES[run.type].minWords) continue;
    const sha = sha256Text(content);
    if (recorded.has(`${path}\0${sha}`) || run.baseline?.[path] === sha) earlier = true;
  }
  if (!earlier) return null;

  const result = await archiveGroup(fs, bookSlug, paths, 'copy');
  if (!result) return null;
  await recordArchives(fs, runLog, bookSlug, paths);
  return result.created
    ? `The earlier output is kept as version ${result.version}.`
    : `The earlier output is already kept as version ${result.version}.`;
}
