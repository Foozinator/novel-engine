import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Files moving between the browser and the server (#73): uploads that replace
 * native file pickers, and downloads that replace save dialogs. Both live in
 * the state folder, one random-ID folder per file, and are swept after a day.
 * Callers refer to a file by ID, never by path.
 */

export const MAX_NAME_LENGTH = 120;

const ID_PATTERN = /^[0-9a-f]{32}$/;

/** A safe single file name. Keeps the extension, which import uses to pick a parser. */
export function sanitizeFileName(name: string): string {
  const base = path.basename(name.replace(/\\/g, '/')).replace(/[^\w.\- ()]/g, '_').replace(/^\.+/, '_').trim();
  if (!base) return 'file';
  if (base.length <= MAX_NAME_LENGTH) return base;
  const ext = path.extname(base).slice(0, 16);
  return base.slice(0, MAX_NAME_LENGTH - ext.length) + ext;
}

export class FileStore {
  readonly uploadsDir: string;
  readonly downloadsDir: string;

  constructor(stateDir: string) {
    this.uploadsDir = path.join(stateDir, 'uploads');
    this.downloadsDir = path.join(stateDir, 'downloads');
    fs.mkdirSync(this.uploadsDir, { recursive: true, mode: 0o700 });
    fs.mkdirSync(this.downloadsDir, { recursive: true, mode: 0o700 });
  }

  /** Reserve the path for an upload. The caller writes the body there. */
  newUpload(name: string): { id: string; name: string; path: string } {
    return this.reserve(this.uploadsDir, name);
  }

  /** Reserve the path a save dialog would have returned. */
  newDownload(name: string): { id: string; name: string; path: string } {
    return this.reserve(this.downloadsDir, name);
  }

  resolveUpload(id: string): string | null {
    return this.find(this.uploadsDir, id);
  }

  resolveDownload(id: string, name: string): string | null {
    const found = this.find(this.downloadsDir, id);
    return found && path.basename(found) === name ? found : null;
  }

  /** Delete files older than `maxAgeMs`. Returns how many folders were removed. */
  sweep(maxAgeMs: number, now: number = Date.now()): number {
    let removed = 0;
    for (const dir of [this.uploadsDir, this.downloadsDir]) {
      for (const entry of fs.readdirSync(dir)) {
        const full = path.join(dir, entry);
        try {
          if (now - fs.statSync(full).mtimeMs > maxAgeMs) {
            fs.rmSync(full, { recursive: true, force: true });
            removed++;
          }
        } catch {
          // Gone already.
        }
      }
    }
    return removed;
  }

  private reserve(root: string, name: string): { id: string; name: string; path: string } {
    const id = randomBytes(16).toString('hex');
    const safe = sanitizeFileName(name);
    const dir = path.join(root, id);
    fs.mkdirSync(dir, { mode: 0o700 });
    return { id, name: safe, path: path.join(dir, safe) };
  }

  private find(root: string, id: string): string | null {
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) return null;
    try {
      const [name] = fs.readdirSync(path.join(root, id));
      return name ? path.join(root, id, name) : null;
    } catch {
      return null;
    }
  }
}
