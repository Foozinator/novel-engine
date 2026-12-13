import path from 'node:path';
import type {
  CallContext,
  ConfirmOptions,
  HostAdapter,
  PickFilesOptions,
  SaveFileOptions,
} from '../main/host';
import type { ClientRegistry } from './ClientRegistry';
import type { FileStore } from './FileStore';

/**
 * Per-call state the RPC layer puts in `CallContext.sender`. Uploads are the
 * files the page sent before the call; downloads are the files the call made
 * for the page to fetch.
 */
export interface WebCallState {
  uploads: string[];
  downloads: Array<{ id: string; name: string }>;
}

function stateOf(ctx: CallContext | null | undefined): WebCallState | null {
  const s = ctx?.sender as Partial<WebCallState> | undefined;
  return s && Array.isArray(s.uploads) && Array.isArray(s.downloads) ? (s as WebCallState) : null;
}

/**
 * `HostAdapter` for a browser (#73). There is no desktop, so:
 * - a file picker returns what the page uploaded for this call;
 * - a save dialog returns a fresh path in the downloads folder, and the call's
 *   result tells the page to fetch it;
 * - the OS actions (open a path, relaunch, window controls, theme) do nothing,
 *   and the channel guard refuses the ones that would mislead.
 */
export class WebHost implements HostAdapter {
  constructor(
    private readonly files: FileStore,
    private readonly clients: ClientRegistry,
  ) {}

  async pickFiles(options: PickFilesOptions, ctx?: CallContext | null): Promise<string[] | null> {
    // A folder is chosen in the page from the import folder list and never reaches here.
    if (options.directory) return null;
    const uploads = stateOf(ctx)?.uploads ?? [];
    return uploads.length > 0 ? [...uploads] : null;
  }

  async saveFile(options: SaveFileOptions, ctx?: CallContext | null): Promise<string | null> {
    const state = stateOf(ctx);
    if (!state) return null;
    const file = this.files.newDownload(path.basename(options.defaultPath ?? 'download'));
    state.downloads.push({ id: file.id, name: file.name });
    return file.path;
  }

  async confirm(options: ConfirmOptions): Promise<number> {
    return options.defaultId ?? 0;
  }

  showError(title: string, message: string): void {
    console.error(`[server] ${title}: ${message}`);
  }

  async openExternal(): Promise<void> {
    // The page opens links itself.
  }

  async openPath(): Promise<string> {
    return 'Opening files on the server is not supported in the browser.';
  }

  notify(title: string, body: string): void {
    this.clients.notify(title, body);
  }

  isFocused(): boolean {
    return this.clients.anyVisible();
  }

  notificationsSupported(): boolean {
    return true;
  }

  focusApp(): void {}

  setTheme(): void {}

  relaunch(): void {
    throw new Error('The server cannot relaunch itself. Restart the container instead.');
  }

  exit(code: number): void {
    process.exit(code);
  }

  windowControl(): void {}

  isWindowMaximized(): boolean {
    return false;
  }
}
