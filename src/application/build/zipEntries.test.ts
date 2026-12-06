import { createWriteStream } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { crc32, inflateRawSync } from 'node:zlib';
import archiver from 'archiver';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanupTempDirs, makeTempDir } from '../../test/tempDir';
import { editZipTextEntry } from './zipEntries';
import { pandocEnv, stampExportDate } from './pandocRun';

afterEach(cleanupTempDirs);

/** An EPUB-shaped archive. archiver streams, so its entries use data descriptors. */
async function makeZip(file: string, opf: string): Promise<void> {
  const out = createWriteStream(file);
  const closed = new Promise<void>((resolve, reject) => out.on('close', () => resolve()).on('error', reject));
  const zip = archiver('zip');
  zip.pipe(out);
  zip.append('application/epub+zip', { name: 'mimetype', store: true });
  zip.append(opf, { name: 'EPUB/content.opf' });
  zip.append('Chapter — “one”', { name: 'EPUB/text/ch001.xhtml' });
  await zip.finalize();
  await closed;
}

/** Read entries from the local headers only, the way streaming readers do. */
function readLocal(zip: Buffer): { name: string; text: string; crcOk: boolean; method: number }[] {
  const entries = [];
  let at = 0;
  while (zip.readUInt32LE(at) === 0x04034b50) {
    const method = zip.readUInt16LE(at + 8);
    const size = zip.readUInt32LE(at + 18);
    const nameLength = zip.readUInt16LE(at + 26);
    const start = at + 30 + nameLength + zip.readUInt16LE(at + 28);
    const raw = zip.subarray(start, start + size);
    const data = method ? inflateRawSync(raw) : raw;
    entries.push({
      name: zip.toString('utf-8', at + 30, at + 30 + nameLength),
      text: data.toString('utf-8'),
      crcOk: crc32(data) >>> 0 === zip.readUInt32LE(at + 14),
      method,
    });
    at = start + size;
  }
  return entries;
}

describe('editZipTextEntry', () => {
  it('rewrites one entry and keeps the others, their order and valid checksums', async () => {
    const file = path.join(await makeTempDir(), 'book.epub');
    await makeZip(file, '<date>old</date>');

    const edited = editZipTextEntry(await readFile(file), 'EPUB/content.opf', (xml) => xml.replace('old', 'newer — ✓'));

    expect(readLocal(edited)).toEqual([
      { name: 'mimetype', text: 'application/epub+zip', crcOk: true, method: 0 },
      { name: 'EPUB/content.opf', text: '<date>newer — ✓</date>', crcOk: true, method: 8 },
      { name: 'EPUB/text/ch001.xhtml', text: 'Chapter — “one”', crcOk: true, method: 8 },
    ]);
  });

  it('returns the same buffer when nothing changes', async () => {
    const file = path.join(await makeTempDir(), 'book.epub');
    await makeZip(file, 'same');
    const zip = await readFile(file);

    expect(editZipTextEntry(zip, 'EPUB/content.opf', (xml) => xml)).toBe(zip);
    expect(editZipTextEntry(zip, 'missing', () => 'x')).toBe(zip);
  });

  it('refuses something that is not a ZIP', () => {
    expect(() => editZipTextEntry(Buffer.from('plain text, long enough to scan'), 'x', (t) => t)).toThrow(/Not a ZIP/);
  });
});

describe('stampExportDate', () => {
  const now = new Date('2026-11-22T17:42:21.500Z');

  it("replaces the sandbox's 1970 dates and leaves other dates", async () => {
    const file = path.join(await makeTempDir(), 'book.epub');
    await makeZip(file, '<a>1970-01-01T00:00:00Z</a><b>2020-05-05</b>');

    await stampExportDate(file, 'epub', now);

    expect(readLocal(await readFile(file))[1].text).toBe('<a>2026-11-22T17:42:21Z</a><b>2020-05-05</b>');
  });

  it('rejects a damaged export', async () => {
    const file = path.join(await makeTempDir(), 'book.docx');
    await writeFile(file, 'not a zip, just some text here');

    await expect(stampExportDate(file, 'docx', now)).rejects.toThrow(/Not a ZIP/);
  });
});

describe('pandocEnv', () => {
  it('passes locale and folders, and nothing else', () => {
    expect(pandocEnv({ LANG: 'C.UTF-8', HOME: '/home/u', SOME_TOKEN: 'x', PATH: '/bin' }))
      .toEqual({ LANG: 'C.UTF-8', HOME: '/home/u' });
  });
});
