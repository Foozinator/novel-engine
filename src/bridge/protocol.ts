/**
 * Frames on the browser socket (#73). Shared by the server (`src/server/rpc.ts`)
 * and the browser bridge (`src/renderer/bridge/web.ts`). Plain JSON, so a
 * handler's result must survive `JSON.stringify` (Dates arrive as strings).
 */

export type ClientFrame =
  /** Request/response channel. `uploads` are IDs from `POST /upload` this call may use. */
  | { t: 'invoke'; id: string; ch: string; args: unknown[]; uploads?: string[] }
  /** Fire-and-forget channel. */
  | { t: 'send'; ch: string; args: unknown[] }
  /** After a reconnect: results the page is still waiting for. */
  | { t: 'resume'; ids: string[] }
  /** Whether the page is on screen. The server skips notifications when it is. */
  | { t: 'visibility'; visible: boolean };

export interface DownloadRef {
  id: string;
  name: string;
}

export type ServerFrame =
  | { t: 'ready' }
  | { t: 'result'; id: string; ok: true; value: unknown; downloads: DownloadRef[] }
  | { t: 'result'; id: string; ok: false; error: string }
  | { t: 'event'; ch: string; args: unknown[] }
  | { t: 'notify'; title: string; body: string };

/** Channel names the router accepts. Checked before any lookup. */
export const CHANNEL_PATTERN = /^[a-zA-Z-]+:[a-zA-Z]+$/;
