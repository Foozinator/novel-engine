import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanupTempDirs, makeTempDir } from '../test/tempDir';
import { GuardError, createGuard, isInside } from './channelGuard';

afterEach(cleanupTempDirs);

async function setup(over: { importDir?: boolean; allowWebFetch?: boolean; claudeOnly?: boolean } = {}) {
  const root = await makeTempDir();
  const uploadsDir = path.join(root, 'uploads');
  const importDir = path.join(root, 'import');
  fs.mkdirSync(uploadsDir);
  fs.mkdirSync(importDir);
  fs.writeFileSync(path.join(uploadsDir, 'a.md'), 'x');
  fs.mkdirSync(path.join(importDir, 'old'));
  const guard = createGuard({
    uploadsDir,
    importDir: over.importDir === false ? null : importDir,
    allowWebFetch: over.allowWebFetch ?? false,
    claudeOnly: over.claudeOnly,
  });
  return { root, uploadsDir, importDir, guard };
}

describe('isInside', () => {
  it('is true only for a real path below the root', async () => {
    const { uploadsDir } = await setup();
    expect(isInside(uploadsDir, path.join(uploadsDir, 'a.md'))).toBe(true);
    expect(isInside(uploadsDir, uploadsDir)).toBe(false);
    expect(isInside(uploadsDir, path.join(uploadsDir, '..', 'x'))).toBe(false);
    expect(isInside(uploadsDir, '/etc/passwd')).toBe(false);
    expect(isInside(uploadsDir, 'relative.md')).toBe(false);
    expect(isInside(uploadsDir, 42)).toBe(false);
  });

  // Creating a symlink on Windows needs a privilege CI and developers may not have.
  it.skipIf(process.platform === 'win32')('follows symlinks, so a link inside the root cannot point out of it', async () => {
    const { root, uploadsDir } = await setup();
    const outside = path.join(root, 'secret.md');
    fs.writeFileSync(outside, 's');
    fs.symlinkSync(outside, path.join(uploadsDir, 'link.md'));
    expect(isInside(uploadsDir, path.join(uploadsDir, 'link.md'))).toBe(false);
  });
});

describe('createGuard', () => {
  it('refuses the channels that act on the host', async () => {
    const { guard } = await setup();
    for (const ch of ['claudeCli:runUpdate', 'dataFolder:change', 'dataFolder:reset', 'shell:openPath']) {
      expect(() => guard(ch, []), ch).toThrow(GuardError);
    }
  });

  it('refuses the channels that return an absolute server path', async () => {
    const { guard } = await setup();
    for (const ch of ['books:getAbsolutePath', 'books:getCoverImagePath']) {
      expect(() => guard(ch, ['a-book', 'dist']), ch).toThrow(/Server paths/);
    }
  });

  it('refuses changes to providers when the Claude CLI is the only one', async () => {
    const { guard } = await setup({ claudeOnly: true });
    for (const ch of ['providers:add', 'providers:update', 'providers:remove']) {
      expect(() => guard(ch, [{}]), ch).toThrow(/Claude CLI only/);
    }
    expect(() => guard('providers:setDefault', ['ollama-cli'])).toThrow(/Claude CLI only/);
    expect(guard('providers:setDefault', ['claude-cli'])).toEqual({ allow: true, args: ['claude-cli'] });
  });

  it('keeps provider settings out of a settings update when the Claude CLI is the only one', async () => {
    const { guard } = await setup({ claudeOnly: true });
    const update = { theme: 'dark', activeProviderId: 'llama-server', providers: [{ baseUrl: 'http://10.0.0.1' }] };
    expect(guard('settings:update', [update])).toEqual({ allow: true, args: [{ theme: 'dark', allowWebFetch: false }] });
    expect(guard('settings:update', [{ activeProviderId: 'claude-cli' }])).toEqual({
      allow: true,
      args: [{ activeProviderId: 'claude-cli', allowWebFetch: false }],
    });
  });

  it('leaves providers alone on a server that is not limited to Claude', async () => {
    const { guard } = await setup();
    expect(guard('providers:add', [{}])).toEqual({ allow: true, args: [{}] });
    expect(guard('settings:update', [{ activeProviderId: 'ollama-cli' }])).toEqual({
      allow: true,
      args: [{ activeProviderId: 'ollama-cli', allowWebFetch: false }],
    });
  });

  it('drops window controls silently', async () => {
    const { guard } = await setup();
    expect(guard('window:minimize', [])).toEqual({ allow: false, silent: true });
  });

  it('lets a manuscript preview read only an uploaded file', async () => {
    const { guard, uploadsDir } = await setup();
    const ok = path.join(uploadsDir, 'a.md');
    expect(guard('import:preview', [ok])).toEqual({ allow: true, args: [ok] });
    expect(() => guard('import:preview', ['/etc/passwd'])).toThrow(/upload/);
    expect(() => guard('import:preview', [`${uploadsDir}/../../etc/passwd`])).toThrow(GuardError);
    expect(() => guard('import:preview', [])).toThrow(GuardError);
  });

  it('checks every file of a series preview', async () => {
    const { guard, uploadsDir } = await setup();
    const ok = path.join(uploadsDir, 'a.md');
    expect(guard('import:seriesPreview', [[ok, ok]]).allow).toBe(true);
    expect(() => guard('import:seriesPreview', [[ok, '/etc/passwd']])).toThrow(GuardError);
    expect(() => guard('import:seriesPreview', ['nope'])).toThrow(/list/);
  });

  it('limits a data-folder import to the import folder, and refuses it when none is set', async () => {
    const { guard, importDir } = await setup();
    const ok = path.join(importDir, 'old');
    expect(guard('import:dataFolderPreview', [ok]).allow).toBe(true);
    expect(guard('import:dataFolderCommit', [{ sourcePath: ok, books: [] }]).allow).toBe(true);
    expect(() => guard('import:dataFolderPreview', ['/home'])).toThrow(/import folder/);
    expect(() => guard('import:dataFolderCommit', [{ sourcePath: '/home' }])).toThrow(/import folder/);

    const none = await setup({ importDir: false });
    expect(() => none.guard('import:dataFolderPreview', [ok])).toThrow(/SPUR_IMPORT_DIR/);
  });

  it('pins allowWebFetch to the deployment setting, whatever the page sends', async () => {
    const off = await setup({ allowWebFetch: false });
    expect(off.guard('settings:update', [{ allowWebFetch: true, theme: 'dark' }])).toEqual({
      allow: true,
      args: [{ allowWebFetch: false, theme: 'dark' }],
    });
    const on = await setup({ allowWebFetch: true });
    expect(on.guard('settings:update', [{ theme: 'light' }])).toEqual({
      allow: true,
      args: [{ theme: 'light', allowWebFetch: true }],
    });
  });

  it('passes other channels through untouched', async () => {
    const { guard } = await setup();
    expect(guard('books:list', [])).toEqual({ allow: true, args: [] });
    expect(guard('books:getMeta', ['a-book'])).toEqual({ allow: true, args: ['a-book'] });
  });
});
