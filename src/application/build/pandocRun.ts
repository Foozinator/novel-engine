import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { editZipTextEntry } from './zipEntries';

/**
 * How Novel Engine runs Pandoc: `--sandbox` (it reads only the files named on
 * the command line) and a small environment.
 *
 * The sandbox also has no clock and no random source, so every export would be
 * dated 1970 and every EPUB would get the same identifier. `withEpubIdentity`
 * and `stampExportDate` put those back.
 */
export const PANDOC_SANDBOX_FLAG = '--sandbox';

/** What Pandoc needs from the environment: locale, temp and home folders, Windows basics. */
const PANDOC_ENV_KEYS = [
  'LANG', 'LC_ALL', 'LC_CTYPE',
  'HOME', 'TMPDIR',
  'SystemRoot', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA',
] as const;

export function pandocEnv(source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const key of PANDOC_ENV_KEYS) {
    if (source[key] !== undefined) env[key] = source[key];
  }
  return env;
}

/**
 * Run `task` with Pandoc args that give the EPUB its own random identifier.
 * A metadata file, unlike `--metadata`, yields to an identifier (an ISBN, say)
 * set in the manuscript.
 */
export async function withEpubIdentity<T>(task: (args: string[]) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(tmpdir(), 'novel-engine-export-'));
  try {
    const file = path.join(dir, 'metadata.json');
    await writeFile(file, JSON.stringify({ identifier: `urn:uuid:${randomUUID()}` }), 'utf-8');
    return await task([`--metadata-file=${file}`]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const SANDBOX_DATE = '1970-01-01T00:00:00Z';
const DATE_ENTRY = { docx: 'docProps/core.xml', epub: 'EPUB/content.opf' } as const;

/** Replace the sandbox's 1970 timestamps in a finished export with `now`. */
export async function stampExportDate(file: string, format: keyof typeof DATE_ENTRY, now = new Date()): Promise<void> {
  const stamp = now.toISOString().replace(/\.\d+Z$/, 'Z');
  const original = await readFile(file);
  const stamped = editZipTextEntry(original, DATE_ENTRY[format], (xml) => xml.replaceAll(`>${SANDBOX_DATE}<`, `>${stamp}<`));
  if (stamped !== original) await writeFile(file, stamped);
}
