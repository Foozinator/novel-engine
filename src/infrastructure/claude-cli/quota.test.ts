import { describe, it, expect } from 'vitest';
import { parseRateLimitEvent, parseUsageText } from './quota';

// Shape captured from Claude CLI 2.1.318 on a Pro plan.
const EVENT = {
  type: 'rate_limit_event',
  rate_limit_info: {
    status: 'allowed_warning',
    isUsingOverage: false,
    unifiedWindows: {
      five_hour: { utilization: 0.14, resetsAt: 1796127000, status: 'allowed' },
      seven_day: { utilization: 0.79, resetsAt: 1796313600, status: 'allowed_warning', surpassedThreshold: 0.75 },
    },
  },
};

describe('parseRateLimitEvent', () => {
  it('reads both windows as fractions', () => {
    const s = parseRateLimitEvent(EVENT, 1000)!;
    expect(s.fiveHour).toEqual({ utilization: 0.14, resetsAt: 1796127000, status: 'allowed', capturedAt: 1000 });
    expect(s.sevenDay?.utilization).toBe(0.79);
    expect(s.isUsingOverage).toBe(false);
    expect(s.source).toBe('stream');
    expect(s.capturedAt).toBe(1000);
  });

  it('carries the overage flag', () => {
    const e = { ...EVENT, rate_limit_info: { ...EVENT.rate_limit_info, isUsingOverage: true } };
    expect(parseRateLimitEvent(e)?.isUsingOverage).toBe(true);
  });

  it('returns null when the shape changes', () => {
    expect(parseRateLimitEvent({ type: 'rate_limit_event' })).toBeNull();
    expect(parseRateLimitEvent({ rate_limit_info: { unifiedWindows: {} } })).toBeNull();
    expect(parseRateLimitEvent({ rate_limit_info: { unifiedWindows: { five_hour: { utilization: 'x' } } } })).toBeNull();
  });
});

describe('parseUsageText', () => {
  const TEXT = `You are currently using your subscription to power your Claude Code usage

Current session: 14% used · resets Dec 1, 6:09am (America/Chicago)
Current week (all models): 79% used · resets Dec 3, 9:59am (America/Chicago)
`;

  it('reads percentages and keeps the reset text', () => {
    const s = parseUsageText(TEXT, 5)!;
    expect(s.fiveHour).toEqual({ utilization: 0.14, resetsAt: null, resetsLabel: 'Dec 1, 6:09am (America/Chicago)', capturedAt: 5 });
    expect(s.sevenDay?.utilization).toBe(0.79);
    expect(s.source).toBe('usage-probe');
  });

  it('ignores colour codes', () => {
    expect(parseUsageText('\x1b[1m\x1b[0mCurrent session: 14% used')?.fiveHour?.utilization).toBe(0.14);
  });

  it('returns null for accounts without a quota or unknown wording', () => {
    expect(parseUsageText('You are using an API key.')).toBeNull();
    expect(parseUsageText('')).toBeNull();
  });
});
