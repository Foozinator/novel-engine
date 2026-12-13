import { describe, expect, it } from 'vitest';
import type { ToolUseInfo } from './types';
import {
  EMPTY_TOOL_REPORT,
  addToolToReport,
  formatToolSummary,
  groupRefusals,
  hasToolReport,
  repeatedlyRefusedTools,
} from './toolReport';

const refused = (toolId: string, target: string): ToolUseInfo => ({
  toolId,
  toolName: 'Read',
  status: 'error',
  refused: true,
  target,
});

describe('toolReport', () => {
  it('ignores successful calls', () => {
    const report = addToolToReport(EMPTY_TOOL_REPORT, { toolId: 'a', toolName: 'Read', status: 'complete' });
    expect(report).toBe(EMPTY_TOOL_REPORT);
    expect(hasToolReport(report)).toBe(false);
  });

  it('counts one call once when a later event adds detail', () => {
    const first = addToolToReport(EMPTY_TOOL_REPORT, {
      toolId: 'a', toolName: 'Read', status: 'error', error: 'denied', parentToolId: 'p',
    });
    const report = addToolToReport(first, refused('a', '/x'));

    expect(report.failures).toEqual([
      { toolId: 'a', toolName: 'Read', target: '/x', error: 'denied', refused: true, parentToolId: 'p' },
    ]);
    expect(formatToolSummary(report)).toBe('0 tool calls failed, 1 refused.');
  });

  it('groups refusals by tool and target and flags a repeated tool', () => {
    const report = [refused('a', '/x'), refused('b', '/x'), refused('c', '/y')].reduce(addToolToReport, EMPTY_TOOL_REPORT);

    expect(groupRefusals(report)).toEqual([
      { toolName: 'Read', target: '/x', count: 2 },
      { toolName: 'Read', target: '/y', count: 1 },
    ]);
    expect(repeatedlyRefusedTools(report)).toEqual([{ toolName: 'Read', count: 3 }]);
  });

  it('does not call one refusal an allowlist gap', () => {
    expect(repeatedlyRefusedTools(addToolToReport(EMPTY_TOOL_REPORT, refused('a', '/x')))).toEqual([]);
  });
});
