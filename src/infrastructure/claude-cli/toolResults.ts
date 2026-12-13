import type { SubagentOutcome } from '@domain/types';

/** Error text is kept with the message, so it is capped. */
const MAX_ERROR_CHARS = 2000;
const MAX_TARGET_CHARS = 300;

/** Input fields that name what a tool call acts on, in order of preference. */
const TARGET_FIELDS = ['file_path', 'path', 'notebook_path', 'url', 'command', 'from', 'query', 'pattern'];

/** What a tool call acts on: a path, URL, command or query. */
export function toolTarget(input: unknown): string | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const record = input as Record<string, unknown>;
  for (const field of TARGET_FIELDS) {
    const value = record[field];
    if (typeof value === 'string' && value) return value.slice(0, MAX_TARGET_CHARS);
  }
  return undefined;
}

/** A `tool_result` block's content is a string or a list of text blocks. */
export function toolResultText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((part) => (typeof part?.text === 'string' ? (part.text as string) : ''))
    .filter(Boolean)
    .join('\n');
}

export function toolErrorText(content: unknown): string | undefined {
  const text = toolResultText(content).replace(/<\/?tool_use_error>/g, '').trim();
  if (!text) return undefined;
  return text.length > MAX_ERROR_CHARS ? `${text.slice(0, MAX_ERROR_CHARS)}…` : text;
}

/** The CLI's note on a subagent that ran out of turns. Its status still says "completed". */
const TURN_LIMIT_NOTE = /NOTE: this agent stopped at its \d+-turn limit[^\n]*/;

/**
 * How a subagent ended, read from the Agent call's result. Returns no outcome
 * for a background launch, which only says that the subagent started.
 */
export function subagentOutcome(
  isError: boolean,
  content: unknown,
  resultMeta: Record<string, unknown> | undefined,
): { outcome?: SubagentOutcome; note?: string } {
  if (isError) return { outcome: 'failed' };
  const limit = TURN_LIMIT_NOTE.exec(toolResultText(content));
  if (limit) return { outcome: 'turn-limit', note: limit[0] };
  const status = resultMeta?.status;
  if (status === 'async_launched') return {};
  if (typeof status === 'string' && status !== 'completed') return { outcome: 'failed', note: `Subagent status: ${status}` };
  return { outcome: 'completed' };
}
