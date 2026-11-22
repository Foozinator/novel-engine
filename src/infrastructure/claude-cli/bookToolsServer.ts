import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { CLAUDE_CLI_BOOK_TOOLS, CLAUDE_CLI_BOOK_TOOLS_SERVER } from '@domain/constants';
import { BookFileTools, BookToolError } from './bookFileTools';

const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const MAX_BODY_BYTES = 256 * 1024;

type ToolName = (typeof CLAUDE_CLI_BOOK_TOOLS)[number];

const TOOL_DEFINITIONS: Record<ToolName, { description: string; inputSchema: object }> = {
  move: {
    description:
      'Move or rename a file or folder inside this book. Parent folders are created. Never overwrites and never changes a file extension.',
    inputSchema: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'Current path, relative to the book folder' },
        to: { type: 'string', description: 'New path, relative to the book folder' },
      },
      required: ['from', 'to'],
      additionalProperties: false,
    },
  },
  trash: {
    description: "Remove a file or folder from this book by moving it to the app's trash folder. The author can restore it.",
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Path relative to the book folder' } },
      required: ['path'],
      additionalProperties: false,
    },
  },
  word_count: {
    description: 'Count the words in files in this book, like wc -w.',
    inputSchema: {
      type: 'object',
      properties: { paths: { type: 'array', items: { type: 'string' }, description: 'Paths relative to the book folder' } },
      required: ['paths'],
      additionalProperties: false,
    },
  },
};

export type BookToolsServer = {
  /** Content of the file given to `--mcp-config`. Holds this run's token. */
  mcpConfig: object;
  close: () => void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, name: string): string {
  if (typeof value !== 'string') throw new BookToolError(`"${name}" must be a string.`);
  return value;
}

async function callTool(
  tools: BookFileTools,
  onMoved: (absPath: string) => void,
  name: unknown,
  args: Record<string, unknown>,
): Promise<string> {
  switch (name) {
    case 'move': {
      const to = text(args.to, 'to');
      onMoved(await tools.move(text(args.from, 'from'), to));
      return `Moved to ${to}.`;
    }
    case 'trash':
      await tools.trash(text(args.path, 'path'));
      return 'Moved to the trash folder.';
    case 'word_count': {
      if (!Array.isArray(args.paths)) throw new BookToolError('"paths" must be a list.');
      const counts = await tools.wordCount(args.paths.map((p) => text(p, 'paths')));
      return counts.map((c) => `${c.words} ${c.path}`).join('\n');
    }
    default:
      throw new BookToolError('Unknown tool.');
  }
}

async function readBody(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf-8');
}

/**
 * A small MCP server (Streamable HTTP, JSON responses only) that offers
 * BookFileTools to one CLI run. It listens on loopback, on a random port, with
 * a token made for that run, and is closed when the run ends. It runs in the
 * app's process, so it needs no Node binary and no RunAsNode.
 */
export async function startBookToolsServer(options: {
  bookRoot: string;
  trashRoot: string;
  onMoved: (absPath: string) => void;
}): Promise<BookToolsServer> {
  const tools = new BookFileTools(options.bookRoot, options.trashRoot);
  const expected = Buffer.from(`Bearer ${randomBytes(32).toString('hex')}`);
  let host = '';

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const reply = (status: number, body?: object): void => {
      res.writeHead(status, body ? { 'content-type': 'application/json' } : {});
      res.end(body ? JSON.stringify(body) : undefined);
    };

    const given = Buffer.from(req.headers.authorization ?? '');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return reply(403);
    if (req.headers.host !== host || req.headers.origin !== undefined) return reply(403);
    if (req.url !== '/mcp') return reply(404);
    if (req.method !== 'POST') return reply(405);

    const body = await readBody(req);
    if (body === null) return reply(413);

    let message: unknown;
    try {
      message = JSON.parse(body);
    } catch {
      return reply(400);
    }
    if (!isRecord(message)) return reply(400);

    const { id, method } = message;
    if (id === undefined) return reply(202);
    const params = isRecord(message.params) ? message.params : {};
    const result = (value: object): void => reply(200, { jsonrpc: '2.0', id, result: value });

    switch (method) {
      case 'initialize': {
        const requested = String(params.protocolVersion);
        return result({
          protocolVersion: PROTOCOL_VERSIONS.includes(requested) ? requested : PROTOCOL_VERSIONS[0],
          capabilities: { tools: {} },
          serverInfo: { name: CLAUDE_CLI_BOOK_TOOLS_SERVER, version: '1' },
        });
      }
      case 'ping':
        return result({});
      case 'tools/list':
        return result({ tools: CLAUDE_CLI_BOOK_TOOLS.map((name) => ({ name, ...TOOL_DEFINITIONS[name] })) });
      case 'tools/call': {
        try {
          const args = isRecord(params.arguments) ? params.arguments : {};
          const output = await callTool(tools, options.onMoved, params.name, args);
          return result({ content: [{ type: 'text', text: output }] });
        } catch (err) {
          // Only our own refusals go to the agent verbatim. System errors hold absolute paths.
          const code = (err as NodeJS.ErrnoException).code ?? 'unknown error';
          const output = err instanceof BookToolError ? err.message : `The file operation failed (${code}).`;
          return result({ content: [{ type: 'text', text: output }], isError: true });
        }
      }
      default:
        return reply(200, { jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } });
    }
  };

  const server = createServer((req, res) => {
    handle(req, res).catch(() => res.destroy());
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  host = `127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    mcpConfig: {
      mcpServers: {
        [CLAUDE_CLI_BOOK_TOOLS_SERVER]: {
          type: 'http',
          url: `http://${host}/mcp`,
          headers: { Authorization: expected.toString() },
          // Offer the tools from the first turn rather than through ToolSearch.
          alwaysLoad: true,
        },
      },
    },
    close: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}
