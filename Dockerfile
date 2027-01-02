# syntax=docker/dockerfile:1
#
# Novel Engine Spur in a container (#74). Three images come out of this file:
# `app` (the headless server and the Claude CLI), `egress` (the outbound proxy)
# and `caddy` (HTTPS, with the DuckDNS module for #94). Everything from outside
# is pinned. See docs/CONTAINER.md.

ARG NODE_IMAGE=node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070

# Claude Code, from Anthropic's release host. To bump it: take the linux-x64
# checksum from .../claude-code-releases/<version>/manifest.json, then rerun
# docker/smoke.sh. Agent containment relies on CLI flags, so check a new version
# before using it on real books.
ARG CLAUDE_VERSION=2.1.330
ARG CLAUDE_SHA256=f390eaa0814e6a1bff74cbb47acb74cb9c89d30ced809fe0af5af00c7bfe8ebb

# Caddy with the DuckDNS DNS-challenge module. To bump either, change the tag and
# digests together (docker buildx imagetools inspect caddy:<version>[-builder]).
ARG CADDY_VERSION=2.11.9
ARG CADDY_BUILDER=caddy:2.11.9-builder@sha256:409a9e515de42fb07fda78ac23b0c37f75d6a039858c399cad3de5c1c97eeeeb
ARG CADDY_IMAGE=caddy:2.11.9@sha256:ba5419d52b77fc3e52d78418342ed27f009d9d36dbae790d12a5dfbbde1b4ab7
ARG CADDY_DUCKDNS=v0.5.0

FROM ${NODE_IMAGE} AS base
ARG TARGETARCH
RUN test "${TARGETARCH:-amd64}" = amd64 || { echo "This image is built for x64 (amd64) only." >&2; exit 1; }

FROM base AS build
WORKDIR /src
COPY package.json package-lock.json ./
# No install scripts: better-sqlite3 ships prebuilt binaries, and Electron is not needed.
RUN npm ci --ignore-scripts
COPY . .
# The version Settings → About shows (#106). package.json says 0.2.0 on every tag, so it is
# taken from the release tag at this commit, through the `.git` files .dockerignore lets in
# (see scripts/source-revision.js). `--build-arg SPUR_VERSION=1.2.3` sets it by hand.
# `SPUR_REVISION` is read here too, as in the `revision` stage.
ARG SPUR_VERSION=
ARG SPUR_REVISION=
RUN v="$(node scripts/source-revision.js --version)" && SPUR_VERSION="$v" npm run build:server

FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

FROM base AS pandoc
WORKDIR /work
COPY scripts/download-pandoc.js scripts/
RUN node scripts/download-pandoc.js

# The commit this image is built from, for the "source code" link (AGPL section 13, #94).
# Reads only the few files of `.git` that .dockerignore lets through. Without them
# (a source archive, a git worktree) the result is empty and the link goes to the
# project page. `--build-arg SPUR_REVISION=<full commit id>` sets it by hand.
FROM base AS revision
ARG SPUR_REVISION=
COPY scripts/source-revision.js .git* /rev/
RUN node /rev/source-revision.js /rev > /REVISION

FROM scratch AS claude
ARG CLAUDE_VERSION
ARG CLAUDE_SHA256
ADD --checksum=sha256:${CLAUDE_SHA256} --chmod=755 \
  https://downloads.claude.ai/claude-code-releases/${CLAUDE_VERSION}/linux-x64/claude /claude

FROM ${CADDY_BUILDER} AS caddy-build
ARG CADDY_VERSION
ARG CADDY_DUCKDNS
RUN xcaddy build v${CADDY_VERSION} --with github.com/caddy-dns/duckdns@${CADDY_DUCKDNS} --output /caddy

FROM ${CADDY_IMAGE} AS caddy
COPY --from=caddy-build /caddy /usr/bin/caddy

FROM base AS egress
COPY --from=build /src/.vite/egress/main.cjs /app/egress.cjs
USER node
EXPOSE 3128
CMD ["node", "/app/egress.cjs"]

FROM base AS app
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json LICENSE ./
COPY --from=revision /REVISION ./REVISION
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
