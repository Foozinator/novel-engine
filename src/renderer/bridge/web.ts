import { createNovelEngineApi, type BridgeTransport } from '../../bridge/api';
import type { ClientFrame, DownloadRef, ServerFrame } from '../../bridge/protocol';
import type { Runtime } from '../runtime';

/**
 * The browser's `window.novelEngine` (#73). The same API object the desktop
 * preload builds, over a WebSocket to the headless server instead of Electron
 * IPC. The methods that opened native dialogs are replaced with uploads,
 * downloads and in-page choices.
 */

type CallResult = { value: unknown; downloads: DownloadRef[] };

interface Pending {
  resolve: (r: CallResult) => void;
  reject: (e: Error) => void;
}

const MIN_BACKOFF_MS = 500;
const MAX_BACKOFF_MS = 10_000;

// ── Small in-page UI (no React: it runs before the app renders) ────────────

function banner(text: string | null): void {
  let el = document.getElementById('spur-connection-banner');
  if (text === null) return void el?.remove();
  if (!el) {
    el = document.createElement('div');
    el.id = 'spur-connection-banner';
    el.setAttribute('role', 'status');
    el.style.cssText =
      'position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:99999;background:#8a5a14;color:#fff;' +
      'padding:6px 14px;border-radius:0 0 8px 8px;font:13px system-ui,sans-serif';
    document.body.appendChild(el);
  }
  el.textContent = text;
}

function toast(title: string, body: string): void {
  const el = document.createElement('div');
  el.setAttribute('role', 'status');
  el.style.cssText =
    'position:fixed;bottom:16px;right:16px;z-index:99999;max-width:320px;background:#1f2229;color:#e8e6e1;' +
    'border:1px solid #3a3f4b;border-radius:8px;padding:10px 14px;font:13px system-ui,sans-serif;box-shadow:0 4px 16px #0006';
  const h = document.createElement('strong');
  h.textContent = title;
  const p = document.createElement('div');
  p.textContent = body;
  el.append(h, p);
  el.addEventListener('click', () => el.remove());
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 8000);
}

function chooseFromList(title: string, items: Array<{ label: string; value: string }>): Promise<string | null> {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#000a;display:grid;place-items:center';
    const box = document.createElement('div');
    box.style.cssText =
      'background:#1f2229;color:#e8e6e1;border-radius:10px;padding:20px;min-width:300px;max-width:90vw;max-height:80vh;' +
      'overflow:auto;font:14px system-ui,sans-serif;display:grid;gap:8px';
    const h = document.createElement('div');
    h.textContent = title;
    h.style.fontWeight = '600';
    box.appendChild(h);
    const done = (v: string | null): void => {
      overlay.remove();
      resolve(v);
    };
    for (const item of items) {
      const b = document.createElement('button');
      b.textContent = item.label;
      b.style.cssText = 'text-align:left;padding:8px 10px;border-radius:6px;border:1px solid #3a3f4b;background:#12141a;color:inherit;cursor:pointer';
      b.addEventListener('click', () => done(item.value));
      box.appendChild(b);
    }
    const cancel = document.createElement('button');
    cancel.textContent = 'Cancel';
    cancel.style.cssText = 'padding:8px 10px;border-radius:6px;border:0;background:#3a3f4b;color:inherit;cursor:pointer';
    cancel.addEventListener('click', () => done(null));
    box.appendChild(cancel);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
  });
}

function pickBrowserFiles(accept: string, multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.addEventListener('change', () => resolve(Array.from(input.files ?? [])));
    input.addEventListener('cancel', () => resolve([]));
    input.click();
  });
}

async function uploadFile(file: File): Promise<{ id: string; name: string; path: string }> {
  const res = await fetch('/upload', {
    method: 'POST',
    headers: { 'X-Filename': encodeURIComponent(file.name) },
    body: file,
  });
  if (!res.ok) throw new Error(res.status === 413 ? 'That file is too large for the server.' : `Upload failed (${res.status})`);
  return (await res.json()) as { id: string; name: string; path: string };
}

