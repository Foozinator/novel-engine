/**
 * What the page is running in (#73). The desktop app gets every feature. A
 * browser served by the headless server hides or disables the ones that need
 * the host OS: window controls, folder opening, data folder changes, the
 * Claude CLI updater, and the page-side auto-draft loop.
 *
 * The web bridge (`bridge/web.ts`) sets `window.__spurRuntime` from the
 * server's `/api/runtime` before the app renders. Without it the page is the
 * desktop app, so no existing code path changes.
 */
export interface Runtime {
  kind: 'desktop' | 'browser';
  /** Minimize / maximize / close buttons in the title bar. */
  windowControls: boolean;
  /** "Open folder" buttons (the browser can only download files). */
  openFolders: boolean;
  /** Change or reset the data folder from Settings. */
  changeDataFolder: boolean;
  /** Run `claude update` from the app. */
  updateCli: boolean;
  /** The page-side auto-draft loop. Off in the browser: tablets suspend pages. */
  autoDraft: boolean;
  /** The server-side "Draft next chapter" job (browser only; the desktop keeps Auto Draft). */
  chapterJob: boolean;
  /** Set when the server fixes the web access setting. `null` means the user controls it. */
  webFetchLocked: boolean | null;
  /** Providers besides the Claude CLI. Off in the container (#74). */
  otherProviders: boolean;
  /** The name of the environment variable that fixes the data folder, for the Settings note. */
  dataDirEnv: string;
  /** Where to get the source of the running version, shown to browser users (AGPL section 13). `null` on the desktop. */
  sourceUrl: string | null;
}

export const DESKTOP_RUNTIME: Runtime = {
  kind: 'desktop',
  windowControls: true,
  openFolders: true,
  changeDataFolder: true,
  updateCli: true,
  autoDraft: true,
  chapterJob: false,
  webFetchLocked: null,
  otherProviders: true,
  dataDirEnv: 'NOVEL_ENGINE_DATA_DIR',
  sourceUrl: null,
};

declare global {
  interface Window {
    __spurRuntime?: Runtime;
  }
}

export function getRuntime(): Runtime {
  return (typeof window !== 'undefined' && window.__spurRuntime) || DESKTOP_RUNTIME;
}

export function isBrowserRuntime(): boolean {
  return getRuntime().kind === 'browser';
}
