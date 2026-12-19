import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModelInfo } from '@domain/types';
import { fetchCodexModels } from './modelDiscovery';

const fallback: ModelInfo[] = [
  { id: 'old-fallback', label: 'Old', description: 'fallback', providerId: 'codex-cli', supportsThinking: true, supportsToolUse: true },
];
const catalog = JSON.stringify({
  models: [
    { slug: 'gpt-x-one', display_name: 'GPT X One', description: 'The big one', visibility: 'list' },
    { slug: 'gpt-x-two', display_name: 'GPT X Two', visibility: 'list' },
    { slug: 'codex-auto-review', display_name: 'Auto Review', visibility: 'hide' },
  ],
});

let home: string;
beforeEach(() => {
  home = mkdtempSync(path.join(os.tmpdir(), 'ne-codex-home-'));
  vi.stubEnv('CODEX_HOME', home);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

describe('fetchCodexModels', () => {
  it('uses the catalog the CLI ships when there is no cache, and leaves hidden models out', async () => {
    const models = await fetchCodexModels(fallback, async () => catalog);
    expect(models.map((m) => m.id)).toEqual(['gpt-x-one', 'gpt-x-two']);
    expect(models[0]).toMatchObject({ label: 'GPT X One', description: 'The big one', providerId: 'codex-cli' });
  });

  it('prefers the cache in CODEX_HOME to running the CLI', async () => {
    writeFileSync(path.join(home, 'models_cache.json'), JSON.stringify({ models: [{ slug: 'gpt-cached-model', visibility: 'list' }] }));
    const readCatalog = vi.fn(async () => catalog);
    const models = await fetchCodexModels(fallback, readCatalog);
    expect(models.map((m) => m.id)).toEqual(['gpt-cached-model']);
    expect(readCatalog).not.toHaveBeenCalled();
  });

  it('offers nothing from a catalog whose models are all hidden, rather than listing the hidden ones', async () => {
    const allHidden = JSON.stringify({ models: [{ slug: 'codex-auto-review', display_name: 'Auto Review', visibility: 'hide' }] });
    const models = await fetchCodexModels(fallback, async () => allHidden);
    expect(models.map((m) => m.id)).toEqual(['old-fallback']);
  });

  it('still reads model ids from a cache that is not in the catalog shape', async () => {
    writeFileSync(path.join(home, 'models_cache.json'), JSON.stringify({ available: [{ id: 'gpt-odd-shape' }] }));
    const models = await fetchCodexModels(fallback, async () => catalog);
    expect(models.map((m) => m.id)).toEqual(['gpt-odd-shape']);
  });

  it('falls back to the built-in list when neither source works', async () => {
    const models = await fetchCodexModels(fallback, async () => { throw new Error('codex not installed'); });
    expect(models.map((m) => m.id)).toEqual(['old-fallback']);
  });
});