function startDownload(d: DownloadRef): void {
  const a = document.createElement('a');
  a.href = `/download/${d.id}/${encodeURIComponent(d.name)}`;
  a.download = d.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// ── Transport ────────────────────────────────────────────────────────────

export class WsTransport implements BridgeTransport {
  private ws: WebSocket | null = null;
  private opened = false;
  private nextId = 0;
  private readonly prefix = Math.random().toString(36).slice(2, 8);
  private readonly pending = new Map<string, Pending>();
  private readonly listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  private readonly notifyHandlers = new Set<(title: string, body: string) => void>();
  private readonly reconnectHandlers = new Set<() => void>();
  private readonly waiters: Array<() => void> = [];
  private backoff = MIN_BACKOFF_MS;
  private failedAttempts = 0;

  /** Resolves when the first connection is ready. */
  connect(): Promise<void> {
    return new Promise((resolve) => {
      this.open(resolve);
      document.addEventListener('visibilitychange', () => this.sendFrame({ t: 'visibility', visible: !document.hidden }));
    });
  }

  private open(onFirstReady?: () => void): void {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}/rpc`);
    this.ws = ws;
    let ready = false;

    ws.addEventListener('message', (ev) => {
      let frame: ServerFrame;
      try {
        frame = JSON.parse(String(ev.data)) as ServerFrame;
      } catch {
        return;
      }
      if (frame.t === 'ready') {
        const reconnected = this.opened;
        ready = true;
        this.opened = true;
        this.backoff = MIN_BACKOFF_MS;
        this.failedAttempts = 0;
        banner(null);
        this.sendFrame({ t: 'visibility', visible: !document.hidden });
        if (this.pending.size > 0) this.sendFrame({ t: 'resume', ids: [...this.pending.keys()] });
        for (const w of this.waiters.splice(0)) w();
        // Push events sent while the socket was down are not replayed: tell the app to re-read what it shows.
        if (reconnected) for (const h of this.reconnectHandlers) h();
        onFirstReady?.();
      } else this.onFrame(frame);
    });

    ws.addEventListener('close', () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (!ready) this.failedAttempts++;
      banner(this.opened ? 'Reconnecting…' : null);
      void this.scheduleReconnect(onFirstReady);
    });
  }

  private async scheduleReconnect(onFirstReady?: () => void): Promise<void> {
    // A refused upgrade usually means the login expired: go back to the login page.
    if (this.failedAttempts > 0) {
      try {
        if ((await fetch('/api/runtime')).status === 401) return void location.reload();
      } catch {
        // Server unreachable — keep trying.
      }
    }
    const delay = this.backoff;
    this.backoff = Math.min(this.backoff * 2, MAX_BACKOFF_MS);
    setTimeout(() => this.open(onFirstReady), delay);
  }

  private sendFrame(frame: ClientFrame): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(frame));
  }

  private whenOpen(): Promise<void> {
    return this.ws?.readyState === WebSocket.OPEN ? Promise.resolve() : new Promise((r) => this.waiters.push(r));
  }

  private onFrame(frame: ServerFrame): void {
    switch (frame.t) {
      case 'result': {
        const p = this.pending.get(frame.id);
        if (!p) return;
        this.pending.delete(frame.id);
        if (frame.ok) p.resolve({ value: frame.value, downloads: frame.downloads });
        else p.reject(new Error(frame.error));
        return;
      }
      case 'event':
        for (const cb of this.listeners.get(frame.ch) ?? []) cb(...frame.args);
        return;
      case 'notify':
        for (const h of this.notifyHandlers) h(frame.title, frame.body);
        return;
    }
  }

  /** Call a channel, optionally with uploaded file IDs, and get downloads back. */
  async call(ch: string, args: unknown[], uploads?: string[]): Promise<CallResult> {
    await this.whenOpen();
    const id = `${this.prefix}-${++this.nextId}`;
    return new Promise<CallResult>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.sendFrame({ t: 'invoke', id, ch, args, ...(uploads ? { uploads } : {}) });
    });
  }

  invoke(channel: string, ...args: unknown[]): Promise<unknown> {
    // `null` stays `null`: many handlers return it on purpose ("no active stream").
    return this.call(channel, args).then((r) => r.value);
  }

  send(channel: string, ...args: unknown[]): void {
    this.sendFrame({ t: 'send', ch: channel, args });
  }

  on(channel: string, callback: (...args: unknown[]) => void): () => void {
    let set = this.listeners.get(channel);
    if (!set) this.listeners.set(channel, (set = new Set()));
    set.add(callback);
    return () => {
      set?.delete(callback);
    };
  }

  onNotify(handler: (title: string, body: string) => void): void {
    this.notifyHandlers.add(handler);
  }

  /** Called each time the socket is back after a drop (not on the first connection). */
  onReconnect(handler: () => void): void {
    this.reconnectHandlers.add(handler);
  }
}

// ── Install ──────────────────────────────────────────────────────────────

/** Fired on `window` each time the web bridge reconnects. */
export const RECONNECTED_EVENT = 'spur:reconnected';

const MANUSCRIPT_ACCEPT = '.md,.markdown,.docx';
const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif';

function showNotification(title: string, body: string): void {
  // Chrome on Android throws on `new Notification()`; fall back to an in-page notice.
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(title, { body });
      return;
    }
  } catch {
    // fall through
  }
  toast(title, body);
}

export async function installWebBridge(): Promise<void> {
  const res = await fetch('/api/runtime');
  if (res.status === 401) {
    location.href = '/login';
    return new Promise<void>(() => {});
  }
  window.__spurRuntime = (await res.json()) as Runtime;

  const transport = new WsTransport();
  await transport.connect();
  const api = createNovelEngineApi(transport);

  // Native dialogs become uploads, downloads and in-page choices.
  api.books.uploadCover = async (bookSlug: string) => {
    const [file] = await pickBrowserFiles(IMAGE_ACCEPT, false);
    if (!file) return null;
    const up = await uploadFile(file);
    return (await transport.call('books:uploadCover', [bookSlug], [up.id])).value as string | null;
  };
  api.import.selectFile = async () => {
    const [file] = await pickBrowserFiles(MANUSCRIPT_ACCEPT, false);
    return file ? (await uploadFile(file)).path : null;
  };
  api.seriesImport.selectFiles = async () => {
    const picked = await pickBrowserFiles(MANUSCRIPT_ACCEPT, true);
    if (picked.length === 0) return null;
    const paths: string[] = [];
    for (const f of picked) paths.push((await uploadFile(f)).path);
    return paths;
  };
  api.dataFolderImport.selectFolder = async () => {
    const info = (await (await fetch('/api/import-dirs')).json()) as { enabled: boolean; dirs: Array<{ name: string; path: string }> };
    if (!info.enabled) {
      toast('Import folder not set', 'Set SPUR_IMPORT_DIR on the server and mount the data folder to import there.');
      return null;
    }
    if (info.dirs.length === 0) {
      toast('Nothing to import', 'The server import folder has no subfolders.');
      return null;
    }
    return chooseFromList('Import from which folder?', info.dirs.map((d) => ({ label: d.name, value: d.path })));
  };

  const download = async (channel: string, args: unknown[]): Promise<string | null> => {
    const { value, downloads } = await transport.call(channel, args);
    if (value === null || downloads.length === 0) return null;
    for (const d of downloads) startDownload(d);
    return downloads[0].name;
  };
  api.build.exportZip = (bookSlug: string) => download('build:exportZip', [bookSlug]);
  api.catalog.exportZip = () => download('catalog:exportZip', []);

  api.shell.openExternal = async (url: string) => {
    const protocol = new URL(url).protocol;
    if (protocol !== 'https:' && protocol !== 'mailto:') throw new Error('Only https and mailto links can be opened.');
    window.open(url, '_blank', 'noopener,noreferrer');
  };
  api.shell.openPath = async () => 'Opening files on the server is not supported. Use the download button instead.';

  transport.onNotify(showNotification);
  // Stores listen for this to re-read state whose push events were missed while offline.
  transport.onReconnect(() => window.dispatchEvent(new Event(RECONNECTED_EVENT)));
  document.addEventListener(
    'click',
    () => {
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        try {
          void Notification.requestPermission();
        } catch {
          // Old signature or unsupported — the in-page notice is used.
        }
      }
    },
    { once: true },
  );

  window.novelEngine = api;
}
