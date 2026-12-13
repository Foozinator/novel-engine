import { readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { DialogKind } from '../host';

/**
 * The folder each kind of file dialog was last used in (#44). Since Electron 43
 * a dialog with no `defaultPath` always opens in Downloads, so the app keeps
 * this itself. Saved in `{userData}/dialog-folders.json`. It is a convenience:
 * a missing or broken file, or a failed write, never blocks a dialog.
 */
export class DialogFolders {
  constructor(private readonly filePath: () => string) {}

  /** The remembered folder, or `null` if there is none or it no longer exists. */
  get(kind: DialogKind): string | null {
    const folder = this.read()[kind];
    return folder && isDirectory(folder) ? folder : null;
  }

  /** Remember the folder that holds `selectedPath`. */
  remember(kind: DialogKind, selectedPath: string): void {
    try {
      const folders = { ...this.read(), [kind]: path.dirname(selectedPath) };
      writeFileSync(this.filePath(), JSON.stringify(folders, null, 2), 'utf-8');
    } catch (err) {
      console.warn('[dialogs] Could not save the last used folder:', err);
    }
  }

  private read(): Partial<Record<DialogKind, string>> {
    try {
      const parsed: unknown = JSON.parse(readFileSync(this.filePath(), 'utf-8'));
      if (typeof parsed !== 'object' || parsed === null) return {};
      return Object.fromEntries(Object.entries(parsed).filter(([, value]) => typeof value === 'string'));
    } catch {
      return {};
    }
  }
}

function isDirectory(folder: string): boolean {
  try {
    return statSync(folder).isDirectory();
  } catch {
    return false;
  }
}
