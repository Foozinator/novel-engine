import { readFile, writeFile } from 'node:fs/promises';
import { editZipTextEntry } from './zipEntries';

/**
 * How Novel Engine runs Pandoc: `--sandbox` (it reads only the files named on
 * the command line) and a small environment.
 *
 * The sandbox also has no clock, so every export would be dated 1970.
 * `stampExportDate` puts the date back. The EPUB identifier is the book's own
 * id (#125), passed by BuildService.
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

const SANDBOX_DATE = '1970-01-01T00:00:00Z';
const DATE_ENTRY = { docx: 'docProps/core.xml', epub: 'EPUB/content.opf' } as const;

/** Replace the sandbox's 1970 timestamps in a finished export with `now`. */
export async function stampExportDate(file: string, format: keyof typeof DATE_ENTRY, now = new Date()): Promise<void> {
  const stamp = now.toISOString().replace(/\.\d+Z$/, 'Z');
  const original = await readFile(file);
  const stamped = editZipTextEntry(original, DATE_ENTRY[format], (xml) => xml.replaceAll(`>${SANDBOX_DATE}<`, `>${stamp}<`));
  if (stamped !== original) await writeFile(file, stamped);
}
