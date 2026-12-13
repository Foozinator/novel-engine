# syntax=docker/dockerfile:1
#
# Novel Engine Spur in a container (#74). Two images come out of this file:
# `app` (the headless server and the Claude CLI) and `egress` (the outbound
# proxy). Everything from outside is pinned. See docs/CONTAINER.md.

ARG NODE_IMAGE=node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070

# Claude Code, from Anthropic's release host. To bump it: take the linux-x64
# checksum from .../claude-code-releases/<version>/manifest.json, then rerun
# docker/smoke.sh. Agent containment relies on CLI flags, so check a new version
# before using it on real books.
ARG CLAUDE_VERSION=2.1.330
ARG CLAUDE_SHA256=f390eaa0814e6a1bff74cbb47acb74cb9c89d30ced809fe0af5af00c7bfe8ebb

FROM ${NODE_IMAGE} AS base
ARG TARGETARCH
RUN test "${TARGETARCH:-amd64}" = amd64 || { echo "This image is built for x64 (amd64) only." >&2; exit 1; }

FROM base AS build
WORKDIR /src
COPY package.json package-lock.json ./
# No install scripts: better-sqlite3 ships prebuilt binaries, and Electron is not needed.
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build:server

FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

FROM base AS pandoc
WORKDIR /work
COPY scripts/download-pandoc.js scripts/
RUN node scripts/download-pandoc.js

FROM scratch AS claude
ARG CLAUDE_VERSION
ARG CLAUDE_SHA256
ADD --checksum=sha256:${CLAUDE_SHA256} --chmod=755 \
  https://downloads.claude.ai/claude-code-releases/${CLAUDE_VERSION}/linux-x64/claude /claude

FROM base AS egress
COPY --from=build /src/.vite/egress/main.cjs /app/egress.cjs
USER node
EXPOSE 3128
CMD ["node", "/app/egress.cjs"]

FROM base AS app
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json LICENSE ./
COPY --from=build /src/.vite/server ./.vite/server
COPY --from=build /src/.vite/web ./.vite/web
COPY agents ./agents
COPY docs/USER_GUIDE.md ./docs/USER_GUIDE.md
COPY --from=pandoc /work/resources/pandoc ./resources/pandoc
COPY --from=claude /claude /opt/claude/claude
COPY --chmod=755 docker/claude /usr/local/bin/claude
# Not `COPY --chmod=644`: that mode would also land on the new folder, and the CLI couldn't open it.
RUN install -d -m 755 /etc/claude-code
COPY docker/managed-settings.json /etc/claude-code/managed-settings.json
RUN chmod 644 /etc/claude-code/managed-settings.json
# A new named volume takes its ownership from the folder it is mounted on.
RUN install -d -o node -g node /data /claude-state /state /import

ENV NODE_ENV=production \
    HOME=/home/node \
    NOVEL_ENGINE_DATA_DIR=/data \
    SPUR_STATE_DIR=/state \
    CLAUDE_CONFIG_DIR=/claude-state \
    SPUR_APP_ROOT=/app \
    SPUR_IMPORT_DIR=/import \
    SPUR_BIND=0.0.0.0 \
    SPUR_ALLOWED_ORIGINS=https://localhost:8443 \
    SPUR_CLAUDE_ONLY=true \
    DISABLE_AUTOUPDATER=1 \
    DISABLE_TELEMETRY=1 \
    DISABLE_ERROR_REPORTING=1 \
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1

USER node
EXPOSE 8420
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=2s \
  CMD ["node", "-e", "require('net').connect(8420,'127.0.0.1').on('connect',()=>process.exit(0)).on('error',()=>process.exit(1))"]
CMD ["node", ".vite/server/main.cjs"]
