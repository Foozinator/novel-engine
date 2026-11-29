import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChannelRouter } from '../main/ipc/router';
import { cleanupTempDirs, makeTempDir } from '../test/tempDir';
import type { ServerFrame } from '../bridge/protocol';
import { ClientRegistry, type ClientSocket } from './ClientRegistry';
import { FileStore } from './FileStore';
import { RpcServer } from './rpc';
import { createGuard } from './channelGuard';
import { WebHost, type WebCallState } from './WebHost';

afterEach(cleanupTempDirs);

class FakeClient implements ClientSocket {
  frames: ServerFrame[] = [];
  isOpen = true;
  visible = false;
  constructor(readonly sessionKey: string) {}
  closed = false;
  send(frame: object): void {
    this.frames.push(frame as ServerFrame);
  }
  close(): void {
    this.closed = true;
    this.isOpen = false;
  }
  results() {
    return this.frames.filter((f): f is Extract<ServerFrame, { t: 'result' }> => f.t === 'result');
  }
}

async function setup() {
  const state = await makeTempDir();
  const files = new FileStore(state);
  const clients = new ClientRegistry();
  const host = new WebHost(files, clients);
  const router = new ChannelRouter();
  const guard = createGuard({ uploadsDir: files.uploadsDir, importDir: null, allowWebFetch: false });
  const rpc = new RpcServer({ router, guard, files, clients });
  const connect = (session = 's1') => {
    const c = new FakeClient(session);
    clients.add(c);
    return c;
  };
  return { files, clients, host, router, rpc, connect };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('RpcServer', () => {
  it('runs an invoke on the router and returns its result', async () => {
    const { router, rpc, connect } = await setup();
    router.handle('math:add', (_ctx, a: number, b: number) => a + b);
    const c = connect();
    rpc.onFrame(c, { t: 'invoke', id: '1', ch: 'math:add', args: [2, 3] });
    await tick();
    expect(c.results()).toEqual([{ t: 'result', id: '1', ok: true, value: 5, downloads: [] }]);
  });

  it('turns a thrown error into an error frame', async () => {
    const { router, rpc, connect } = await setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    router.handle('a:boom', () => {
      throw new Error('nope');
    });
    const c = connect();
    rpc.onFrame(c, { t: 'invoke', id: '1', ch: 'a:boom', args: [] });
    await tick();
    expect(c.results()).toEqual([{ t: 'result', id: '1', ok: false, error: 'nope' }]);
  });

  it('refuses a bad channel name, an unknown channel, and the wrong kind of call', async () => {
    const { router, rpc, connect } = await setup();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    router.handle('a:one', () => 1);
    router.on('a:fire', () => undefined);
    const c = connect();
    rpc.onFrame(c, { t: 'invoke', id: 'x', ch: '../etc', args: [] });
    rpc.onFrame(c, { t: 'invoke', id: 'y', ch: 'a:missing', args: [] });
    rpc.onFrame(c, { t: 'invoke', id: 'z', ch: 'a:fire', args: [] });
    rpc.onFrame(c, { t: 'send', ch: 'a:one', args: [] });
    await tick();
    expect(c.results().map((r) => [r.id, r.ok])).toEqual([['x', false], ['y', false], ['z', false]]);
  });

  it('runs a send channel and sends nothing back', async () => {
    const { router, rpc, connect } = await setup();
    const handler = vi.fn();
    router.on('a:fire', handler);
    const c = connect();
    rpc.onFrame(c, { t: 'send', ch: 'a:fire', args: [1] });
    await tick();
    expect(handler).toHaveBeenCalledOnce();
    expect(c.frames).toEqual([]);
  });

  it('applies the channel guard', async () => {
    const { router, rpc, connect } = await setup();
    const handler = vi.fn();
    router.handle('dataFolder:change', handler);
    const c = connect();
    rpc.onFrame(c, { t: 'invoke', id: '1', ch: 'dataFolder:change', args: [] });
    await tick();
    expect(handler).not.toHaveBeenCalled();
    expect(c.results()[0]).toMatchObject({ ok: false, error: expect.stringContaining('NOVEL_ENGINE_DATA_DIR') });
  });

  it('gives a handler the call\'s uploads, and reports the downloads it made', async () => {
    const { router, rpc, connect, files, host } = await setup();
    const up = files.newUpload('cover.png');
    fs.writeFileSync(up.path, 'png');
    router.handle('a:export', async (ctx) => {
      const picked = await host.pickFiles({}, ctx);
      const out = await host.saveFile({ defaultPath: 'book.zip' }, ctx);
      fs.writeFileSync(out as string, 'zip'); // a real export writes the archive here
      return { picked, out };
    });
    const c = connect();
    rpc.onFrame(c, { t: 'invoke', id: '1', ch: 'a:export', args: [], uploads: [up.id] });
    await tick();
    const [r] = c.results();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((r.value as { picked: string[] }).picked).toEqual([up.path]);
    expect(r.downloads).toHaveLength(1);
    expect(r.downloads[0].name).toBe('book.zip');
    expect(files.resolveDownload(r.downloads[0].id, 'book.zip')).toBe((r.value as { out: string }).out);
  });

  it('fails a call that names an upload the server no longer has', async () => {
    const { router, rpc, connect } = await setup();
    router.handle('a:one', () => 1);
    const c = connect();
    rpc.onFrame(c, { t: 'invoke', id: '1', ch: 'a:one', args: [], uploads: ['0'.repeat(32)] });
    await tick();
    expect(c.results()[0]).toMatchObject({ ok: false, error: expect.stringContaining('Upload it again') });
  });

  it('sends a handler\'s reply() events to the caller\'s session only', async () => {
    const { router, rpc, connect } = await setup();
    router.handle('build:run', (ctx) => {
      ctx.reply('build:progress', 'working');
      return 'done';
    });
    const mine = connect('s1');
    const other = connect('s2');
    rpc.onFrame(mine, { t: 'invoke', id: '1', ch: 'build:run', args: [] });
    await tick();
    expect(mine.frames.find((f) => f.t === 'event')).toEqual({ t: 'event', ch: 'build:progress', args: ['working'] });
    expect(other.frames).toEqual([]);
  });

  describe('a call outlives its socket', () => {
    it('keeps the result for a page that reconnects and asks for it', async () => {
      const { router, rpc, connect } = await setup();
      let finish: (v: string) => void = () => {};
      router.handle('chat:send', () => new Promise<string>((r) => (finish = r)));

      const first = connect('s1');
      rpc.onFrame(first, { t: 'invoke', id: 'call-1', ch: 'chat:send', args: [] });
      await tick();

      // The socket drops while the agent is still working…
      first.isOpen = false;
      finish('the reply');
      await tick();
      expect(first.results()).toEqual([]);

      // …and the page comes back on a new socket and resumes.
      const second = connect('s1');
      rpc.onFrame(second, { t: 'resume', ids: ['call-1'] });
      expect(second.results()).toEqual([{ t: 'result', id: 'call-1', ok: true, value: 'the reply', downloads: [] }]);
    });

    it('delivers a call that is still running to the new socket when it finishes', async () => {
      const { router, rpc, connect } = await setup();
      let finish: (v: string) => void = () => {};
      router.handle('chat:send', () => new Promise<string>((r) => (finish = r)));

      const first = connect('s1');
      rpc.onFrame(first, { t: 'invoke', id: 'call-1', ch: 'chat:send', args: [] });
      await tick();
      first.isOpen = false;

      const second = connect('s1');
      rpc.onFrame(second, { t: 'resume', ids: ['call-1'] });
      expect(second.results()).toEqual([]); // still running: no answer yet
      finish('late');
      await tick();
      expect(second.results()).toEqual([{ t: 'result', id: 'call-1', ok: true, value: 'late', downloads: [] }]);
    });

    it('says so when it knows nothing about a call, and keeps sessions apart', async () => {
      const { router, rpc, connect } = await setup();
      router.handle('a:one', () => 1);
      const a = connect('s1');
      rpc.onFrame(a, { t: 'invoke', id: 'mine', ch: 'a:one', args: [] });
      await tick();

      const b = connect('s2');
      rpc.onFrame(b, { t: 'resume', ids: ['mine', 'never'] });
      expect(b.results().map((r) => [r.id, r.ok])).toEqual([['mine', false], ['never', false]]);
    });
  });

  it('records whether a page is on screen, for notifications', async () => {
    const { rpc, connect, clients } = await setup();
    const c = connect();
    expect(clients.anyVisible()).toBe(false);
    rpc.onFrame(c, { t: 'visibility', visible: true });
    expect(clients.anyVisible()).toBe(true);
    c.isOpen = false;
    expect(clients.anyVisible()).toBe(false);
  });
});

describe('a session that has ended', () => {
  it('closes its socket on the next frame and runs nothing', async () => {
    const state = await makeTempDir();
    const files = new FileStore(state);
    const clients = new ClientRegistry();
    const router = new ChannelRouter();
    const handler = vi.fn(() => 'secret');
    router.handle('files:read', handler);
    let active = true;
    const rpc = new RpcServer({
      router,
      guard: createGuard({ uploadsDir: files.uploadsDir, importDir: null, allowWebFetch: false }),
      files,
      clients,
      isSessionActive: () => active,
    });
    const c = new FakeClient('s1');
    clients.add(c);

    rpc.onFrame(c, { t: 'invoke', id: '1', ch: 'files:read', args: [] });
    await tick();
    expect(c.results()).toHaveLength(1);

    active = false; // signed out, or expired
    rpc.onFrame(c, { t: 'invoke', id: '2', ch: 'files:read', args: [] });
    await tick();
    expect(handler).toHaveBeenCalledTimes(1);
    expect(c.closed).toBe(true);
    expect(c.results()).toHaveLength(1);
    expect(clients.size).toBe(0);
  });
});

describe('ClientRegistry: closeSession', () => {
  it('closes only that session\'s sockets', async () => {
    const { clients, connect } = await setup();
    const a1 = connect('s1');
    const a2 = connect('s1');
    const b = connect('s2');
    expect(clients.closeSession('s1')).toBe(2);
    expect([a1.closed, a2.closed, b.closed]).toEqual([true, true, false]);
    expect(clients.size).toBe(1);
  });
});

describe('ClientRegistry', () => {
  it('broadcasts events and notifications to every open socket and skips closed ones', async () => {
    const { clients, connect } = await setup();
    const a = connect('s1');
    const b = connect('s2');
    b.isOpen = false;
    clients.broadcast('books:changed');
    clients.notify('Build done', 'Two formats');
    expect(a.frames).toEqual([
      { t: 'event', ch: 'books:changed', args: [] },
      { t: 'notify', title: 'Build done', body: 'Two formats' },
    ]);
    expect(b.frames).toEqual([]);
  });
});

describe('WebHost', () => {
  it('picks the call\'s uploads, never a folder, and cancels when there are none', async () => {
    const { host } = await setup();
    const ctx = (uploads: string[]) => ({ sender: { uploads, downloads: [] } as WebCallState, reply: vi.fn() });
    expect(await host.pickFiles({}, ctx(['/u/a.md']))).toEqual(['/u/a.md']);
    expect(await host.pickFiles({}, ctx([]))).toBeNull();
    expect(await host.pickFiles({ directory: true }, ctx(['/u/a.md']))).toBeNull();
    expect(await host.pickFiles({}, null)).toBeNull();
  });

  it('makes no download without a call to attach it to', async () => {
    const { host } = await setup();
    expect(await host.saveFile({ defaultPath: 'x.zip' }, null)).toBeNull();
  });

  it('reports a page on screen as focus, and refuses to relaunch', async () => {
    const { host, connect } = await setup();
    expect(host.isFocused()).toBe(false);
    const c = connect();
    c.visible = true;
    expect(host.isFocused()).toBe(true);
    expect(() => host.relaunch()).toThrow(/Restart/);
    expect(host.isWindowMaximized()).toBe(false);
    expect(await host.openPath()).toMatch(/not supported/);
  });

  it('turns a notification into a socket frame', async () => {
    const { host, connect } = await setup();
    const c = connect();
    host.notify('Title', 'Body');
    expect(c.frames).toEqual([{ t: 'notify', title: 'Title', body: 'Body' }]);
  });
});
