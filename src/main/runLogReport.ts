import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { PipelineLogReport } from '@app/LogPipelineService';

/** Where the run log's reports go, under the data folder. */
export const RUN_LOG_REPORT_PATH = path.join('logs', 'run-log.jsonl');

/**
 * Report sink for the run log (#87). Each report goes
 * to the console and, as one JSON line with a time, to
 * `{dataFolder}/logs/run-log.jsonl`, so a packaged build keeps a
 * record. Writes are queued in order; a failed write is logged and dropped.
 */
export function makeRunLogReporter(
  userDataPath: string,
  clock: () => string = () => new Date().toISOString(),
): { report: (report: PipelineLogReport) => void; flush: () => Promise<void> } {
  const file = path.join(userDataPath, RUN_LOG_REPORT_PATH);
  let queue: Promise<void> = Promise.resolve();

  const report = (entry: PipelineLogReport): void => {
    const level = entry.kind === 'migrated' ? console.log : console.warn;
    level(`[run-log] ${entry.kind} ${entry.bookSlug}`, entry);
    const line = `${JSON.stringify({ at: clock(), ...entry })}\n`;
    queue = queue
      .then(async () => {
        await mkdir(path.dirname(file), { recursive: true });
        await appendFile(file, line, 'utf-8');
      })
      .catch((err: unknown) => {
        console.warn('[run-log] could not write the report log:', err);
      });
  };

  return { report, flush: () => queue };
}
