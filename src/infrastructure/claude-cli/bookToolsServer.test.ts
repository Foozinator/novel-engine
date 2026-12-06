import path from 'node:path';
import os from 'node:os';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startBookToolsServer, type BookToolsServer } from './bookToolsServer';

let base: string;
let server: BookToolsServer;
let onMoved: (absPath: string) => void;
let url: string;
let headers: Record<string, string>;

async function rpc(method: string, params: object = {}, extra: Record<string, string> = {}): Promise<Response> {
  return fetch(url, { method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
}
async function call(name: string, args: object): Promise<{ isError?: boolean; content: { text: string }[] }> {
  const body = await (await rpc('tools/call', { name, arguments: args })).json() as { result: { content: { text: string }[] } };
  return body.result;
}

beforeEach(async () => {
  base = mkdtempSync(path.join(os.tmpdir(), 'ne-book-server-'));
  mkdirSync(path.join(base, 'b'));
  writeFileSync(path.join(base, 'b', 'a.md'), 'one two');
  onMoved = vi.fn<(absPath: string) => void>();
  server = await startBookToolsServer({ bookRoot: path.join(base, 'b'), trashRoot: path.join(base, 'trash'), onMoved });
  ({ url, headers } = (server.mcpConfig as { mcpServers: { book: { url: string; headers: Record<string, string> } } }).mcpServers.book);
});
afterEach(() => {
  server.close();
  rmSync(base, { recursive: true, force: true });
});

describe('book tools server', () => {
  it('listens on loopback only', () => {
    expect(new URL(url).hostname).toBe('127.0.0.1');
  });

  it('refuses a missing or wrong token, and any browser origin', async () => {
    expect((await fetch(url, { method: 'POST', body: '{}' })).status).toBe(403);
    expect((await rpc('tools/list', {}, { Authorization: `Bearer ${'0'.repeat(64)}` })).status).toBe(403);
    expect((await rpc('tools/list', {}, { Origin: 'http://example.com' })).status).toBe(403);
  });

  it('limits the body', async () => {
    expect((await rpc('tools/call', { pad: 'x'.repeat(300 * 1024) })).status).toBe(413);
  });

  it('lists the three tools', async () => {
    const body = await (await rpc('tools/list')).json() as { result: { tools: { name: string }[] } };
    expect(body.result.tools.map((t) => t.name)).toEqual(['move', 'trash', 'word_count']);
  });

  it('moves and reports the new path', async () => {
    expect((await call('move', { from: 'a.md', to: 'c.md' })).isError).toBeUndefined();
    expect(onMoved).toHaveBeenCalledWith(path.join(base, 'b', 'c.md'));
  });

  it('returns refusals and bad arguments as tool errors', async () => {
    for (const [name, args] of [['trash', { path: '..' }], ['move', { from: 1 }], ['erase', {}]] as const) {
      expect((await call(name, args)).isError).toBe(true);
    }
    expect(onMoved).not.toHaveBeenCalled();
  });
});
