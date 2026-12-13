import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanupTempDirs, makeTempDir } from '../test/tempDir';
import { FileStore, MAX_NAME_LENGTH, sanitizeFileName } from './FileStore';

afterEach(cleanupTempDirs);

describe('sanitizeFileName', () => {
  it('keeps a plain name and its extension', () => {
    expect(sanitizeFileName('My Novel (v2).docx')).toBe('My Novel (v2).docx');
  });

  it('strips directories, including Windows separators', () => {
    expect(sanitizeFileName('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFileName('C:\\Users\\me\\book.md')).toBe('book.md');
  });

  it('replaces odd characters, hides no dotfiles, and never returns an empty name', () => {
    expect(sanitizeFileName('a<b>:"c".md')).toBe('a_b___c_.md');
    expect(sanitizeFileName('.hidden')).toBe('_hidden');
    expect(sanitizeFileName('')).toBe('file');
    expect(sanitizeFileName('..')).toBe('_');
  });

  it('shortens a long name but keeps the extension', () => {
    const out = sanitizeFileName(`${'a'.repeat(300)}.docx`);
    expect(out.length).toBeLessThanOrEqual(MAX_NAME_LENGTH);
    expect(out.endsWith('.docx')).toBe(true);
  });
});

describe('FileStore', () => {
  it('reserves a path per upload and resolves it by ID only', async () => {
    const state = await makeTempDir();
    const store = new FileStore(state);
    const up = store.newUpload('chapter one.md');
    fs.writeFileSync(up.path, 'text');

    expect(up.path.startsWith(store.uploadsDir + path.sep)).toBe(true);
    expect(store.resolveUpload(up.id)).toBe(up.path);
    expect(store.resolveUpload('../../etc')).toBeNull();
    expect(store.resolveUpload('0'.repeat(32))).toBeNull();
    expect(store.resolveUpload(undefined as unknown as string)).toBeNull();
  });

  it('serves a download only with its own ID and name', async () => {
    const state = await makeTempDir();
    const store = new FileStore(state);
    const dl = store.newDownload('book.zip');
    fs.writeFileSync(dl.path, 'zip');

    expect(store.resolveDownload(dl.id, 'book.zip')).toBe(dl.path);
    expect(store.resolveDownload(dl.id, 'other.zip')).toBeNull();
    expect(store.resolveUpload(dl.id)).toBeNull(); // wrong store
  });

  it('sweeps only old files', async () => {
    const state = await makeTempDir();
    const store = new FileStore(state);
    const old = store.newUpload('old.md');
    fs.writeFileSync(old.path, 'x');
    const fresh = store.newDownload('fresh.zip');
    fs.writeFileSync(fresh.path, 'x');

    const longAgo = new Date(Date.now() - 3 * 86_400_000);
    fs.utimesSync(path.dirname(old.path), longAgo, longAgo);

    expect(store.sweep(86_400_000)).toBe(1);
    expect(store.resolveUpload(old.id)).toBeNull();
    expect(store.resolveDownload(fresh.id, 'fresh.zip')).toBe(fresh.path);
  });
});
