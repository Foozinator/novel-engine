import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientFrame, ServerFrame } from '../../bridge/protocol';
import { WsTransport } from './web';

class FakeSocket {
  static instances: FakeSocket[] = [];
  static OPEN = 1;
  readyState = 1;
  sent: ClientFrame[] = [];
  private handlers: Record<string, Array<(ev: unknown) => void>> = {};
  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }
  addEventListener(type: string, fn: (ev: unknown) => void): void {
    (this.handlers[type] ??= []).push(fn);
  }
  send(data: string): void {
    this.sent.push(JSON.parse(data) as ClientFrame);
  }
  receive(frame: ServerFrame): void {
    for (const fn of this.handlers.message ?? []) fn({ data: JSON.stringify(frame) });
  }
  drop(): void {
    this.readyState = 3;
    for (const fn of this.handlers.close ?? []) fn({});
  }
}

const flush = () => Promise.resolve().then(() => Promise.resolve());

async function connected(): Promise<{ t: WsTransport; socket: FakeSocket }> {
  const t = new WsTransport();
  const ready = t.connect();
  const socket = FakeSocket.instances[FakeSocket.instances.length - 1];
  socket.receive({ t: 'ready' });
  await ready;
  return { t, socket };
}

beforeEach(() => {
  FakeSocket.instances = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('fetch', vi.fn(async () => ({ status: 200 })));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('WsTransport', () => {
  it('connects to /rpc on the page\'s own host', async () => {
    const { socket } = await connected();
    expect(socket.url).toBe(`ws://${location.host}/rpc`);
  });

  it('sends an invoke frame and resolves with the result, keeping null', async () => {
    const { t, socket } = await connected();
    const p = t.invoke('books:getActiveSlug', 'a');
    await flush();
    const frame = socket.sent.find((f) => f.t === 'invoke') as Extract<ClientFrame, { t: 'invoke' }>;
    expect(frame).toMatchObject({ ch: 'books:getActiveSlug', args: ['a'] });

    socket.receive({ t: 'result', id: frame.id, ok: true, value: null, downloads: [] });
    await expect(p).resolves.toBeNull();
  });

  it('rejects with the server\'s message', async () => {
    const { t, socket } = await connected();
    const p = t.invoke('a:boom');
    await flush();
    const frame = socket.sent.find((f) => f.t === 'invoke') as Extract<ClientFrame, { t: 'invoke' }>;
    socket.receive({ t: 'result', id: frame.id, ok: false, error: 'no good' });
    await expect(p).rejects.toThrow('no good');
  });

  it('returns downloads and sends uploads with call()', async () => {
    const { t, socket } = await connected();
    const p = t.call('build:exportZip', ['book'], ['up1']);
    await flush();
    const frame = socket.sent.find((f) => f.t === 'invoke') as Extract<ClientFrame, { t: 'invoke' }>;
    expect(frame.uploads).toEqual(['up1']);
    socket.receive({ t: 'result', id: frame.id, ok: true, value: 'x', downloads: [{ id: 'd', name: 'b.zip' }] });
    await expect(p).resolves.toEqual({ value: 'x', downloads: [{ id: 'd', name: 'b.zip' }] });
  });

  it('delivers push events to subscribers until they unsubscribe', async () => {
    const { t, socket } = await connected();
    const cb = vi.fn();
    const off = t.on('chat:streamEvent', cb);
    socket.receive({ t: 'event', ch: 'chat:streamEvent', args: [{ type: 'done' }] });
    off();
    socket.receive({ t: 'event', ch: 'chat:streamEvent', args: [{ type: 'again' }] });
    expect(cb).toHaveBeenCalledOnce();
    expect(cb).toHaveBeenCalledWith({ type: 'done' });
  });

  it('passes notifications to its handler', async () => {
    const { t, socket } = await connected();
    const h = vi.fn();
    t.onNotify(h);
    socket.receive({ t: 'notify', title: 'Done', body: 'Build finished' });
    expect(h).toHaveBeenCalledWith('Done', 'Build finished');
  });

  it('reconnects after a drop and asks for the results it is still waiting for', async () => {
    vi.useFakeTimers();
    const { t, socket } = await connected();
    const p = t.invoke('chat:send');
    await flush();
    const frame = socket.sent.find((f) => f.t === 'invoke') as Extract<ClientFrame, { t: 'invoke' }>;

    socket.drop();
    await vi.advanceTimersByTimeAsync(600);
    expect(document.getElementById('spur-connection-banner')?.textContent).toBe('Reconnecting…');

    const second = FakeSocket.instances[FakeSocket.instances.length - 1];
    expect(second).not.toBe(socket);
    second.receive({ t: 'ready' });
    expect(second.sent).toContainEqual({ t: 'resume', ids: [frame.id] });
    expect(document.getElementById('spur-connection-banner')).toBeNull();

    second.receive({ t: 'result', id: frame.id, ok: true, value: 'the reply', downloads: [] });
    await expect(p).resolves.toBe('the reply');
  });

  it('tells the app when the socket is back, but not on the first connection', async () => {
    vi.useFakeTimers();
    const t = new WsTransport();
    const onReconnect = vi.fn();
    t.onReconnect(onReconnect);
    const ready = t.connect();
    const first = FakeSocket.instances[FakeSocket.instances.length - 1];
    first.receive({ t: 'ready' });
    await ready;
    expect(onReconnect).not.toHaveBeenCalled();

    first.drop();
    await vi.advanceTimersByTimeAsync(600);
    FakeSocket.instances[FakeSocket.instances.length - 1].receive({ t: 'ready' });
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });

  it('reports whether the page is visible when it connects', async () => {
    const { socket } = await connected();
    expect(socket.sent).toContainEqual({ t: 'visibility', visible: true });
  });
});
