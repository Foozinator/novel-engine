import { lookup } from 'node:dns/promises';
import { createPolicy, PolicyError } from './policy';
import { createEgressProxy } from './proxy';

/**
 * Entry point of the outbound proxy container (#74). It reads the same
 * `SPUR_ALLOW_WEB_FETCH` as the server, at start: changing it takes a restart.
 */

const TRUE = new Set(['1', 'true', 'yes', 'on']);

function main(): void {
  const allowPublic = TRUE.has((process.env.SPUR_ALLOW_WEB_FETCH ?? '').trim().toLowerCase());
  const policy = createPolicy({ allowPublic, extraBlocked: process.env.SPUR_EGRESS_BLOCK });
  const port = Number(process.env.SPUR_EGRESS_PORT ?? '3128');

  const server = createEgressProxy({
    policy,
    lookup: async (host) => (await lookup(host, { family: 4, all: true })).map((a) => a.address),
  });
  server.maxConnections = 256;
  server.listen(port, '0.0.0.0', () => {
    console.log(
      `[egress] listening on ${port}. ${allowPublic ? 'Page fetching is ON: any public HTTPS host.' : `Allowed: ${policy.allowedHosts.join(', ')}`}`,
    );
  });

  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => process.exit(0));
}

try {
  main();
} catch (err) {
  console.error(err instanceof PolicyError ? `[egress] ${err.message}` : err);
  process.exit(1);
}
