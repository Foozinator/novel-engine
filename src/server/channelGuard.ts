import fs from 'node:fs';
import path from 'node:path';

/**
 * Rules applied to every browser call before the router sees it (#73). Some
 * channels were built for a desktop: they take absolute paths, or act on the host.
 *
 * - Channels that need the desktop are refused with a clear message.
 * - Channels that take a path may only name a file the server itself holds: an
 *   upload (by the path `FileStore` made) or, for a data-folder import, a folder
 *   inside the configured import folder.
 * - `allowWebFetch` follows the deployment setting, not the page.
 */

export class GuardError extends Error {}

export interface GuardOptions {
  uploadsDir: string;
  importDir: string | null;
  allowWebFetch: boolean;
}

export type GuardResult = { allow: true; args: unknown[] } | { allow: false; silent: boolean };

const REFUSED: Record<string, string> = {
  'claudeCli:runUpdate': 'The Claude CLI is updated by changing the server image.',
  'dataFolder:change': 'The data folder is set by NOVEL_ENGINE_DATA_DIR on the server.',
  'dataFolder:reset': 'The data folder is set by NOVEL_ENGINE_DATA_DIR on the server.',
  'shell:openPath': 'Files cannot be opened on the server. Download them instead.',
  // These return an absolute path on the server. Only `shell:openPath` consumes one, and it is refused above.
  'books:getAbsolutePath': 'Server paths are not available in a browser. Download the file instead.',
  'books:getCoverImagePath': 'Server paths are not available in a browser. Use /asset/cover/<slug>.',
};

/** Fire-and-forget window controls have no meaning in a browser. */
const IGNORED = new Set(['window:minimize', 'window:maximize', 'window:close']);

function realOrResolved(p: string): string {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
}

export function isInside(root: string, candidate: unknown): boolean {
  if (typeof candidate !== 'string' || !path.isAbsolute(candidate)) return false;
  const rel = path.relative(realOrResolved(root), realOrResolved(candidate));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

export function createGuard(options: GuardOptions): (channel: string, args: unknown[]) => GuardResult {
  const requireUpload = (p: unknown, channel: string): void => {
    if (!isInside(options.uploadsDir, p)) throw new GuardError(`${channel}: choose a file to upload first.`);
  };

  return (channel, args) => {
    if (IGNORED.has(channel)) return { allow: false, silent: true };
    if (channel in REFUSED) throw new GuardError(REFUSED[channel]);

    switch (channel) {
      case 'import:preview':
        requireUpload(args[0], channel);
        break;
      case 'import:seriesPreview': {
        const list = args[0];
        if (!Array.isArray(list)) throw new GuardError(`${channel}: expected a list of uploads.`);
        for (const p of list) requireUpload(p, channel);
        break;
      }
      case 'import:dataFolderPreview':
      case 'import:dataFolderCommit': {
        const source = channel === 'import:dataFolderPreview'
          ? args[0]
          : (args[0] as { sourcePath?: unknown } | undefined)?.sourcePath;
        if (!options.importDir) throw new GuardError('Importing a data folder needs SPUR_IMPORT_DIR on the server.');
        if (!isInside(options.importDir, source)) throw new GuardError(`${channel}: the folder must be inside the import folder.`);
        break;
      }
      case 'settings:update': {
        const partial = (args[0] ?? {}) as Record<string, unknown>;
        return { allow: true, args: [{ ...partial, allowWebFetch: options.allowWebFetch }, ...args.slice(1)] };
      }
    }
    return { allow: true, args };
  };
}
