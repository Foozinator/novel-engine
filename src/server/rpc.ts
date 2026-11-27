import type { WebSocket } from 'ws';
import type { PushChannel } from '@domain/channels';
import { CHANNEL_PATTERN, type ClientFrame, type ServerFrame } from '../bridge/protocol';
import type { CallContext } from '../main/host';
import type { ChannelRouter } from '../main/ipc/router';
import type { ClientRegistry, ClientSocket } from './ClientRegistry';
import type { FileStore } from './FileStore';
import { GuardError, type GuardResult } from './channelGuard';
import type { WebCallState } from './WebHost';

/**
 * WebSocket RPC (#73): the browser's `ipcRenderer`. One socket per page; calls
 * run on the same router the desktop uses.
 *
 * A call keeps running when the socket drops. Its result is kept for ten
 * minutes under the login session, so a page that reconnects can ask for it
 * (`resume`). Calls that were still running when it came back are answered when
 * they finish.
 */

const RESULT_TTL_MS = 10 * 60 * 1000;
const MAX_CACHED_RESULTS = 200;

interface SessionState {
  pending: Set<string>;
  results: Map<string, { frame: ServerFrame; at: number }>;
}

export interface RpcDeps {
  router: ChannelRouter;
  guard: (channel: string, args: unknown[]) => GuardResult;
  files: FileStore;
  clients: ClientRegistry;
  /** Whether a login session is still valid. A socket whose session ended (sign-out, expiry) is closed. */
  isSessionActive?: (sessionKey: string) => boolean;
  now?: () => number;
}

const errorMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export class RpcServer {
  private readonly sessions = new Map<string, SessionState>();
  private readonly now: () => number;

  constructor(private readonly deps: RpcDeps) {
    this.now = deps.now ?? Date.now;
  }

  /** Take over an authenticated, origin-checked socket. */
  handleConnection(ws: WebSocket, sessionKey: string): void {
    const client: ClientSocket = {
      sessionKey,
      get isOpen() {
        return ws.readyState === ws.OPEN;
      },
      visible: false,
      send: (frame) => ws.send(JSON.stringify(frame)),
      close: () => ws.close(4401, 'Signed out'),
    };
    this.deps.clients.add(client);

    let alive = true;
    ws.on('pong', () => {
      alive = true;
    });
    const heartbeat = setInterval(() => {
      if (!this.sessionActive(sessionKey)) return ws.close(4401, 'Session ended');
      if (!alive) return ws.terminate();
      alive = false;
      ws.ping();
    }, 30_000);
    heartbeat.unref?.();

    ws.on('message', (data) => {
      let frame: ClientFrame;
      try {
        frame = JSON.parse(data.toString()) as ClientFrame;
      } catch {
        return;
      }
      this.onFrame(client, frame);
    });
    ws.on('close', () => {
      clearInterval(heartbeat);
      this.deps.clients.remove(client);
    });
    ws.on('error', () => ws.terminate());

    client.send({ t: 'ready' } satisfies ServerFrame);
  }

  /** Visible for tests. */
  onFrame(client: ClientSocket, frame: ClientFrame): void {
    // A session ended by sign-out or expiry must not keep a live socket.
    if (!this.sessionActive(client.sessionKey)) {
      this.deps.clients.remove(client);
      client.close();
      return;
    }
    switch (frame?.t) {
      case 'visibility':
        client.visible = frame.visible === true;
        return;
      case 'resume':
        this.resume(client, Array.isArray(frame.ids) ? frame.ids.filter((i) => typeof i === 'string') : []);
        return;
      case 'invoke':
      case 'send':
        void this.call(client, frame);
        return;
    }
  }

  private sessionActive(key: string): boolean {
    return this.deps.isSessionActive ? this.deps.isSessionActive(key) : true;
  }

  private session(key: string): SessionState {
    let s = this.sessions.get(key);
    if (!s) {
      s = { pending: new Set(), results: new Map() };
      this.sessions.set(key, s);
    }
    return s;
  }

  private resume(client: ClientSocket, ids: string[]): void {
    const s = this.session(client.sessionKey);
    this.expire(s);
    for (const id of ids) {
      const cached = s.results.get(id);
      if (cached) client.send(cached.frame);
      else if (!s.pending.has(id)) {
        client.send({ t: 'result', id, ok: false, error: 'The connection was lost and the result is unknown. Check before retrying.' } satisfies ServerFrame);
      }
      // Still running: it is delivered to the session's sockets when it finishes.
    }
  }

  private expire(s: SessionState): void {
    const cutoff = this.now() - RESULT_TTL_MS;
    for (const [id, r] of s.results) if (r.at < cutoff) s.results.delete(id);
    while (s.results.size > MAX_CACHED_RESULTS) s.results.delete(s.results.keys().next().value as string);
  }

  private deliver(sessionKey: string, id: string, frame: ServerFrame): void {
    const s = this.session(sessionKey);
    s.pending.delete(id);
    s.results.set(id, { frame, at: this.now() });
    this.expire(s);
    for (const c of this.deps.clients.forSession(sessionKey)) {
      try {
        c.send(frame);
      } catch {
        // Closing — the page will resume.
      }
    }
  }

  private async call(client: ClientSocket, frame: Extract<ClientFrame, { t: 'invoke' | 'send' }>): Promise<void> {
    const { router, guard, files, clients } = this.deps;
    const isInvoke = frame.t === 'invoke';
    const id = isInvoke ? String(frame.id) : '';
    const fail = (message: string): void => {
      if (isInvoke) this.deliver(client.sessionKey, id, { t: 'result', id, ok: false, error: message });
      else console.warn(`[rpc] ${frame.ch}: ${message}`);
    };

    if (typeof frame.ch !== 'string' || !CHANNEL_PATTERN.test(frame.ch)) return fail('Invalid channel');
    const kind = router.kind(frame.ch);
    if (kind === undefined) return fail(`No handler for channel ${frame.ch}`);
    if (kind !== (isInvoke ? 'invoke' : 'send')) return fail(`Channel ${frame.ch} is not a ${frame.t} channel`);
    if (isInvoke) this.session(client.sessionKey).pending.add(id);

    try {
      const state: WebCallState = { uploads: [], downloads: [] };
      for (const uploadId of isInvoke ? frame.uploads ?? [] : []) {
        const p = files.resolveUpload(uploadId);
        if (!p) throw new GuardError('An uploaded file is no longer available. Upload it again.');
        state.uploads.push(p);
      }

      const verdict = guard(frame.ch, Array.isArray(frame.args) ? frame.args : []);
      if (!verdict.allow) {
        if (isInvoke) this.deliver(client.sessionKey, id, { t: 'result', id, ok: true, value: null, downloads: [] });
        return;
      }

      const ctx: CallContext = {
        sender: state,
        reply: (channel: PushChannel, ...args: unknown[]) => {
          for (const c of clients.forSession(client.sessionKey)) c.send({ t: 'event', ch: channel, args } satisfies ServerFrame);
        },
      };
      const value = await router.dispatch(frame.ch, ctx, verdict.args);
      if (isInvoke) {
        this.deliver(client.sessionKey, id, { t: 'result', id, ok: true, value: value ?? null, downloads: state.downloads });
      }
    } catch (err) {
      // A refusal (a job already running, a taken title) is an answer, not a fault: one line. SPUR_DEBUG adds the stack.
      if (!(err instanceof GuardError)) {
        console.warn(`[rpc] ${frame.ch} failed: ${errorMessage(err)}`);
        if (process.env.SPUR_DEBUG) console.warn(err);
      }
      fail(errorMessage(err));
    }
  }
}
