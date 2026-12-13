import { describe, expect, it } from 'vitest';
import {
  buildClaudeCliAllowedTools,
  CLAUDE_CLI_AGENT_TOOLS,
  DEFAULT_SETTINGS,
  isSafePathSegment,
  toClaudeCliRulePath,
} from './constants';

describe('toClaudeCliRulePath', () => {
  it('marks POSIX absolute paths with a double slash', () => {
    expect(toClaudeCliRulePath('/home/u/.config/Novel Engine Spur/books/**'))
      .toBe('//home/u/.config/Novel Engine Spur/books/**');
  });

  it('converts Windows drive paths to the CLI POSIX form', () => {
    expect(toClaudeCliRulePath('C:\\Users\\u\\AppData\\Roaming\\Novel Engine Spur\\books/**'))
      .toBe('//c/Users/u/AppData/Roaming/Novel Engine Spur/books/**');
  });
});

describe('buildClaudeCliAllowedTools', () => {
  const scopes = ['/data/books/**', '/data/author-profile.md'];

  it('scopes the file tools to each path and never grants them bare', () => {
    const tools = buildClaudeCliAllowedTools({ scopes, webFetch: true }).split(',');
    for (const tool of ['Read', 'Write', 'Edit', 'Grep', 'Glob']) {
      expect(tools).toContain(`${tool}(//data/books/**)`);
      expect(tools).toContain(`${tool}(//data/author-profile.md)`);
      expect(tools).not.toContain(tool);
    }
  });

  it('includes WebFetch only when enabled; WebSearch either way', () => {
    expect(buildClaudeCliAllowedTools({ scopes, webFetch: true }).split(',')).toContain('WebFetch');
    const off = buildClaudeCliAllowedTools({ scopes, webFetch: false }).split(',');
    expect(off).not.toContain('WebFetch');
    expect(off).toContain('WebSearch');
  });

  it('grants no shell and no skills', () => {
    const tools = buildClaudeCliAllowedTools({ scopes, webFetch: true, bookTools: true }).split(',');
    for (const name of ['Bash', 'PowerShell', 'Monitor', 'Skill', 'Workflow']) {
      expect(tools.filter((t) => t.startsWith(name))).toEqual([]);
      expect(CLAUDE_CLI_AGENT_TOOLS).not.toContain(name);
    }
  });

  it('allows the book tools only when the run has them', () => {
    expect(buildClaudeCliAllowedTools({ scopes, webFetch: true })).not.toContain('mcp__');
    expect(buildClaudeCliAllowedTools({ scopes, webFetch: true, bookTools: true }).split(','))
      .toEqual(expect.arrayContaining(['mcp__book__move', 'mcp__book__trash', 'mcp__book__word_count']));
  });
});

describe('isSafePathSegment', () => {
  it.each(['my-book', 'My Book', '__pitch-room__', '..notes'])('accepts %j', (value) => {
    expect(isSafePathSegment(value)).toBe(true);
  });

  it.each(['', '.', '..', '...', '. .', ' ', '.. ', '../x', 'a/b', 'a\\b', '/etc', 'C:x', 'a\0b', undefined, 42])('rejects %j', (value) => {
    expect(isSafePathSegment(value)).toBe(false);
  });
});

describe('DEFAULT_SETTINGS.allowWebFetch', () => {
  it('is on by default', () => {
    expect(DEFAULT_SETTINGS.allowWebFetch).toBe(true);
  });
});
