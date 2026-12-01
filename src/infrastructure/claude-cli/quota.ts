import { execFile } from 'child_process';
import { promisify } from 'util';
import type { IQuotaProbe } from '@domain/interfaces';
import type { QuotaSnapshot, QuotaWindow } from '@domain/types';
import { CLAUDE_CLI_PROVIDER_ID } from '@domain/constants';

const execFileAsync = promisify(execFile);

const PROBE_TIMEOUT_MS = 20_000;

/**
 * `/usage` in print mode answers from the CLI itself: no model call, no
 * tokens. Settings, MCP servers and session files are skipped to keep it fast.
 */
export const QUOTA_PROBE_ARGS: readonly string[] = [
  '-p', '/usage',
  '--setting-sources', '',
  '--strict-mcp-config',
  '--no-session-persistence',
];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function parseWindow(raw: unknown, now: number): QuotaWindow | undefined {
  if (!isRecord(raw)) return undefined;
  const { utilization, resetsAt, status } = raw;
  if (typeof utilization !== 'number' || !Number.isFinite(utilization)) return undefined;
  return {
    utilization,
    resetsAt: typeof resetsAt === 'number' && Number.isFinite(resetsAt) ? resetsAt : null,
    ...(typeof status === 'string' ? { status } : {}),
    capturedAt: now,
  };
}

/**
 * Reads the CLI's `rate_limit_event` (undocumented). Returns null when the
 * shape isn't the one seen in CLI 2.1.x, so a changed CLI hides the display
 * instead of showing wrong figures.
 */
export function parseRateLimitEvent(event: Record<string, unknown>, now: number = Date.now()): QuotaSnapshot | null {
  const info = event.rate_limit_info;
  if (!isRecord(info) || !isRecord(info.unifiedWindows)) return null;
  const fiveHour = parseWindow(info.unifiedWindows.five_hour, now);
  const sevenDay = parseWindow(info.unifiedWindows.seven_day, now);
  if (!fiveHour && !sevenDay) return null;
  return {
    providerId: CLAUDE_CLI_PROVIDER_ID,
    ...(fiveHour ? { fiveHour } : {}),
    ...(sevenDay ? { sevenDay } : {}),
    isUsingOverage: info.isUsingOverage === true,
    capturedAt: now,
    source: 'stream',
  };
}

const SESSION_LINE = /^Current session:\s*(\d+(?:\.\d+)?)%\s*used(?:\s*·\s*resets\s+(.+))?$/im;
const WEEK_LINE = /^Current week \(all models\):\s*(\d+(?:\.\d+)?)%\s*used(?:\s*·\s*resets\s+(.+))?$/im;

// eslint-disable-next-line no-control-regex
const ANSI_PATTERN = /\x1b\[[0-9;]*[A-Za-z]/g;

function stripAnsi(text: string): string {
  return text.replace(ANSI_PATTERN, '');
}

function windowFromLine(match: RegExpMatchArray | null, now: number): QuotaWindow | undefined {
  if (!match) return undefined;
  const percent = Number(match[1]);
  if (!Number.isFinite(percent)) return undefined;
  const label = match[2]?.trim();
  return { utilization: percent / 100, resetsAt: null, ...(label ? { resetsLabel: label } : {}), capturedAt: now };
}

/** Reads the text of `claude -p /usage`. Null when neither usage line is present (API-key login, changed wording). */
export function parseUsageText(text: string, now: number = Date.now()): QuotaSnapshot | null {
  const fiveHour = windowFromLine(stripAnsi(text).match(SESSION_LINE), now);
  const sevenDay = windowFromLine(stripAnsi(text).match(WEEK_LINE), now);
  if (!fiveHour && !sevenDay) return null;
  return {
    providerId: CLAUDE_CLI_PROVIDER_ID,
    ...(fiveHour ? { fiveHour } : {}),
    ...(sevenDay ? { sevenDay } : {}),
    // The text view doesn't say; the next call's event corrects it.
    isUsingOverage: false,
    capturedAt: now,
    source: 'usage-probe',
  };
}

let warnedUnparsed = false;

export class ClaudeQuotaProbe implements IQuotaProbe {
  async probe(): Promise<QuotaSnapshot | null> {
    try {
      const { stdout } = await execFileAsync('claude', [...QUOTA_PROBE_ARGS], {
        timeout: PROBE_TIMEOUT_MS,
        windowsHide: true,
      });
      const snapshot = parseUsageText(stdout);
      if (!snapshot && stdout.trim() && !warnedUnparsed) {
        // Wording may have changed in a CLI update; say so once instead of failing silently.
        warnedUnparsed = true;
        console.warn('[quota] `claude -p /usage` output not recognised; quota display stays hidden.');
      }
      return snapshot;
    } catch {
      return null;
    }
  }
}
