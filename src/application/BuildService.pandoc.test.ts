import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolvePandocPath } from '@infra/pandoc';
import { makeLibrary } from '../test/bookFixtures';
import { cleanupTempDirs, makeTempDir } from '../test/tempDir';
import { BuildService } from './BuildService';

/** Runs only where the bundled Pandoc is present (`node scripts/download-pandoc.js`). */
const pandocPath = resolvePandocPath(path.resolve(__dirname, '../../resources'));

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

async function unzip(file: string): Promise<Map<string, Buffer>> {
  const zip = await readFile(file);
  let at = zip.readUInt32LE(zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])) + 16);
  const entries = new Map<string, Buffer>();
  while (zip.readUInt32LE(at) === 0x02014b50) {
    const nameLength = zip.readUInt16LE(at + 28);
    const local = zip.readUInt32LE(at + 42);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const raw = zip.subarray(start, start + zip.readUInt32LE(at + 20));
    entries.set(zip.toString('utf-8', at + 46, at + 46 + nameLength), zip.readUInt16LE(at + 10) ? inflateRawSync(raw) : raw);
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return entries;
}

afterEach(async () => {
  await cleanupTempDirs();
  vi.restoreAllMocks();
});

/** Build a book with a cover, plus a file outside it that `chapter` can name. */
async function buildBook(chapter: (outsideFile: string) => string) {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const lib = await makeLibrary(await makeTempDir());
  const { slug } = await lib.service.createBook('Bücher: A Test', 'Zoë Author');
  const outside = path.join(lib.userDataDir, 'outside.txt');
  await writeFile(outside, 'OUTSIDE-THE-BOOK');
  await lib.service.writeFile(slug, 'chapters/02-one/draft.md', chapter(outside.replace(/\\/g, '/')));
  const image = path.join(lib.userDataDir, 'art.png');
  await writeFile(image, PNG);
  await lib.service.saveCoverImage(slug, image);

  await new BuildService(lib.service, pandocPath, lib.booksDir).build(slug, () => undefined);

  const read = (ext: string) => unzip(path.join(lib.booksDir, slug, 'dist', `${slug}.${ext}`));
  return { epub: await read('epub'), docx: await read('docx') };
}

const all = (entries: Map<string, Buffer>) => Buffer.concat([...entries.values()]);

describe.skipIf(!existsSync(pandocPath))('BuildService with the bundled Pandoc', () => {
  it.each([
    ['an image', (file: string) => `# One\n\n![pic](${file})\n`],
    ['raw HTML', (file: string) => `# One\n\n<img src="${file}" />\n`],
  ])('does not embed a local file named by %s', async (_label, chapter) => {
    const { epub, docx } = await buildBook(chapter);
    expect(all(epub).includes('OUTSIDE-THE-BOOK')).toBe(false);
    expect(all(docx).includes('OUTSIDE-THE-BOOK')).toBe(false);
  }, 30_000);

  it('keeps one cover, a current date and a unique identifier', async () => {
    const first = await buildBook(() => '# One\n\nHello, “world” — again.\n');
    const second = await buildBook(() => '# One\n\nHello, “world” — again.\n');

    const opf = String(first.epub.get('EPUB/content.opf'));
    expect([...first.epub.values()].filter((b) => b.equals(PNG))).toHaveLength(1);
    expect(opf).toContain('properties="cover-image"');
    expect(opf).toContain(`>${new Date().getUTCFullYear()}-`);
    expect(opf).not.toContain('>1970-');
    expect(String(first.docx.get('docProps/core.xml'))).not.toContain('>1970-');
    expect([...first.epub.keys()][0]).toBe('mimetype');

    const id = (book: typeof first) => /urn:uuid:[0-9a-f-]{36}/.exec(String(book.epub.get('EPUB/content.opf')))?.[0];
    expect(id(first)).toBeTruthy();
    expect(id(first)).not.toBe(id(second));
  }, 30_000);

  it('keeps an identifier set in the manuscript', async () => {
    const { epub } = await buildBook(() => '# One\n\n---\nidentifier: "urn:isbn:9780000000002"\n---\n\nText.\n');
    expect(String(epub.get('EPUB/content.opf'))).toContain('urn:isbn:9780000000002');
  }, 30_000);
});
