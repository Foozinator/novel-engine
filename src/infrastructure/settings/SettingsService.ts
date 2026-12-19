import { readFile, writeFile } from 'node:fs/promises';
import { execFile as execFileCb } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';

import type { AppSettings } from '@domain/types';
import type { ISettingsService } from '@domain/interfaces';
import { DEFAULT_SETTINGS } from '@domain/constants';
import { migrateClaudeModelAliases } from './claudeModelMigration';
import { findCodexOnPath } from '../codex-cli/codexRun';

const execFile = promisify(execFileCb);

export class SettingsService implements ISettingsService {
  private readonly settingsPath: string;
  /** In-memory settings cache — invalidated on every write so reads are always fresh post-update. */
  private _cache: AppSettings | null = null;

  constructor(
    userDataPath: string,
    /** Finds the Codex executable; a bare name wouldn't run an npm install on Windows. */
    private findCodex: () => string | undefined = findCodexOnPath,
  ) {
    this.settingsPath = join(userDataPath, 'settings.json');
  }

  async load(): Promise<AppSettings> {
    if (this._cache !== null) return this._cache;
    try {
      const raw = await readFile(this.settingsPath, 'utf-8');
      const stored: Partial<AppSettings> = JSON.parse(raw);
      const merged: AppSettings = { ...DEFAULT_SETTINGS, ...stored };
      const migrated = migrateClaudeModelAliases(merged);
      if (migrated !== merged) {
        try {
          await writeFile(this.settingsPath, JSON.stringify(migrated, null, 2), 'utf-8');
          console.log('[settings] Migrated Claude CLI models to aliases (opus/sonnet/haiku)');
        } catch (err) {
          // Keep the migrated values in memory; the write is retried on next load.
          console.error('[settings] Failed to persist Claude model alias migration:', err);
        }
      }
      this._cache = migrated;
      return this._cache;
    } catch {
      // ENOENT or malformed JSON — use defaults for first launch
      this._cache = { ...DEFAULT_SETTINGS };
      return this._cache;
    }
  }

  async update(partial: Partial<AppSettings>): Promise<void> {
    const current = await this.load();
    const merged = { ...current, ...partial };
    await writeFile(this.settingsPath, JSON.stringify(merged, null, 2), 'utf-8');
    // Update the cache to the written values so the next load() is instant
    this._cache = merged;
  }

  async detectClaudeCli(): Promise<boolean> {
    try {
      // Only use --version — `claude doctor` is interactive (prompts "Press Enter")
      // and will hang indefinitely when called from a child process with no stdin.
      const { stdout } = await execFile('claude', ['--version'], { timeout: 10_000 });
      const found = stdout.trim().length > 0;
      await this.update({ hasClaudeCli: found });
      return found;
    } catch {
      // CLI not found or timed out
      await this.update({ hasClaudeCli: false });
      return false;
    }
  }

  async detectCodexCli(): Promise<boolean> {
    try {
      const executable = this.findCodex();
      if (!executable) throw new Error('Codex CLI not found');
      const { stdout, stderr } = await execFile(executable, ['--version'], { timeout: 10_000 });
      const found = `${stdout}${stderr}`.trim().length > 0;
      await this.update({ hasCodexCli: found });
      return found;
    } catch {
      await this.update({ hasCodexCli: false });
      return false;
    }
  }

  async detectOllamaCli(): Promise<boolean> {
    try {
      const { stdout } = await execFile('ollama', ['--version'], { timeout: 10_000 });
      const found = stdout.trim().length > 0;
      await this.update({ hasOllamaCli: found });
      return found;
    } catch {
      // CLI not found or timed out
      await this.update({ hasOllamaCli: false });
      return false;
    }
  }
}
