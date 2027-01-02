# Changelog

All notable changes to Novel Engine Spur are documented here.

---

## [2026-12-20] — Helper: say when you go beyond the guide, and give the full menu path (#106)

### Summary

In a Helper session on a throwaway book for the v1.0 release gate (#106), four questions were asked. Three were answered correctly from the guide. The fourth (does Spur sync to Dropbox or iCloud, which the guide never mentions) was handled honestly, but Helper wrote "Settings → Data Folder → Change…" where the guide says **Settings → Profile → Data Folder**, and called the browser version "the most reliable way" to write on two computers, which the guide doesn't say. Two behavior rules close those gaps.

### Changed
- `agents/HELPER.md` — Behavior rule 8: when Helper goes beyond the guide (a workaround, a caution, a recommendation) it says it is its own view, and doesn't call anything "most reliable", "supported" or "recommended" unless the guide does. Rule 9: settings are named with the full path from the Settings tab, and Helper says so when it isn't sure where something is.
- `agents/prompt-history.json` — Regenerated with `npm run agent-hashes` for the new `HELPER.md`.

### Architecture Impact
None — no wiring changes. Agent prompt behavior only: Helper labels its own opinions and gives full menu paths.

### Migration Notes
None. The prompt manifest picks up the new `HELPER.md` on next launch. An edited `custom-agents/HELPER.md` is left alone and listed under **Settings → Profile → Agent Prompts**.

---

## [2026-12-20] — Container shows the release it was built from, not 0.2.0 (#106)

### Summary

`package.json` says `0.2.0` on every tag, because only the installer CI (`scripts/ci-build.js`) rewrites it in its runners. The container is built from a checkout, so Settings → Appearance → About in the browser showed `v0.2.0` for every release, and an operator had no way to confirm an upgrade from the page. The image build now works the version out from the release tag at the built commit, with `--build-arg SPUR_VERSION` to set it by hand. Found while checking where the browser build shows its version for the v1.0 release gate (#106). Checked with real image builds of the `build` stage from a clone: a tagged commit shows the tag, an untagged one `0.2.0+<commit>`, the build arg its value, and a bad value fails the build.

### Added
- `scripts/source-revision.js` — `versionOf()` and a `--version` flag. `SPUR_VERSION`, else the highest release tag on the built commit (loose tags and `packed-refs`, including the peeled line of an annotated tag), else `<package version>+<7-character commit>`, else the package version. An invalid `SPUR_VERSION` exits 1.
- `src/server/sourceRevision.test.ts` — Tests for the version: tag at the commit, packed and peeled tags, highest tag and release over candidate, non-release tags ignored, fallbacks, `SPUR_VERSION` and an invalid one.
- `.env.example` — `SPUR_VERSION` (commented, empty).

### Changed
- `Dockerfile` — The `build` stage declares `SPUR_VERSION` and `SPUR_REVISION` and runs `npm run build:server` with `SPUR_VERSION` taken from `source-revision.js --version`.
- `vite.web.config.ts` — `__APP_VERSION__` is `SPUR_VERSION` when set, else `package.json`'s version.
- `compose.yaml` — Passes `SPUR_VERSION` as a build arg.
- `docs/CONTAINER.md` — New "The version" section; the upgrade steps end with checking the version in About.
- `docs/USER_GUIDE.md` — §20 says where the browser shows the version, what a non-release build shows, and that the operator applies updates.
- `docs/architecture/ARCHITECTURE.md` — Version bullet beside the source-link bullet.

### Architecture Impact
New build arg and environment variable: `SPUR_VERSION` (build time only; the running server doesn't read it).

### Migration Notes
None. An image built from a checkout without `.git` shows the package version, as before.

---

## [2026-12-20] — README: running Spur as a container on a home server (#106)

### Summary

Drafts the README's container section for the v1.0 release gate (#106). It gives the install commands from `docs/CONTAINER.md`, says how to reach Spur from other devices, what tablet use is today, how the browser version differs from the desktop app, and how to find and apply new releases (the Releases page and its Atom feed; no registry image and no automatic update). The line "No Spur release has been published yet" is left as it is, because none has been.

### Changed
- `README.md` — New section "Running Spur on a home server (container)" before "Meet Your Editorial Team", linking `docs/CONTAINER.md` (install, other devices, back up, upgrade, moving books) and the browser section of `docs/USER_GUIDE.md`. The For Developers list links `docs/SERVER.md` and `docs/CONTAINER.md`.

---

## [2026-12-20] — User guide: Lumen's eight lenses, one `about.json` in the book tree (#106)

### Summary

A check of `docs/USER_GUIDE.md` against the code for the v1.0 release gate (#106) found two errors. Section 6 said Lumen uses seven lenses, one of them "prose and craft"; `agents/LUMEN.md` defines eight, and none is "prose and craft". Helper reads the whole guide, so it would have repeated that. Section 17's book-folder tree listed `about.json` twice. The other labels, paths and numbers checked matched the code.

### Changed
- `docs/USER_GUIDE.md` — §6 lists Lumen's eight lenses (premise and promise, protagonist arc, supporting cast, pacing, scene necessity, thematic coherence, opening and closing, phrase and pattern audit). §17 drops the duplicate `about.json` line and keeps the one that mentions the book id. `> Last updated:` adds #106.

### Architecture Impact
None — no wiring changes.

### Migration Notes
None. The app copies the guide into the data folder on every launch.

---

## [2026-12-20] — Helper: no sidebar in its example, Pitch Room in its app map (#106)

### Summary

A check of `agents/HELPER.md` against the code for the v1.0 release gate (#106) found two errors. Behavior rule 2 told Helper to say "click the Spark agent in the sidebar", which contradicts its own app map (the app has no sidebar), and the Navigation list left out the Pitch Room, which has no icon-rail button. Every other claim, label and path in the file matched the code.

### Changed
- `agents/HELPER.md` — Rule 2's example now sends the user to the Workspace spine. Navigation gains a **Pitch Room** line: reached from the Library's **Pitch an idea with Spark** card or the palette.
- `agents/prompt-history.json` — Regenerated with `npm run agent-hashes` for the new `HELPER.md`.

### Architecture Impact
None — no wiring changes. Agent prompt behavior only: Helper now gives the spine route for opening an agent and can point to the Pitch Room.

### Migration Notes
None. The prompt manifest picks up the new `HELPER.md` on next launch.

---

## [2026-12-20] — Phase count and thinking budgets in app text come from the domain constants (#134)

### Summary

The pipeline has had 15 phases since Query Agents was added, but the Pipeline Deep Dive tour, its Settings entry and `TECHNICAL.md` still said 14, and the Extended Thinking help quoted a Spark budget of 8K where `AGENT_REGISTRY` says 4K. The app strings now read the phase count, first and last phase labels and example budgets from `PIPELINE_PHASES` and `AGENT_REGISTRY`, so they can't drift again. The tour no longer says every phase has an agent: Build has none.

### Added
- `src/renderer/tours/tourDefinitions.test.ts` — Checks the pipeline tour's title and body use `PIPELINE_PHASES.length` and its first and last labels, and don't claim every phase has an agent.

### Changed
- `src/renderer/tours/tourDefinitions.ts` — The pipeline overview step builds its title and body from `PIPELINE_PHASES`. Reworded to say Build is done by the app.
- `src/renderer/components/Settings/SettingsView.tsx` — The Pipeline Deep Dive description uses `PIPELINE_PHASES.length`. The thinking-budget help builds its Spark, Verity and Lumen figures from `AGENT_REGISTRY`.
- `src/renderer/components/Library/LibraryView.tsx` — Comment only: "Phase N of M" instead of "of 14".
- `TECHNICAL.md` — "15 phases", and the Query Agents row in the phase table.
- `docs/architecture/RENDERER.md` — `tourDefinitions.ts` row notes where the phase count comes from, and the new test.

### Fixed
- The text above no longer states a phase count or thinking budget that differs from `src/domain/constants.ts`.

### Architecture Impact
None — no wiring changes. `tourDefinitions.ts` now imports `PIPELINE_PHASES` from `@domain/constants`.

### Migration Notes
None.

---

## [2026-12-20] — Caddy: no HTTP/3 advert, HSTS with a real certificate; note on the token log

### Summary

Three small follow-ups to the container hardening. Caddy no longer advertises HTTP/3 (`alt-svc`), because compose publishes only TCP. With a DuckDNS or supplied certificate it sends `Strict-Transport-Security` for six months; with the local authority it doesn't, so a browser can't be locked out when the authority changes. `docs/CONTAINER.md` says the access token stays in the container log until the container is recreated.

### Changed
- `docker/caddy/internal.Caddyfile`, `docker/caddy/duckdns.Caddyfile`, `docker/caddy/files.Caddyfile` — Global `servers { protocols h1 h2 }`. `duckdns` and `files` add `header Strict-Transport-Security "max-age=15552000"`.
- `docker/smoke.sh` — Checks no `alt-svc` on both Caddy modes, no HSTS with the local authority and HSTS with a supplied certificate.
- `docs/CONTAINER.md` — Token-log note.

### Architecture Impact
None — no wiring changes.

### Migration Notes
None. A browser that has seen HSTS for the name keeps using HTTPS for six months.

---

## [2026-12-20] — Harden the server before release: per-device sign-in throttle, no links in books

### Summary

Two changes to the container and server before their first release. Behind Caddy every sign-in came from Caddy's address, so one shared throttle counted failures from all devices; the server now keys it on the client address Caddy forwards, when `SPUR_TRUST_PROXY` is on (the compose file turns it on). Book paths also now refuse symbolic links below the book folder, and data-folder import skips books and series that contain links or other special files. Agent book tools already refused links; the file API, file history, export and writes now match them.

### Added
- `src/server/clientAddress.ts` — `clientAddress(req, trustProxy)`: socket address, or the last valid `X-Forwarded-For` entry when the proxy is trusted.
- `src/server/clientAddress.test.ts` — Tests for it.

### Changed
- `src/server/config.ts` — New `trustProxy` from `SPUR_TRUST_PROXY` (default off).
- `src/server/http.ts` — The login throttle key is `clientAddress(req, config.trustProxy)`.
- `compose.yaml` — `SPUR_TRUST_PROXY: 'true'` for the spur service.
- `src/infrastructure/filesystem/bookPaths.ts` — `resolveBookPath` throws when a path goes through a symbolic link below the book folder.
- `src/infrastructure/filesystem/FileSystemService.ts` — `buildFileTree` leaves links out; `staysInBook` is false for linked paths.
- `src/application/BuildService.ts` — An output path that is a link is replaced, not written through.
- `src/application/DataFolderImportService.ts` — Scans the source book and the staged copy, and each series folder, for anything that isn't a plain file or folder: the book fails, the series is skipped, both with a message. A linked author profile is ignored.
- `docker/smoke.sh` — Checks per-device throttling directly and through Caddy.
- `src/server/config.test.ts`, `src/server/server.test.ts`, `src/infrastructure/filesystem/bookPaths.test.ts`, `src/infrastructure/filesystem/FileSystemService.paths.test.ts`, `src/application/DataFolderImportService.test.ts`, `src/application/BuildService.test.ts` — Cover the above.
- `docs/SERVER.md`, `docs/CONTAINER.md`, `docs/architecture/ARCHITECTURE.md`, `docs/architecture/INFRASTRUCTURE.md`, `docs/architecture/APPLICATION.md` — Match.

### Architecture Impact
- New setting: `SPUR_TRUST_PROXY`. New module: `src/server/clientAddress.ts`.
- `resolveBookPath` now touches the disk (`lstat`) to check for links.

### Migration Notes
None. A book that holds a link to a file elsewhere now fails to open that path: replace the link with a copy of the file.

---

## [2026-12-20] — Link to the source of the running version (#94)

### Summary

Browser users now get a link to the source of the version the server runs, as AGPL section 13 asks for a program used over a network. It shows on the sign-in page, in the title bar and in Settings → About. The image build reads the commit it was made from (no `git` needed; only HEAD, packed-refs and refs pass `.dockerignore`) and the server links to the project at that commit. An operator who changed the code sets `SPUR_SOURCE_URL` to their own copy. Without a `.git` folder (an archive, a git worktree) the link goes to the project page. This closes the "source link" item of #94; the host reboot check, the check from mobile data and the touch layout (#95) remain.

### Added
- `scripts/source-revision.js` — Prints the commit from `SPUR_REVISION` or from HEAD, a loose ref or packed-refs in a git folder. Accepts only a full commit id.
- `src/server/sourceRevision.test.ts` — Tests for the script.

### Changed
- `src/server/config.ts` — New `sourceUrl`: `SPUR_SOURCE_URL` (http or https only), else `<repo>/tree/<commit>` from `SPUR_REVISION` or `<appRoot>/REVISION`, else the project page.
- `src/server/http.ts` — `loginPage(sourceUrl, message?)` adds a footer link; `browserRuntime` reports `sourceUrl`.
- `src/renderer/runtime.ts` — `Runtime.sourceUrl` (`null` on the desktop).
- `src/renderer/components/Layout/TitleBar.tsx` — "Source" link in the browser.
- `src/renderer/components/Settings/SettingsView.tsx` — About shows the source address in the browser.
- `Dockerfile` — New `revision` stage writes `REVISION`; the `app` image copies it.
- `.dockerignore` — Lets `scripts/source-revision.js`, `.git/HEAD`, `.git/packed-refs` and `.git/refs` into the build context.
- `compose.yaml`, `.env.example` — `SPUR_REVISION` build argument and `SPUR_SOURCE_URL` setting.
- `docker/smoke.sh` — Checks the sign-in page link and `sourceUrl` in `/api/runtime`.
- `src/server/config.test.ts`, `src/server/server.test.ts`, `src/renderer/components/Layout/TitleBar.test.tsx` — Cover the above.
- `docs/CONTAINER.md`, `docs/SERVER.md`, `docs/USER_GUIDE.md`, `docs/architecture/ARCHITECTURE.md`, `docs/architecture/IPC.md`, `docs/architecture/RENDERER.md` — Match. The guide no longer says the container opens only on the machine it runs on.

### Architecture Impact
- New field: `Runtime.sourceUrl`, served by `GET /api/runtime`
- New settings: `SPUR_SOURCE_URL`, `SPUR_REVISION` (build argument)
- New image stage: `revision`

### Migration Notes
None. Existing installs run `docker compose up -d --build` once to get the link at the right commit.

---

## [2026-12-19] — HTTPS on the home network, first part (#94)

### Summary

Caddy can now serve Spur on a private LAN address under its own hostname, with a public Let's Encrypt certificate for a DuckDNS name (DNS challenge, nothing open to the internet), a certificate the operator supplies, or Caddy's own authority as before. Defaults are unchanged: `https://localhost:8443`, local authority. The DuckDNS path is built and checked up to the point where an account is needed; issuing a real certificate and opening it from a laptop and an Android tablet are still to do, as are the app's source link (AGPL section 13) and the touch work in #95.

### Added
- `docker/caddy/internal.Caddyfile`, `duckdns.Caddyfile`, `files.Caddyfile` — One Caddyfile per certificate source, picked by `SPUR_TLS`. The site address is `SPUR_HOSTNAME`. The DuckDNS file reads the token from `/run/secrets/duckdns_token`, uses only Let's Encrypt (`SPUR_ACME_CA` can point at its staging service) and checks DNS through 1.1.1.1 and 9.9.9.9.
- `docker/caddy/certs/README.md` — Default, empty `SPUR_CERT_DIR`, so Compose doesn't create a root-owned folder when `files` is not used.
- `docs/CONTAINER.md` — "Reaching Spur from other devices": the three modes, DuckDNS account and name steps, DHCP reservation, rebinding check, staging first, checks for the bound address, IPv6, ufw and reboot, and an unsupported appendix on private gateways.
- `docker/smoke.sh` — Runs a step with `SPUR_TLS=files`, `SPUR_HOSTNAME=spur.test` and `SPUR_LAN_ADDRESS=127.0.0.2` and a self-signed certificate. It checks login on the new name, that another host name gets no login page, that only Caddy publishes a port, and that the host listens on that one IPv4 address only.

### Changed
- `Dockerfile` — New `caddy` target: pinned `caddy:2.11.9-builder` runs xcaddy with `caddy-dns/duckdns` v0.5.0 on the pinned Caddy image.
- `compose.yaml` — Caddy builds from that target. Port is `${SPUR_LAN_ADDRESS:-127.0.0.1}:${SPUR_HTTPS_PORT:-8443}:443`. New settings `SPUR_TLS`, `SPUR_HOSTNAME`, `SPUR_LAN_ADDRESS`, `SPUR_CERT_DIR`, `SPUR_DUCKDNS_TOKEN_PATH`, `SPUR_ACME_CA`, `SPUR_EXTRA_ORIGINS`. `SPUR_ALLOWED_ORIGINS` follows the hostname and port. Secret `duckdns_token` is mounted in Caddy only (default `/dev/null`).
- `.env.example`, `.gitignore`, `docs/SERVER.md`, `docs/architecture/ARCHITECTURE.md` — Match.

### Removed
- `docker/Caddyfile` — Replaced by `docker/caddy/internal.Caddyfile`.

### Architecture Impact
- Compose: Caddy image is built locally (was pulled); new secret `duckdns_token`; new settings above. No change to `src/`.

### Migration Notes
- Existing installs: `docker compose up -d --build` once, to build the new Caddy image. Default behavior and volumes are unchanged. `.env` needs nothing new.

---

## [2026-12-15] — Codex CLI back on, confined like the Claude agents (#162)

### Summary

The Codex provider was switched off on 2026-11-22 until its sandbox and configuration had been reviewed the way the Claude CLI's were. It is on again. Agent runs now go through a permissions profile limited to the books, the series folder and the author profile, with no user config, no network for commands, no connectors, and an allow-listed environment, matching what the Claude agents get. Tried against codex-cli 0.177.4 with a scripted model server (no account, nothing billed): planted config, skills, MCP and book `AGENTS.md` aren't loaded; commands see only the permitted folders and no environment keys; writes outside the scopes and to a book's `drafts/`, `pipeline-log.jsonl` and `.git` fail; escalation is rejected. Then one real agent turn with a signed-in free ChatGPT account (model `gpt-5.6-luna`): the book file was written and reported as changed, token usage came through, a file outside the books and the environment key were invisible, a write to `drafts/` failed, and there was no network. Not run on Windows or macOS.

### Added
- `src/infrastructure/codex-cli/codexRun.ts` — Launch arguments, the `novel_engine` permissions profile, the environment allow-list, the PATH lookup that ignores relative entries, the Codex install roots the sandbox must read, and the checks that a CLI is at least `CODEX_MIN_VERSION` (0.177.4) and has `--ignore-user-config` and `--ignore-rules`. `protectedBookPaths()` makes the run log, `drafts/` and config folders read-only in every book in the books folder, not only the run's own (the Pitch Room's working area is left out). If the rules would be too long for a command line, other books keep only `drafts/` and the run log; past that the run is refused.
- `src/infrastructure/codex-cli/codexRun.ts` — `findCodexOnPath()` also follows the `codex.cmd` shim of an npm or pnpm install on Windows to the native `codex.exe`. Windows runs name the sandbox (`windows.sandbox="elevated"`, `features.prefer_mxc=true`), since `config.toml` isn't loaded.
- `src/infrastructure/codex-cli/codexRun.test.ts` — Tests for those.
- `src/main/modelDiscovery.test.ts` — Tests for Codex model discovery.
- `src/test/fixtures/codex-events.ts` — `CODEX_0_177_TRANSCRIPT`, output captured from codex-cli 0.177.4.

### Changed
- `src/domain/constants.ts` — `CODEX_CLI_ENABLED` is `true`; the comment says why it was off and what changed.
- `src/infrastructure/codex-cli/CodexCliClient.ts` — Takes `{ extraWriteRoots, findExecutable }`. Spawns with `buildCodexRunArgs()` and `codexRunEnv()` instead of `--sandbox workspace-write`, `--add-dir` and the full environment. Refuses a bad book slug, a working directory outside the books folder, and a CLI that is too old or lacks the flags above (`CODEX_MIN_VERSION`; one whose version can't be read is refused too). Looks the executable up on absolute PATH entries. No longer passes `--enable standalone_web_search` (`web_search="live"` instead). An `item.completed` of type `error` is a warning, not a failed run.
- `src/infrastructure/settings/SettingsService.ts`, `src/main/modelDiscovery.ts`, `CodexCliClient.ts` — Run the executable `findCodexOnPath()` returns. The bare name `codex` can't start an npm install on Windows.
- `src/main/composition.ts` — Registers Codex with the series folder and author profile as extra write roots, as for Claude. The default model is the built-in one only while the CLI still lists it.
- `src/main/modelDiscovery.ts` — Codex models come from `models_cache.json` in `CODEX_HOME` (was `$HOME/.codex`, which Windows doesn't set), else `codex debug models`; hidden models are skipped, and a catalog whose models are all hidden offers none (it used to fall through to a scan that listed them).
- `src/infrastructure/codex-cli/CodexCliClient.args.test.ts`, `.lifecycle.test.ts`, `.stream.test.ts` — Match the new launch; a test replays the 0.177.4 transcript.
- `src/main/ipc/handlers.test.ts` — `settings:detectCodexCli` asks the settings service.
- `docs/architecture/INFRASTRUCTURE.md`, `ARCHITECTURE.md`, `DOMAIN.md`, `IPC.md`, `docs/USER_GUIDE.md` — Codex is on; what its agents can reach; the too-old message.

### Removed
- `src/infrastructure/codex-cli/CodexCliClient.ts` — The `--add-dir` / `sandbox_workspace_write.writable_roots` handling for Codex 0.27. A CLI that old is refused.

### Architecture Impact
- New module file: `codexRun.ts` in `codex-cli/`. `CodexCliClient(booksDir, db, { extraWriteRoots })` in the composition root.
- No new IPC channel, store or schema change.

### Migration Notes
- Needs Codex CLI 0.177.4 or newer (the version tested) with `--ignore-user-config` and `--ignore-rules`. Older ones fail at the first agent message with "too old to run agents safely"; update with `npm install -g @openai/codex`.
- Codex agents no longer see the user's `~/.codex` config, MCP servers or rules, or connectors tied to their ChatGPT account. A `CODEX_HOME/AGENTS.md` and skills the user wrote still load. The **Web Access** setting doesn't apply to Codex.
- Commands a Codex agent runs can only use what `:minimal` and the Codex install provide, so tools in `~/.nvm`, `~/.pyenv` and the like aren't found.
- Desktop app only: the container image sets `SPUR_CLAUDE_ONLY=true`, so it registers no Codex provider.
- Open: the Windows sandbox hasn't been run. Don't rely on it around private files until a Codex agent has been shown to fail to read a file outside the books folder. MXC needs a recent Windows 11; otherwise the elevated sandbox needs a one-time administrator setup. macOS is also untried. Other books in the books folder are readable and writable, as for the Claude agents, except for their `drafts/`, run log and config folders. A book created during a run isn't covered until the next one.

---

## [2026-12-15] — Show which files an agent read (#244)

### Summary

Each reply now lists the files it read and wrote, collapsed under the message as **Read n · Wrote n** and grouped by folder. The list is saved in `messages.tool_report`, so it survives restarts and conversation switches; before, the written list lived only in renderer state. Live-tested on a throwaway book with one Claude CLI call (Haiku): paths came out relative, the series bible was listed, a failed read was left out, and the list was still there after a restart.

The issue says multi-call runs get files directly from the app. `MultiCallOrchestrator` doesn't put file contents into prompts; its agents use Read, so each step's reply lists its own reads. *supplied* marks the two places that do paste book files in: the chapter deep dive and the chapter auto-audit.

### Added
- `src/renderer/components/Chat/FileActivity.tsx` — The list under a reply.

### Changed
- `src/domain/types.ts` — `FileAccess`, `FileUse`; `RunToolReport.files` and `readsUnreported`; `ToolUseInfo.displayPath`; `StreamEvent` variants `filesSupplied` and `readsUnreported`.
- `src/domain/toolReport.ts` — Records successful Read, Write and Edit calls. Added `addEventToReport()`, `addSuppliedFiles()`, `summarizeFiles()`, `toDisplayPath()`, `hasToolProblems()`.
- `src/domain/interfaces.ts` — `IModelProvider.reportsFileReads`, set by the Claude CLI, Ollama and llama-server clients.
- `src/infrastructure/providers/ProviderRegistry.ts` — Shortens tool file paths, and flags providers that don't report reads.
- `src/application/StreamManager.ts`, `RevisionQueueService.ts`, `AuditService.ts`, `SourceGenerationService.ts` — Save the files with the reply.
- `src/application/ChatService.ts` — Deep dive records its pasted files as supplied.
- `src/main/composition.ts` — Gives `ProviderRegistry` the books and data folders.
- `src/renderer/components/Chat/MessageBubble.tsx`, `MessageList.tsx`, `ToolReport.tsx` — Show the saved list; the failure box stays hidden for runs without failures.
- `docs/USER_GUIDE.md` — Describes the list.

### Removed
- `src/renderer/stores/chatStore.ts` — `toolActivity` and `messageToolActivity`, replaced by the saved report.

### Architecture Impact
- `ProviderRegistry` now takes `{ booksDir, dataDir }`.
- No new IPC channels or stores.

### Migration Notes
- None. No schema change. Replies saved before this have no file list.

---

## [2026-12-13] — Container image for the headless server (#74)

### Summary

`docker compose up --build` now runs the browser version of Spur on an x64 Linux host: the server with a pinned Claude CLI and Pandoc, an outbound proxy that is its only way out, and Caddy for HTTPS on `https://localhost:8443`. Reaching it from other devices is #94. Checked with `docker/smoke.sh` and a fake token; no agent call with a real token yet.

### Added
- `Dockerfile`, `.dockerignore`, `compose.yaml`, `.env.example` — `app` and `egress` images. Base images pinned by digest, Claude CLI 2.1.330 by checksum. Non-root, read-only, no capabilities. Needs Docker 28.
- `docker/claude` — The `claude` command in the image: allow-listed environment, token read from the secret file.
- `docker/managed-settings.json` — Read-only CLI policy.
- `docker/Caddyfile` — HTTPS with Caddy's local authority, on 127.0.0.1.
- `docker/smoke.sh`, `smoke-client.js`, `net-check.js` — Container smoke test.
- `.github/workflows/container.yml` — Runs it on pull requests that touch what the image is made of. Pushes no image.
- `src/server/egress/` (`main.ts`, `policy.ts`, `proxy.ts`), `vite.egress.config.ts` — CONNECT-only allow-list proxy.
- `docs/CONTAINER.md` — Install, Claude login, page fetching, backup, upgrade, moving books.
- `.gitattributes` — `docker/**` keeps LF.
- Tests: `policy.test.ts`, `proxy.test.ts`, `claudeWrapper.test.ts`; more cases in the guard, config, Settings and onboarding tests.

### Changed
- `src/server/config.ts`, `app.ts`, `main.ts`, `http.ts`, `channelGuard.ts` — `SPUR_CLAUDE_ONLY`.
- `src/main/composition.ts` — `claudeOnly` registers no provider but the Claude CLI.
- `src/renderer/runtime.ts`, `SettingsView.tsx`, `OnboardingWizard.tsx` — Other providers are hidden when the server has none.
- `scripts/download-pandoc.js` — Verifies each Pandoc archive's SHA-256. This applies to desktop builds too.
- `package.json` — `build:server` also builds the proxy.
- `vitest.config.ts`, `.gitignore`, `docs/SERVER.md`, `docs/USER_GUIDE.md`, `docs/architecture/*.md` — Follow-on updates.

### Architecture Impact
- New entry point and bundle: `src/server/egress/main.ts` → `.vite/egress/main.cjs`. No new dependencies or IPC channels.

### Migration Notes
- None. The desktop app is unchanged.

---

## [2026-12-13] — Draft snapshots (#87, PR 5)

### Summary

The app now keeps numbered copies of the manuscript in `drafts/draft-NN/`, recorded in the run log: when a revision or mechanical-fixes run starts, on manuscript import, and before a restore. A new Drafts tab in the companion pane lists them, compares one with the manuscript or a later draft, and restores it. Drafts are not subject to the 50-version limit per file. Live-tested on a throwaway book with no agent calls.

### Added
- `src/application/DraftService.ts` — Take, list, compare and restore drafts. A restore checks the draft's files against the log, saves the current text first, and refuses while an agent is working.
- `src/application/diffHunks.ts` — The diff helper, moved out of `VersionService`.
- `src/renderer/components/Workbench/companion/DraftsTab.tsx` — The Drafts tab.
- Tests: `DraftService.test.ts`, `DraftsTab.test.tsx`, plus hooks in the chat, queue and import tests.

### Changed
- `src/domain/types.ts`, `interfaces.ts` — Draft types, `IDraftService`, the `drafted` log event, `Run.draft`.
- `src/domain/constants.ts` — `DRAFTS_DIR`, `draftDir`; `drafts/` in every agent's never-read list.
- `src/application/runLog.ts` — Folds `drafted`; `deferred` and `reopened` clear a run's draft. Chapter names in `snapshot` events may be any safe folder name, not only ASCII.
- `src/application/LogPipelineService.ts`, `ChatService.ts`, `RevisionQueueService.ts`, `ManuscriptImportService.ts` — Take a draft at the points above. A failure is logged and does not block the step.
- `src/infrastructure/filesystem/FileSystemService.ts` — `staysInBook`; recent files skip `drafts/`.
- `src/main/composition.ts`, `ipc/handlers.ts`, `src/bridge/api.ts` — Wiring and the `drafts` bridge namespace. The file watcher keeps `drafts/` out of version history.
- `src/renderer/components/Files/DiffViewer.tsx` — Accepts a diff without version summaries.
- `docs/USER_GUIDE.md`, `agents/HELPER.md` — Drafts.

### Fixed
- `src/application/LogPipelineService.ts` — **Mark done** on an added Revision or Mechanical Fixes step recorded it as skipped. It is now recorded as done. Found by `passes.acceptance.test.ts` (four revisions and three copy edits).

### Architecture Impact
- New service `DraftService`, used by `LogPipelineService`, `ChatService`, `RevisionQueueService` and `ManuscriptImportService`.
- New IPC channels: `drafts:list`, `drafts:compare`, `drafts:diff`, `drafts:restore`.
- New run log event: `drafted`.

### Migration Notes
- None. Books gain a `drafts/` folder the first time a draft is taken; older builds ignore it. A build from before this change reports `drafted` lines in the run log as unknown and otherwise reads it as before.

---

## [2026-12-13] — Show failed, refused and subagent tool calls (#144)

### Summary

Every Claude CLI tool result was emitted as `complete`, so a failed Edit looked applied and a refused command looked run. Failures now carry their error text to the chat and the activity monitor, permission denials are listed, and each subagent's calls sit under its Agent call. Checked against CLI 2.1.318 transcripts: subagents ran in the background by default, so a run could produce two results and two `done` events, and a subagent's own text was added to the reply. Agent runs now keep subagents in the foreground and drop their text.

### Added
- `src/domain/toolReport.ts` — Folds `toolUse` events into a `RunToolReport`; summary line, refusal grouping.
- `src/infrastructure/claude-cli/toolResults.ts` — Call target, error text and subagent outcome. A subagent at its turn limit still reports `completed`; only the note in its result says otherwise.
- `src/renderer/components/Chat/ToolReport.tsx` — The report under a reply: summary, failed calls with error text, permission denials with counts and an allowlist-gap note, subagents.
- `src/test/fixtures/failed-calls.jsonl`, `subagent-failures.jsonl`, `subagent-turn-limit.jsonl` — Scrubbed transcripts of a throwaway book.
- Tests: `ClaudeCodeClient.toolFailures.test.ts`, `toolReport.test.ts`, `ToolReport.test.tsx`.

### Changed
- `src/domain/types.ts` — `ToolUseInfo` gains `target`, `error`, `refused`, `parentToolId`, `label`, `outcome`. `Message` and `ActiveStreamInfo` gain `toolReport`.
- `src/domain/constants.ts` — `CLAUDE_CLI_AGENT_ENV` sets `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`.
- `src/application/StreamManager.ts`, `RevisionQueueService.ts`, `ChatService.ts` — Save the report with the assistant message, including on abort.
- `src/infrastructure/database/DatabaseService.ts` — Reads and writes `messages.tool_report`.
- `src/renderer/stores/chatStore.ts`, `cliActivityStore.ts`, `components/Chat/StreamingMessage.tsx`, `MessageBubble.tsx` — Show failures and refusals live and afterwards.
- `docs/USER_GUIDE.md` — Failed and refused calls.

### Fixed
- `src/infrastructure/claude-cli/ClaudeCodeClient.ts` — `is_error` results emit `status: 'error'`; `permission_denials` and `permission_denied` are read; `parent_tool_use_id` ties calls to their subagent, whose thinking and text stay out of the reply.
- `src/application/StreamManager.ts` — A failed Write or Edit no longer counts as a touched file while the stream is active.
- `src/renderer/stores/chatStore.ts` — The "files written" list under a reply counted any successful call with a path, Reads included. Only Write and Edit count now.
- `agents/prompt-history.json` — Added the current `HELPER.md` hash, which was missing on `main`.

### Architecture Impact
- Schema change: `messages.tool_report TEXT` (nullable).
- No new IPC channels or stores.

### Migration Notes
- Migration v8: `ALTER TABLE messages ADD COLUMN tool_report TEXT`. The database is backed up first, as for every migration.

---

## [2026-12-13] — One reply card at a revision queue gate (#197)

### Summary

At an approval or choice gate, Verity's reply showed twice: the saved message and the live streaming bubble, whose buffers stay filled until the author answers. The session panel now hides the live bubble while the viewed session is at a gate. This also removes the "Verity is working..." line that showed under a gate reopened by Resume.

### Changed
- `src/renderer/components/RevisionQueue/RevisionSessionPanel.tsx` — `SessionPanel` renders no `StreamingBubble` while `gateSessionId` is the viewed session.
- `src/renderer/components/RevisionQueue/RevisionSessionPanel.test.tsx` — Runs chunk, gate, approve and next chunk through `useRevisionQueueEvents`, with and without thinking text.

### Architecture Impact
None — no wiring changes.

### Migration Notes
None

---

## [2026-12-13] — File dialogs reopen in their last folder (#44)

### Summary

Since Electron 43, a file dialog with no `defaultPath` opens in Downloads every time. The desktop app now remembers the last folder for each kind of dialog: cover, manuscript import (single and series), data folder import and export (build ZIP and catalog ZIP). Before one is remembered, covers start in the book folder, data folder import beside the current data folder, and the rest in Documents.

### Added
- `src/main/electron/dialogFolders.ts` — `DialogFolders`. Reads and writes `{userData}/dialog-folders.json`. A missing, broken or unwritable file, or a folder that no longer exists, falls back to the default.

### Changed
- `src/main/host.ts` — `DialogKind` and `DialogStart` (`remember`, `fallbackDir`) on `PickFilesOptions` and `SaveFileOptions`.
- `src/main/electron/ElectronHost.ts` — Sets the start folder and records the folder of each selection. Save dialogs keep the suggested filename.
- `src/main/ipc/handlers.ts` — The cover, import and export dialogs name their kind.
- `src/main/electron/ElectronHost.test.ts` — Tests for the remembered folders.
- `docs/USER_GUIDE.md` — Where file dialogs open.

### Fixed
- `agents/prompt-history.json` — Added the current `HELPER.md` hash, missing since #214. CI was failing on `main`.

### Architecture Impact
- New file in the data folder: `dialog-folders.json`. No new IPC channels. The server's `WebHost` ignores the new options.

### Migration Notes
None. The file is created on the first selection.

---

## [2026-12-05] — Resume interrupted revision sessions (#192)

### Summary

A revision session that was running, or waiting on the author, when the app closed used to come back as `pending` with its conversation id kept but no gate to answer. The panel showed the old history with no reply box, and **Run Session** created a new conversation, so Verity started over and the earlier conversation was orphaned. Such sessions now restore as `interrupted` and can be resumed in their saved conversation.

### Added
- `src/application/RevisionQueueService.ts` — `resumeSession(planId, sessionId)`. Reuses the saved conversation. Author spoke last: calls Verity again. Verity spoke last: replays the stop (completion marker approves, otherwise the gate reopens). `startRun()` is the context-building and loop-starting step shared with `runSession`.
- `src/application/RevisionQueueService.resume.test.ts` — Restart simulation: restore as `interrupted`, resume after either side spoke last, saved final reply, non-resumable statuses, no-conversation fallback.
- `src/domain/interfaces.ts`, `src/main/ipc/handlers.ts`, `src/bridge/api.ts` — `resumeSession` / `revision:resumeSession`.
- `src/renderer/stores/revisionQueueStore.ts` — `resumeSession(sessionId)`; keeps the visible history instead of clearing it.
- `src/renderer/components/RevisionQueue/RevisionSessionPanel.tsx` — **Resume Session** and **Start Over** (confirms, then rejects and re-runs) for `interrupted` sessions.
- `src/renderer/components/RevisionQueue/SessionCard.tsx` — Interrupted icon, border and badge.

### Changed
- `src/domain/types.ts` — `RevisionSessionStatus` gains `'interrupted'`.
- `src/application/RevisionQueueService.ts` — `loadPlan` restores a saved `running` or `awaiting-approval` status as `interrupted` when a conversation exists; otherwise it stays `pending`. `runConversationLoop` takes an optional replayed reply that skips the provider call.
- `src/application/RevisionQueueService.queue.test.ts` — The tampered `running` state now expects `interrupted`.
- `src/test/novelEngineMock.ts` — `revision.resumeSession` mock.
- `docs/USER_GUIDE.md`, `agents/HELPER.md` — Interrupted sessions.

### Architecture Impact
- New IPC channel: `revision:resumeSession`
- New status: `RevisionSessionStatus` `interrupted`
- `runAll` and Run Next still pick only `pending` sessions, so they skip interrupted ones.

### Migration Notes
None. Existing `revision-queue-state.json` files load unchanged; a stale `running` or `awaiting-approval` entry with a conversation now restores as `interrupted`.

---

## [2026-12-05] — Revision queue session prompt card and reply boxes (#193, #194)

### Summary

Two layout fixes in the revision queue session panel. The **View session prompt** card was capped at 192px (about 11 lines), under a quarter of the panel; the cap is now 60% of the viewport height. The reply boxes were one or two lines tall with no growth; they now start five lines tall, grow to fourteen and scroll past that.

### Added
- `src/renderer/components/common/AutoGrowTextarea.tsx` — Controlled textarea sized from its content between `minLines` (5) and `maxLines` (14). Takes line height, padding and border from the computed style.
- `src/renderer/components/common/AutoGrowTextarea.test.tsx` — Minimum height, growth, cap and custom bounds, with layout stubbed (jsdom has none).

### Changed
- `src/renderer/components/RevisionQueue/RevisionSessionPanel.tsx` — `PromptCollapsible`: `max-h-48` → `max-h-[60vh]`. The gate reply box, `PanelChatView` and `VerificationPanel` use `AutoGrowTextarea`; the rows around them align the Send button to the bottom (`items-end`). The main chat input (`Chat/ChatInput.tsx`) is unchanged.
- `src/renderer/components/RevisionQueue/RevisionSessionPanel.test.tsx` — Asserts the prompt card cap.
- `docs/architecture/RENDERER.md` — `AutoGrowTextarea` in common/.
- `docs/USER_GUIDE.md` — Prompt card and reply box sizes in The Panel.

---

## [2026-12-13] — Vite 8

### Summary

Upgrades Vite 5.4.21 to 8.4.2 (supersedes Dependabot #232, which failed at install because `@vitejs/plugin-react` 4 does not support vite 8). `@vitejs/plugin-react` moves to 6.3.1. The tree now has one vite: Forge 8's Vite plugin and vitest 4 both use it, where before vitest carried its own nested vite 8. No config changes were needed. Vite 8 builds with Rolldown, and the existing `rollupOptions` entries still apply. Checked on Node 22: lint, tests, `build:server` (server bundle and web renderer), `npm run package` (asar holds `index.cjs`, `preload.cjs` and the renderer), and a live start with a throwaway data folder, where the renderer mounted and the onboarding screen rendered with Tailwind styling and fonts intact.

### Changed
- `package.json` — `vite` ^5.4.21 → ^8.4.2; `@vitejs/plugin-react` ^4.3.0 → ^6.3.1.
- `package-lock.json` — Regenerated; a single vite 8.4.2, esbuild 0.28.2 only.
- `TECHNICAL.md`, `docs/architecture/ARCHITECTURE.md` — Vite version.

### Architecture Impact
None — no wiring changes.

### Migration Notes
- Vite prints a notice that the `vite.*.config.ts` files use ESM syntax in a CommonJS file. It affects a future default config loader, not this build. Fix later with `.mts` names or `"type": "module"`.
- Not checked: Windows packaging, `npm run make`, and the headless server running (only its build).

---

## [2026-12-13] — Electron Forge 8

### Summary

Upgrades Electron Forge from 7.11.1 to 8.0.1 (supersedes Dependabot #177 and #228; #228 carries the `tmp` 0.2.7 security fix). Forge 8's Vite plugin emits the main bundle as `.cjs`, and `electron-forge package` refuses to run until `main` points at it, so the main and preload outputs are renamed. CI cannot catch this: lint and tests pass without it. It was found by running `npm run package`, and the packaged build was then started with a throwaway data folder to confirm the preload bridge loads. `archiver` stays on 7: version 8 is ESM-only, ships no types and drops the default export (`new ZipArchive()`), which would pass `tsc` against the old `@types/archiver` and fail at runtime in the two zip exports.

### Changed
- `package.json` — All `@electron-forge/*` packages ^7.11.1 → ^8.0.1; `@electron/fuses` ^1.8.0 → ^2.1.3 (peer of `plugin-fuses` 8); `main` `.vite/build/index.js` → `.vite/build/index.cjs`; `engines.node` >=22.12 → >=22.13 (Forge 8 requirement).
- `package-lock.json` — Regenerated; `tmp` 0.2.7.
- `src/main/electron/main.ts` — `BrowserWindow` preload path `preload.js` → `preload.cjs`.
- `vite.preload.config.ts` — Preload `entryFileNames` `preload.js` → `preload.cjs`.
- `README.md` — Node requirement 22.12+ → 22.13+.

### Architecture Impact
None — no wiring changes.

### Migration Notes
- Node 22.13 or later is required to run the Forge scripts (`npm start`, `package`, `make`).
- Dev checkouts: delete `.vite/` once so stale `index.js` and `preload.js` don't linger.

---

## [2026-12-13] — Group Dependabot security updates

### Summary

Dependabot opened one PR per package, each needing its own lockfile regeneration and CI run. A new config groups minor and patch security updates into one PR. Major bumps stay separate. `open-pull-requests-limit: 0` keeps routine version updates off, so the config adds no new PRs.

### Added
- `.github/dependabot.yml` — npm, weekly, group `security-minor-patch` (`applies-to: security-updates`).

---

## [2026-12-13] — Refresh five more Dependabot bumps on current main

### Summary

Dependabot PRs #208, #209, #210, #212 and #213 fail CI because their lockfiles were built against an older `main`. The same transitive bumps are applied here to a lockfile built from current `main`. #177 (Forge 8, archiver 8) and #211 (vite) are major upgrades and are not included.

### Changed
- `package-lock.json` — `@xmldom/xmldom` 0.8.15, `source-map-js` 1.3.0, `ip-address` 10.7.7, `js-yaml` 4.3.3, nested `brace-expansion` 2.0.2 → 2.1.8 (npm also moved the top-level 1.x copy from 1.1.12 to 1.1.22).

---

## [2026-12-12] — Fix `npm run serve` and restore the channel guard tests (#73)

### Summary

`npm run serve` crashed on a missing module. The #73 branch was written before #155 deleted `scripts/ensure-native-abi.js`, and the merge kept the `serve` script's call to it without a conflict. The live checks for #73 started the server with `node .vite/server/main.cjs` directly, so none of them ran the documented command. This entry fixes the script and restores the full `channelGuard` test file, which was left uncommitted on an old branch snapshot and never reached `main`.

### Fixed
- `package.json` — `serve` runs `node .vite/server/main.cjs` and no longer calls the deleted `scripts/ensure-native-abi.js`. better-sqlite3 13 is N-API, so Node needs no rebuild. Checked by running `npm run serve` on empty data and state folders: it listens and redirects to the login page.

### Added
- `src/server/channelGuard.test.ts` — Replaces the 17-line file with the full guard suite: `isInside` (including symlinks, Unix only), the channels refused on the host, the channels refused for returning server paths, the silent window controls, upload-only manuscript and series previews, the import-folder limit for data-folder import, `allowWebFetch` pinned to the deployment setting, and pass-through for other channels.

### Changed
- `docs/architecture/ARCHITECTURE.md` — The `npm run serve` row no longer says it rebuilds better-sqlite3.

### Architecture Impact
None — no wiring changes.

### Migration Notes
None.

---

## [2026-12-12] — Headless server: fixes from the live browser check (#73)

### Summary

A live check of the headless server in Chromium on a throwaway book (PR #215) found two small problems, both fixed here. Browsers could read absolute server paths through two channels that only fed the desktop-only `shell:openPath`, and two Settings messages told operators to use a compose file that does not exist yet (#74). The check also saw an empty live-text buffer on a reconnected page. That is not a bug: the Claude CLI sends the reply as one `textDelta` when it finishes (measured: buffer 0 until the end, then the whole reply in one event), so there is no partial text to replay. No code change.

### Changed
- `src/server/channelGuard.ts` — Refuses `books:getAbsolutePath` and `books:getCoverImagePath` from browsers. Their only consumer, `shell:openPath`, was already refused, and covers load from `/asset/cover/:slug`.
- `src/renderer/components/Settings/SettingsView.tsx` — The Web Access and Data Folder messages say "the server's environment" instead of "the compose file".
- `docs/SERVER.md`, `docs/architecture/IPC.md` — Document the refused channels.

### Fixed
- `src/server/auth.test.ts`, `src/server/config.test.ts` — Three tests assumed POSIX: a `0o600` file mode (Windows reports `0o666`) and `/`-style paths (Windows resolves them to `D:\...`). The mode check is now Unix-only and the path expectations go through `path.resolve`. The server code was already correct.

### Added
- `src/server/channelGuard.test.ts` — Tests the refused path channels.

### Architecture Impact
None — no wiring changes. Two more channels are refused for browser callers.

### Migration Notes
None.

---

## [2026-11-27] — Headless server: "Draft next chapter" as a server-side job (#73, part 2)

### Summary

The desktop's Auto Draft loop lives in the page, so it stops when a browser tab closes or a tablet suspends it. For the browser, #73 replaces it with one server-side job per click: draft one chapter with Verity, audit it, fix it when the audit is moderate or heavy, and run the motif audit when the story's chapter count reaches a multiple of three. The job runs in the application layer, so it finishes if the page closes. A page that opens later reads the job's status (progress, or the result with warnings). A second job for a book is refused, as is a start while an agent is already working on the book. The agent calls the job makes share one implementation with the matching IPC channels (`src/main/chapterSteps.ts`), so connected pages see the job's calls like calls made by hand. The desktop Auto Draft loop and its UI are unchanged; it now takes its prompt from `@domain/constants`, which the job also uses. A real run in Chromium (Haiku, throwaway book) found a bug the unit tests could not: the chapter list includes the front-matter folders, which made the first chapter count as the third. The cadence now counts story chapters only. Restarting the server loses a running job (its CLI process dies with it), and the last status per book is kept in memory only.

### Added
- `src/application/ChapterDraftJobService.ts` — `ChapterDraftJobService`: one job per book, state `idle | running | done | failed | stopped`, status pushed on every step, retries a transient audit/fix failure up to `MAX_AUDIT_FIX_RETRIES`, records skipped audits and failed motif audits as warnings, quotes the start of Verity's reply when she writes no chapter. Exports `bodyChapterCount()` and `shouldFixSeverity()`.
- `src/main/chapterSteps.ts` — `createChapterSteps()`: the draft, audit, fix and motif-audit calls with their stream-event broadcasting, notifications, file snapshots and word-count records. Used by `handlers.ts` and `composeApp`.
- `src/renderer/stores/chapterJobStore.ts` — `useChapterJobStore`: mirrors the server job (`load`, `start`, `stop`, `listen`); refreshes the pipeline, files, word count and the open chat when a job ends.
- Tests: `ChapterDraftJobService.test.ts`, `chapterSteps.test.ts`, `chapterJobStore.test.ts`, `usePhaseAction.test.tsx`; more cases in `handlers.test.ts`.

### Changed
- `src/domain/types.ts` — Added `ChapterJobState`, `ChapterJobStep`, `ChapterJobOutcome`, `ChapterJobStatus`.
- `src/domain/interfaces.ts` — Added `IChapterJobService` and `IChapterJobSteps`.
- `src/domain/channels.ts` — Added push channel `chapterJob:event`.
- `src/domain/constants.ts` — Added `AUTO_DRAFT_PROMPT` (moved from the renderer store) and `MAX_AUDIT_FIX_RETRIES`.
- `src/bridge/api.ts` — New `chapterJob` namespace: `start`, `status`, `stop`, `onEvent`.
- `src/main/ipc/handlers.ts` — `chat:send` and the `verity:*` channels delegate to `createChapterSteps()` with the same behaviour; added `chapterJob:start|status|stop`; `IpcServices` gains `chapterJob`.
- `src/main/composition.ts` — Builds `ChapterDraftJobService` and broadcasts its changes on `chapterJob:event`.
- `src/server/http.ts` — The browser runtime sets `chapterJob: true`.
- `src/server/rpc.ts` — A failed call logs one line (the message) instead of a stack; `SPUR_DEBUG` adds the stack.
- `src/renderer/stores/autoDraftStore.ts` — Takes `AUTO_DRAFT_PROMPT`, `MOTIF_AUDIT_CADENCE` and `MAX_AUDIT_FIX_RETRIES` from `@domain/constants`. No behaviour change.
- `src/renderer/components/PipelineSpine/usePhaseAction.ts` — In the browser the first-draft phase shows "Draft next chapter" / "Stop drafting" (two clicks to stop) and a progress row; `autoDraftRunning` includes a running job; the micro row can carry a `detail` line.
- `src/renderer/components/PipelineSpine/PipelineSpine.tsx` — Shows the micro row's `detail` (failure reason, or a skipped audit).
- `src/test/novelEngineMock.ts` — `chapterJob` namespace and `chapterJob:event` channel.
- `docs/SERVER.md` — Describes the job; notes that opening Spur from a link on another site shows the login page once.

### Fixed
- `src/application/ChapterDraftJobService.ts` — A Stop clicked in the first seconds was ignored until the whole draft call finished, because the job can only abort a stream once the conversation is known. The job now checks the stop flag after resolving the conversation and again before the draft call.
- `src/renderer/stores/chapterJobStore.ts`, `src/renderer/bridge/web.ts` — A page whose connection dropped while a job ended (a locked tablet) kept showing "Stop drafting" and the old word count, because the end event was missed. The web bridge now fires `spur:reconnected` when the socket is back; the store re-reads the status of every book it knows, and refreshes the pipeline, files, word count and open chat when a job ended meanwhile.

### Known limitation
- Stop cannot cancel the periodic motif audit: it runs under its own conversation ID, which the job does not hold. The desktop Auto Draft loop has the same limit. Stop takes effect when the audit ends.

### Architecture Impact
- New service: `ChapterDraftJobService` → `IChatService`, `IFileSystemService`, `IChapterJobSteps` (`createChapterSteps()`).
- New IPC channels: `chapterJob:start`, `chapterJob:status`, `chapterJob:stop`.
- New push channel: `chapterJob:event`.
- New Zustand store: `chapterJobStore`.
- No schema change.

### Migration Notes
- None. The desktop app has the new channels but its UI still offers Auto Draft only.

---

## [2026-11-27] — Headless server: serve the UI to browsers (#73, part 1)

### Summary

A second entry point next to the Electron app. `npm run serve` starts a Node server that reuses `composeApp()` and `registerIpcHandlers()` from #72 and serves the renderer to browsers: HTTP for the page, covers, uploads and downloads, and one WebSocket for every channel. The browser gets the same `window.novelEngine` object as the desktop, built by one shared factory over a different transport. Access is a token (only its scrypt hash is stored, outside the data folder) traded for a session cookie, with Host and Origin checks on HTTP and on the socket upgrade. A call keeps running when the browser closes; a reconnecting page asks for its result. Native dialogs become uploads and downloads, and desktop-only controls are hidden or disabled in the browser. The desktop app is unchanged in behaviour. Auto-draft stays a desktop feature and is hidden in the browser; the server-side "Draft next chapter" job is the next PR. Testing was on `http://localhost` only: LAN access needs HTTPS, which is #94. The server refuses plain-HTTP origins that are not loopback. Real-browser checks (Chromium) found two bugs in the first draft, both fixed here: `Referrer-Policy: no-referrer` makes browsers send `Origin: null` on the login form, and Chromium rejects a `__Host-` cookie over `http://localhost`, so the plain cookie name is used only when both the bind address and every allowed origin are loopback.

### Added
- `src/bridge/api.ts` — `createNovelEngineApi(transport)`: the whole `window.novelEngine` object, moved out of the preload. `BridgeTransport` is `{ invoke, send, on }`.
- `src/bridge/protocol.ts` — WebSocket frame types shared by server and browser.
- `src/server/main.ts` — Server entry: config, data-folder lock, `composeApp`, handlers, HTTP and socket, shutdown.
- `src/server/app.ts` — `createServerApp()`: wires auth, guard, RPC and HTTP around a router (tests use it with fake handlers).
- `src/server/config.ts` — Environment settings and their validation (state folder outside the data folder, plain HTTP only on loopback).
- `src/server/auth.ts` — Token hash, persisted sessions (30 days), login throttle, cookie helpers.
- `src/server/origin.ts` — Host and Origin check.
- `src/server/http.ts` — Login page, session gate, static files, `/api/runtime`, `/api/import-dirs`, `/asset/cover/:slug`, `/upload`, `/download/:id/:name`, `/rpc` upgrade.
- `src/server/rpc.ts` — Socket RPC on the router; results kept 10 minutes per session for `resume`.
- `src/server/channelGuard.ts` — Refuses desktop-only channels, limits path arguments to uploads or the import folder, pins `allowWebFetch`.
- `src/server/WebHost.ts` — `HostAdapter` for a browser.
- `src/server/ClientRegistry.ts` — Open sockets; `EventSink` for `composeApp`.
- `src/server/FileStore.ts` — Upload and download folders in the state folder, swept after 24 hours.
- `src/renderer/bridge/web.ts` — Browser transport (reconnect, resume), dialog replacements, notification fallback.
- `src/renderer/runtime.ts` — `getRuntime()`: what the page may show (`desktop` or `browser`).
- `src/renderer/utils/assetUrl.ts` — `coverUrl()`: `novel-asset://` on desktop, `/asset/cover/` in the browser.
- `src/renderer/utils/uuid.ts` — `newId()`: works without a secure context.
- `src/main/coverAsset.ts` — `resolveCoverPath()`: the cover containment check, shared by the desktop protocol handler and the server.
- `vite.web.config.ts`, `vite.server.config.ts` — Web renderer to `.vite/web/`, server to `.vite/server/main.cjs`.
- `docs/SERVER.md` — Running the server.
- Tests for each server module, the browser transport, `newId`, `coverUrl` and `resolveCoverPath`.

### Changed
- `src/preload/index.ts` — Now a thin Electron transport over `createNovelEngineApi()`.
- `src/main/ipc/router.ts` — Added `ChannelRouter.kind(channel)`.
- `src/main/ipc/handlers.test.ts` — The channel-table checks read `src/bridge/api.ts` instead of the preload.
- `src/main/electron/main.ts` — The `novel-asset://cover` handler uses `resolveCoverPath()`. Same behaviour.
- `src/renderer/main.tsx` — Installs the web bridge first when there is no preload, then imports `App`.
- `src/renderer/components/Library/BookCard.tsx`, `PipelineSpine/PipelineSpine.tsx`, `Files/AboutJsonViewer.tsx` — Cover links through `coverUrl()`.
- 14 renderer files (stores, MotifLedger tabs, `ProviderSection.tsx`, `useChapterDeepDive.ts`) — `crypto.randomUUID()` replaced with `newId()`.
- `src/renderer/components/Layout/TitleBar.tsx` — No window buttons or traffic-light spacer in the browser.
- `src/renderer/components/Settings/SettingsView.tsx` — In the browser: CLI update controls replaced by a note, Web Access read-only, data folder change/reset and open-folder buttons hidden.
- `src/renderer/components/Exports/buildShared.tsx`, `Files/FileBrowser.tsx` — Open-file and open-folder buttons hidden in the browser; zip export says "Downloaded".
- `src/renderer/components/CliUpdate/CliUpdateBanner.tsx` — No update check or banner in the browser.
- `src/renderer/components/PipelineSpine/usePhaseAction.ts` — The first-draft phase shows Auto Draft only where `runtime.autoDraft` is true.
- `package.json` — `ws` and `@types/ws`; scripts `build:web`, `build:server`, `serve`.
- `vitest.config.ts` — The node project includes `src/server` and `src/bridge`; `src/server/main.ts` is excluded from coverage.
- `docs/USER_GUIDE.md` — New section 20, "Using Spur in a Browser", and a pointer from the Auto Draft section. `agents/HELPER.md` is unchanged: it indexes desktop phases, views and buttons, none of which changed.

### Fixed
- `src/server/http.ts`, `src/server/rpc.ts`, `src/server/ClientRegistry.ts`, `src/server/auth.ts` — Sign-out revoked the cookie but left an already-open socket serving every channel. Sign-out now closes the session's sockets, and every frame and heartbeat re-checks the session (`AuthStore.isKeyActive()`), so an expired session also ends its socket.
- `src/server/http.ts` — An upload cut off mid-body (a tablet losing Wi-Fi) left a half-written file and an open stream until the 24-hour sweep. It is now removed when the request closes early.
- `src/server/main.ts` — The data-folder lock was released only on some failed starts. It, and the services, are now released on any failure after they are taken. An uncaught exception now shuts down cleanly and exits non-zero so a supervisor restarts the server, instead of logging and carrying on.

### Architecture Impact
- New entry point: `src/server/main.ts`, a second composition root caller of `composeApp()`.
- New dependency: `ws` (runtime).
- New layer folder: `src/bridge/` (shared by `src/preload/`, `src/renderer/` and `src/server/`).
- No new IPC channels and no new push channels.
- No schema change.

### Migration Notes
- None for the desktop app. The server needs `NOVEL_ENGINE_DATA_DIR` and `SPUR_STATE_DIR` (see `docs/SERVER.md`). The access token is printed once at first start; `--reset-token` replaces it and ends every session.
## [2026-12-12] — Add a pass (#87, PR 4)

### Summary

The plan can now grow. **Add a pass** inserts a Read, Assess, Revision or Copy edit pass before the current step without reverting anything: a started run goes back to planned (`deferred`) and the pass's first run starts. The spine shows added runs between the 15 rows, dims planned ones, collapses finished passes of one kind into a row with a count, and lists runs an agent proposed with **Approve** and **Decline**. An added run uses the agent, starter and actions of the legacy phase whose type it shares (its alias), and its conversation belongs to the run. Pipeline conversations now carry a "This run" block that names the step and its inputs (for an assessment, every reader report since the last one). Agent prompts for Quill, Lumen, Ghostlight and Sable follow the new order. Not in this PR: the app writing book status as a label (Forge keeps its checklist line), a button in Quill's chat to add the copy edit pass, follow-on suggestions, reverting an added run, a readiness check in the menu.

### Added
- `src/application/runPlan.ts` — `planView` (runs with numbered labels, pass labels and alias), `addPassEvents`, `runContextText`.
- `src/renderer/components/PipelineSpine/spineRows.ts`, `PassRows.tsx` — Rows for the spine (legacy rows with the plan's state, added runs, collapsed passes, proposed runs); `CollapsedPassRow`, `ProposedRunRow`, `AddPassMenu`.
- `src/domain/types.ts` — `PlanRun`.
- `src/domain/constants.ts` — `ADDABLE_PASS_KINDS`, `PHASE_TYPE_ALIAS`.
- `src/domain/interfaces.ts` — `IPipelineService.getPlan/addPass/approveRun/declineRun`; `IRunLogService.runContext/addPassEvents`.
- `src/main/ipc/handlers.ts`, `src/preload/index.ts` — `pipeline:plan`, `pipeline:addPass`, `pipeline:approveRun`, `pipeline:declineRun`.
- `src/renderer/components/PipelineSpine/spineRows.test.ts` and new cases in `PipelineSpine.test.tsx`, `LogPipelineService.test.ts` — Tests.

### Changed
- `src/application/LogPipelineService.ts` — plan methods; an action on a phase ID resolves to the current run when it is an added pass using that phase (`runOf`). An added run's Confirm, Done and Complete Revision are recorded in the log only; `pipeline-state.json` is not touched.
- `src/application/runLog.ts` — `projectStatuses` shows the current added run on its alias row, so the legacy views keep an active step.
- `src/application/RunLogService.ts` — `addPassEvents`, `runContext`.
- `src/application/PipelineService.ts` — plan methods return no plan or throw.
- `src/application/ChatService.ts` — a new conversation for an added pass gets that run's ID; the system prompt gets the run-context block.
- `src/application/ContextBuilder.ts` — `runContextSection`.
- `src/renderer/stores/pipelineStore.ts` — `plan`, `addPass`, `approveRun`, `declineRun`.
- `src/renderer/components/Workbench/PhaseHeader.tsx` — The header shows an added run under its own name with its own Start button (found in the live test: it said "First Read").
- `src/renderer/components/PipelineSpine/PipelineSpine.tsx`, `usePhaseAction.ts` — Render from the plan; "Start Read 3" for an added run, whose conversation is matched by run.
- `agents/QUILL.md`, `LUMEN.md`, `GHOSTLIGHT.md`, `SABLE.md`, `prompt-history.json` — Quill asks for a finished copy edit instead of status `final` and points at **Add a pass → Copy edit pass**; Lumen, Ghostlight and Sable describe the default order as adjustable, and Lumen reads the run-context inputs.
- `src/test/novelEngineMock.ts` — Bridge stubs.

### Architecture Impact
- New IPC channels: `pipeline:plan`, `pipeline:addPass`, `pipeline:approveRun`, `pipeline:declineRun`.
- `LogPipelineService` implements the plan methods; `PipelineService` stubs them.

### Migration Notes
- None. An older build that changes `pipeline-state.json` makes the next open migrate again as a new epoch, which drops added passes from the plan (they stay in the log).

---

## [2026-12-06] — Queue, archives and reports by run (#87, PR 3)

### Summary

Runs now carry through the rest of the app. A pipeline conversation records the run it belongs to (`conversations.run_id`), and so does a multi-call run record. The revision queue belongs to a plan run instead of "cycle 1 or 2", and checks for a stale plan against the run log. Every run type, not just the multi-call agents, keeps its earlier output as a `-vN` file before an agent can overwrite it, and the log notes each archive. The Reports tab lists each agent's runs by label ("Read 2") with where each output lives now. Books with no run log behave as before.

### Added
- `src/application/runArchive.ts` — `archiveBeforeRun` (copy an earlier output that a run recorded, or that is unchanged since this run started, so an author's edit is kept) and `recordArchives` (`archived` events for the newest archive of each path).
- `src/application/runArchive.test.ts`, `src/application/RevisionQueueService.runLog.test.ts`, `src/application/RunLogService.listRuns.test.ts` — Tests.
- `src/infrastructure/database/migrations.ts` — v7: `ALTER TABLE conversations ADD COLUMN run_id TEXT`.
- `src/domain/types.ts` — `Conversation.runId`, `RunReport`, `RunSummary`.
- `src/domain/interfaces.ts` — `IRunLogService.listRuns`.
- `src/main/ipc/handlers.ts`, `src/preload/index.ts` — `pipeline:runs` / `pipeline.runs(bookSlug)`; `IpcServices.runLog`.

### Changed
- `src/infrastructure/database/DatabaseService.ts` — reads and writes `run_id`; `runId` appears on a conversation only when set.
- `src/application/ChatService.ts` — `setRunLog`; new pipeline conversations get the run for their phase; a pipeline send runs `archiveBeforeRun` before the agent works and shows a status line.
- `src/application/MultiCallOrchestrator.ts` — `runId` on the run record (a record of another run is not resumed); `setArchiveRecorder`; archives made at the start of a run are noted in the log.
- `src/application/RevisionQueueService.ts` — optional `IRunLogService`. With a log, the queue belongs to the latest started plan run (`planRunId` in `source/revision-queue-state.json`); a stale or missing plan is judged from the run's recorded hashes and later copy edits. A different run id clears the state only when the plan content differs, so a new migration keeps progress. Without a log the old file-based cycle check runs.
- `src/application/runLog.ts` — `queuePlanRun`, `PLAN_RUN_TYPES`.
- `src/application/RunLogService.ts` — `listRuns`.
- `src/main/composition.ts` — `chat.setRunLog(runLog)`; the revision queue gets `runLog`; `runLog` in the IPC services.
- `src/renderer/components/Workbench/companion/ReportsTab.tsx` — lists runs by label, newest first, with Current / Earlier version / Edited since / In progress / Skipped; files no run lists still show, except the fixed `-v1` rows once runs exist.
- `src/test/novelEngineMock.ts`, `src/application/ChatService.test.ts`, `src/application/MultiCallOrchestrator.test.ts`, `src/infrastructure/database/DatabaseService.conversations.test.ts`, `src/renderer/components/Workbench/companion/ReportsTab.test.tsx` — Cover the above.
- `docs/USER_GUIDE.md`, `docs/architecture/*.md` — Match.

### Architecture Impact
- New dependency: `RevisionQueueService` → `IRunLogService`; `ChatService` → `IRunLogService` (setter).
- New IPC channel: `pipeline:runs`.
- Schema change: added column `run_id` to `conversations` (migration v7).

### Migration Notes
- Schema v7 is additive. A build older than this one may refuse a database at v7; open books with this build or later once you have.
- `source/revision-queue-state.json` gains `planRunId`. Older builds ignore it and still read `revisionCycle`.

---

## [2026-12-06] — Refresh six Dependabot bumps on current main

### Summary

The Dependabot PRs (#173–#176, #178, #203) failed at `npm ci`. Their lockfiles were generated before better-sqlite3 13 and Electron 45 landed, so the merge with `main` left `package-lock.json` out of sync. The same bumps are now applied to a lockfile built from current `main`. #177 (Forge 8, archiver 8, minimatch 11) is a major upgrade and is not included.

### Changed
- `package.json` — `dompurify` 3.4.18 → 3.5.0 (exact pin kept); `undici` ^7.25.0 → ^7.30.3.
- `package-lock.json` — `cross-spawn` 7.1.2, `terser` 5.51.4, `fast-uri` 3.1.9, `lodash` 4.18.1 (transitive), plus the two direct bumps above.

### Architecture Impact
None — no wiring changes.

### Migration Notes
None.

---

## [2026-12-06] — Pipeline on the run log (#87, PR 2)

### Summary

The run log now decides where a book is. `pipeline:detect` still returns the 15 rows, projected from the log, so the renderer is unchanged. A run is ready when an output differs from the hash recorded when the run started, so a new report of the same length counts. Done on a phase with no new output records a skip and writes no placeholder file. An unreadable `pipeline-state.json` no longer confirms every phase that has files. `PipelineService` still writes `pipeline-state.json` and book status, so an older build opens the book where it was. The `run_id` column on conversations is left for PR 3, which is where the run ID gets used.

### Added
- `src/application/LogPipelineService.ts` — Implements `IPipelineService` over `IRunLogService`. Migrates opened books, projects rows, records Advance, Done, Complete Revision and Revert, and re-migrates when the state file changed under the log.
- `src/application/LogPipelineService.test.ts` — Replaces the shadow tests: migration, Advance, refused confirm, Revert, same-length report, skip without a placeholder, unreadable state file, log failure fallback, reported issues.

### Changed
- `src/application/PipelineService.ts` — `loadPipelineState` tells a missing file from an unreadable one. Unreadable: nothing is auto-confirmed and the file isn't rewritten. A confirm writes a fresh file.
- `src/application/RunLogService.ts` — `migrate` takes the phases skipped in the earlier epoch and records them as `skipped` (they take no output versions), so a new migration keeps them. `skipEvents`. `isReady` for Draft and Mechanical Fixes also accepts the book status moving on, as the old pipeline did.
- `src/application/PipelineService.ts` — `detectPhases(bookSlug, skipped?)`: skipped phases count as having their files, because a skip leaves none.
- `src/domain/interfaces.ts` — `IRunLogService.skipEvents`; `IRunLogService.migrate` and `IPipelineService.detectPhases` take the skipped phases.
- `src/main/composition.ts` — `pipeline` is `LogPipelineService` (was `ShadowPipelineService`).
- `src/main/runLogReport.ts` (was `shadowLog.ts`) — `makeRunLogReporter`; reports go to `{userData}/logs/run-log.jsonl`.
- `src/application/RunLogService.test.ts` — Drives whole books through `LogPipelineService`; the old "known mismatch" expectations are gone.
- `docs/USER_GUIDE.md`, `agents/HELPER.md`, `docs/architecture/ARCHITECTURE.md`, `DOMAIN.md`, `APPLICATION.md` — Match.

### Removed
- `src/application/ShadowPipelineService.ts` and its comparison/mismatch reports — The log is no longer compared with the old pipeline; it decides.

### Architecture Impact
- `IPipelineService` is `LogPipelineService` → (`PipelineService`, `RunLogService`). No new IPC channels.

### Migration Notes
- `logs/run-log-shadow.jsonl` in the data folder is no longer written; reports go to `logs/run-log.jsonl`. The old file can be deleted.
- Books migrate on open as in PR 1. Nothing else is written until the author acts.

---

## [2026-12-06] — Agents leave the run log and drafts/ alone (#87)

### Summary

The app owns `pipeline-log.jsonl` and, later in #87, the `drafts/` snapshots. Agents never need to write either, so the book tools and the CLI permission rules now keep them out of reach before the log becomes authoritative in PR 2.

### Changed
- `src/infrastructure/claude-cli/bookFileTools.ts` — `move` and `trash` refuse `pipeline-log.jsonl` and anything in or under `drafts/`, as source or destination.
- `src/infrastructure/claude-cli/agentRun.ts` — `buildAgentSettings` denies `Edit` on every book's `pipeline-log.jsonl` and `drafts/**` (case-insensitive patterns).
- `src/infrastructure/claude-cli/bookFileTools.test.ts`, `src/infrastructure/claude-cli/agentRun.test.ts` — Cover both.
- `docs/architecture/INFRASTRUCTURE.md` — `bookFileTools.ts` row lists the new protected entries.

### Architecture Impact
None — no wiring changes.

### Migration Notes
None.

---

## [2026-12-06] — Run log in shadow mode (#87, PR 1)

### Summary

First step of #87 (any number of passes): each book gets an append-only run log, `pipeline-log.jsonl`, in the model chosen in #56. Phase types replace phase IDs, and the 15 phases are the default plan of six passes. The pipeline still runs on `PipelineService` and `pipeline-state.json`. A wrapper, `ShadowPipelineService`, migrates a book's log the first time the book is opened. It then records every Advance, Done, Complete Revision and Revert in the log, and on each detection recomputes the legacy view from the log and compares the two. Differences, dropped log lines and errors go to the console and to `{dataFolder}/logs/run-log-shadow.jsonl`, and repeat only when they change. Completion in the log compares output hashes with those recorded when a run started, not word counts. The migration writes only the log, so an older build opens the book where it was. No UI change and no new IPC channels.

### Added
- `src/application/runLog.ts` — The log format: `parseRunLog` validates every line and folds it into a plan. A line is dropped and listed in `issues` when it is unreadable, malformed, out of sequence, names an unknown run, reuses a run ID, makes an illegal transition, or names paths its run's type doesn't write. Also `currentRun`, `projectStatuses`, `stampEvents`, `reopenEvents` and hash and word-count helpers.
- `src/application/RunLogService.ts` — Implements `IRunLogService`. Appends one book at a time and checks new events before writing them. A torn last line is left in place and the next append starts on a new line. Also: migration with output attribution across `-vN` archives, `isReady` (baseline hashes), `projectLegacy` and `doneEvents`.
- `src/application/ShadowPipelineService.ts` — Wraps `IPipelineService`: migration on open, mirroring, the check and reports. Legacy results and errors pass through unchanged.
- `src/main/shadowLog.ts` — `makeShadowReporter(userDataPath)`: writes reports to the console and to `logs/run-log-shadow.jsonl`, appending in order.
- `src/test/pipelineFixtures.ts` — Legacy fixture books built with the real `FileSystemService`, `PipelineService` and archives: `legacyBookAt(k, variant)`, `legacyWork`, `legacyConfirm`, `tree`, `diffTrees`.
- `src/application/runLog.test.ts`, `src/application/RunLogService.test.ts`, `src/application/ShadowPipelineService.test.ts`, `src/main/shadowLog.test.ts` — Format and validation; migration of fixture books at each of the 15 phases, with and without the phase's work, plus a finished book. For each one: only the log is added, an older build sees the same pipeline, the log shows the same position, a second migration does nothing, and outputs are attributed to the phase that wrote them. Each is then driven to the end in shadow mode with no differences. Edge cases: no or unreadable state file, several archives per report, reverted books, re-migration, deleting the log, a torn line, the same-word-count report.

### Changed
- `src/domain/types.ts` — Run log types: `PhaseType`, `RunGate`, `PhaseTypeDef`, `PassKind`, `RunState`, `RunOrigin`, `RunOutput`, `RunBaseline`, `DraftChapterRef`, `RunEventBody`, `RunEvent`, `RunEventType`, `Run`, `RunLogIssue`, `RunLog` and `RunLogMigration`.
- `src/domain/constants.ts` — `RUN_LOG_FILE`, `PIPELINE_STATE_FILE`, `PHASE_TYPES`, `phaseTypeOutputs()`, `PASS_TEMPLATES`, `DEFAULT_PLAN`, `LEGACY_PHASE_SLOTS`.
- `src/domain/interfaces.ts` — `IFileSystemService.appendFile`; new `IRunLogService`.
- `src/infrastructure/filesystem/FileSystemService.ts` — `appendFile`: same path containment and binary check as `writeFile`; creates the file and its folders.
- `src/main/composition.ts` — `pipeline` is `ShadowPipelineService(PipelineService, RunLogService, shadow reporter)`. Opening a book (at startup and on every active-book change) calls `pipeline.openBook(slug)` as well as starting the watcher.
- `src/test/fakes.ts` — `appendFile` on the fake filesystem.
- `src/domain/constants.test.ts`, `src/infrastructure/filesystem/FileSystemService.binary.test.ts`, `src/infrastructure/filesystem/FileSystemService.paths.test.ts` — The default plan lines up with `PIPELINE_PHASES`; `appendFile` checks.
- `docs/architecture/DOMAIN.md`, `docs/architecture/APPLICATION.md`, `docs/architecture/INFRASTRUCTURE.md`, `docs/architecture/ARCHITECTURE.md` — Run log types, constants and interfaces; the three new application modules and the known differences the check reports; `appendFile`; source tree, dependency graph and folder layout.
- `docs/USER_GUIDE.md` — §17: `pipeline-state.json`, `pipeline-log.jsonl` and `logs/` in the folder listings, and what the log does for now.

### Architecture Impact
- New interface: `IRunLogService` (implemented by `RunLogService`).
- New dependency: `ShadowPipelineService` → `IPipelineService` (`PipelineService`) + `IRunLogService` (`RunLogService`) + the report sink from `src/main/shadowLog.ts`. `IpcServices.pipeline` and `DashboardService` now receive the wrapper.
- New `IFileSystemService` method: `appendFile`.
- New book file: `pipeline-log.jsonl`. New data-folder file: `logs/run-log-shadow.jsonl`.
- No new IPC channels; no renderer change.

### Migration Notes
- On first open in this build, each book gets `pipeline-log.jsonl`. Nothing else in the book changes. Older builds ignore the file. Deleting it is safe: the next open rebuilds it.
- When `pipeline-state.json` changes outside this build (an older build was used), the next detection adds a new epoch to the log. Earlier lines stay.
- No database change.

---

## [2026-12-06] — Pipeline spine collapses to a rail (#87, PR 0)

### Summary

The Workspace's pipeline spine can now collapse to a 44px rail of phase nodes, giving the workbench more room. The rail keeps the stage gaps, each node's done/current/locked state, selection, and the guided tour's targets; it drops phase names, the book header and the current-phase card (the phase header keeps the primary action). The choice persists in localStorage. First, independent pull request of #87.

### Changed
- `src/renderer/components/PipelineSpine/PipelineSpine.tsx` — `CollapseToggle` in the book header (expanded) and at the top of the rail (collapsed). Collapsed state persisted under `novel-engine:pipeline-spine-collapsed`. Phase selection moved into one `onSelectPhase` used by both layouts (Query Agents still opens the Query Manager).
- `src/renderer/components/PipelineSpine/PhaseNode.tsx` — Added `PhaseDot` (rail node with `aria-label` and hover text naming the phase, agent and state). The node markup and hover text are shared through `NodeMark` and `phaseTitle()`.
- `src/renderer/components/PipelineSpine/PipelineSpine.test.tsx` — Collapse/expand with persistence, restore from localStorage, rail selection and tour targets.
- `docs/architecture/RENDERER.md` — New `PipelineSpine/` section.
- `docs/USER_GUIDE.md` — The spine's resize and collapse controls.

### Architecture Impact
- None — no wiring changes. New localStorage key `novel-engine:pipeline-spine-collapsed`.

### Migration Notes
- None

---

## [2026-12-01] — better-sqlite3 13 (N-API) and Electron 45 (#42, #43)

### Summary

Upgrades better-sqlite3 to 13.2.0 and Electron to 45.5.0 in one change. better-sqlite3 13 ships an N-API prebuild that loads in both Node and Electron, so the pretest ABI rebuild and the stale `.forge-meta` trap (#14) are gone. The two upgrades can't land separately: 13.x segfaults when opening a database on Node 20, which includes Electron 33's embedded Node 20.18, and 11.x has no prebuild for Electron 45 and fails to compile against its V8. Verified on Linux (Node 22.23.5): lint, unit tests, packaged smoke test, and `npm test` → `npm start` → `npm test` with no cleanup. The deb/Squirrel builds and Windows 11 are not yet checked.

### Changed
- `package.json` — `better-sqlite3` `^11.0.0` → `^13.2.0`; `electron` `33.4.11` → `45.5.0` (exact pin). `@types/better-sqlite3` stays at 7.6.13 (latest is 9.6.0, not adopted).
- `package-lock.json` — `node-abi` updated to 3.104.0 (Forge needs 3.101.0+ to detect Electron 45's ABI).
- `docs/architecture/ARCHITECTURE.md` — Technology stack versions; E2E note on the native binary.
- `FORGE-CONFIG.md` — Runtime line.

### Removed
- `scripts/ensure-native-abi.js` — Rebuilt better-sqlite3 for Node after `npm start`. Not needed with N-API.
- `package.json` — `pretest`, `pretest:watch` and `pretest:coverage` scripts that called it.

### Fixed
- `.github/workflows/ci.yml` — `npm ci` → `npm ci --ignore-scripts`. The lockfile entry for better-sqlite3 13 has no `gypfile: false`, so npm ran `node-gyp rebuild` on it and `windows-latest` failed with "Could not find any Visual Studio installation". Linux compiled it unnoticed. The package ships prebuilds, and lint and the 217 test files pass with no install scripts.
- `CLAUDE.md` — Dropped the per-ABI rebuild and pretest wording.

### Architecture Impact
- None — no wiring changes. Node 22 or later is now required to run better-sqlite3 outside Electron (tests, the future headless server).

### Migration Notes
- Run `npm ci` under Node 22 (`.nvmrc`). Node 20 crashes in the test workers.
- Electron 42+ doesn't download its binary during `npm install`; it is fetched on first use.
- Branches that call `scripts/ensure-native-abi.js` (the `serve` script on the #73 branches) must drop that call when rebased.

---

## [2026-12-01] — Claude quota in the status bar (#51)

### Summary

The status bar now shows how much of a Claude subscription's five-hour and weekly limits is used (`5h 30% · wk 29%`). Figures come from the `rate_limit_event` the CLI sends on every call, and from an idle probe, `claude -p /usage`, which spends no tokens and returns in about 1.5s. The probe runs at launch and every 10 minutes while no agent is running. `utilization` is a fraction; it matches `/usage` (checked on CLI 2.1.318). Accounts with no quota (API key, local models) show nothing. Spend for pay-per-token accounts is not done; it waits on #15. Idle checks on other providers found nothing to read: `--version` and model lists carry no usage.

### Added
- `src/infrastructure/claude-cli/quota.ts` — `rate_limit_event` and `/usage` parsers, `ClaudeQuotaProbe`
- `src/application/QuotaService.ts` — latest snapshot per provider, idle refresh, change callback
- `src/renderer/stores/quotaStore.ts` — snapshots, subscription, refresh
- `src/renderer/components/StatusBar/quotaDisplay.ts` — formatting, thresholds, reset handling
- Tests: `quota.test.ts`, `QuotaService.test.ts`, `quotaDisplay.test.ts`

### Changed
- `src/domain/types.ts` — Added `QuotaWindow`, `QuotaSnapshot`
- `src/domain/interfaces.ts` — Added `IQuotaProbe`, `IQuotaService`
- `src/domain/channels.ts` — Added push channel `quota:changed`
- `src/infrastructure/claude-cli/ClaudeCodeClient.ts` — `processStreamEvent` handles `rate_limit_event`; added `setQuotaListener()`
- `src/main/composition.ts`, `src/main/ipc/handlers.ts`, `src/preload/index.ts` — wiring for `quota:get`, `quota:refresh`
- `src/renderer/components/StatusBar/StatusBar.tsx` — centre quota section
- `docs/USER_GUIDE.md`, `agents/HELPER.md` — status bar description

### Fixed
- `src/application/QuotaService.ts` — `record()` keeps a window the new snapshot lacks (a call may report one), and the idle probe keeps the overage flag from the last call. `refresh()` drops a probe result older than a snapshot recorded while it ran, and skips the probe when `canProbe` says no (composition: Claude CLI not detected, or a Claude call running)
- `src/domain/types.ts` — `QuotaWindow.capturedAt`, so a carried-over window keeps its own age
- `src/renderer/components/StatusBar/quotaDisplay.ts` — label-only (probe) windows are hidden after 30 minutes without a refresh instead of lingering for the full window length
- `src/infrastructure/claude-cli/quota.ts` — strips ANSI codes before matching `/usage`, and logs once when non-empty output isn't recognised

### Architecture Impact
- New service: QuotaService → IQuotaProbe (ClaudeQuotaProbe); ClaudeCodeClient → QuotaService via `setQuotaListener`
- New IPC channels: `quota:get`, `quota:refresh`; push event `quota:changed`
- New Zustand store: `quotaStore`

### Migration Notes
None

---

## [2026-12-01] — Stable book id, folders that stay put, one title page, no PDF (#125, #148, #132)

### Summary

Every book now has an `id` (UUID) in `about.json`. The EPUB book ID is built from it, so rebuilds keep the same `dc:identifier`. The folder name is chosen once at creation and no longer follows the title, so editing a title keeps version history, the word-count chart and chats (before, `file_versions`, `word_count_snapshots` and `stream_sessions` were left on the old slug). Two books may share a title; the second folder gets `-2`. Build no longer writes its own title and author lines: Pandoc's title page is the only one, and the `.md` output starts with a YAML block. PDF is gone from every place that offered it. The DB gains a `books` table and `book_id` columns (migration v6); queries still key on `book_slug`, because the folder is now stable. Not yet checked by hand in the running app or against a real data folder.

### Added
- `src/application/syncBooks.ts` — `syncBooks(fs, db)`: mints missing ids, rebuilds `books`, backfills `book_id`, returns orphan folders.
- `src/infrastructure/database/DatabaseService.books.test.ts` — Covers `syncBooks` and `hasBookHistory`.

### Changed
- `src/domain/types.ts` — `BookMeta.id`; `BuildFormat` drops `'pdf'`.
- `src/domain/interfaces.ts` — `IFileSystemService.ensureBookIds`, `ensureBookId`; `IDatabaseService.syncBooks`, `hasBookHistory`.
- `src/infrastructure/filesystem/FileSystemService.ts` — `createBook` mints an id and picks a free folder (`-2`, `-3`, any case, archived included). `updateBookMeta` no longer renames the folder and ignores `id`/`slug`; it writes `about.json` atomically. `findTitleConflict` always returns null. New `ensureBookIds` (duplicate ids: history, then older `created`, then name) and `ensureBookId`.
- `src/infrastructure/database/migrations.ts` — v6: `books` table (with `pseudo-pitch-room`, `pseudo-helper`), `book_id` columns, indexes and AFTER INSERT triggers.
- `src/infrastructure/database/DatabaseService.ts` — `syncBooks`, `hasBookHistory`.
- `src/infrastructure/database/bookHistory.ts` — History import no longer copies `book_id` from the snapshot.
- `src/application/BuildService.ts` — Passes `--metadata=identifier:urn:uuid:<id>`. Assembled markdown starts with a JSON-quoted YAML block instead of `# title`, author and a rule.
- `src/main/composition.ts` — Runs `syncBooks` at startup instead of `reconcileBookSlugs`.
- `src/main/ipc/handlers.ts` — `books:updateMeta` no longer migrates slugs; `books:create` runs `syncBooks`.
- `src/domain/constants.ts`, `src/renderer/components/Rail/IconRail.tsx`, `src/renderer/components/Exports/buildShared.tsx`, `src/renderer/tours/tourDefinitions.ts` — No PDF in the Build phase text, rail tooltip, format chips or pipeline tour.
- `docs/USER_GUIDE.md`, `agents/HELPER.md`, `agents/prompt-history.json` — Folder and title rules, one title page, stable EPUB ID, PDF sentence removed.
- Tests updated: `FileSystemService.books.test.ts`, `FileSystemService.pitches.test.ts`, `src/application/bookTitleConflict.test.ts`, `BuildService.test.ts`, `migrations.test.ts`, `schema.test.ts`, `handlers.test.ts`, `DatabaseService.conversations.test.ts`, `buildShared.test.tsx`, `IconRail.test.tsx`, `src/test/fakes.ts`, `src/test/novelEngineMock.ts`, `ContextBuilder.test.ts`.

### Removed
- `FileSystemService.reconcileBookSlugs` and `DatabaseService.updateBookSlug` — Folders no longer follow titles, so nothing renames or migrates them.
- #79 refusal of a title that matches an existing book — Replaced by folder suffixes.

### Fixed
- `src/main/ipc/handlers.ts` — `syncBooks` also runs after unarchive, restore pitch, promote pitch, manuscript, series and data-folder import, and `books:updateMeta` (keeps `books.title` current), so new books get `book_id` without a restart.
- `src/infrastructure/database/DatabaseService.ts` — `syncBooks` no longer sets `book_id` to NULL for rows whose folder is gone; it warns when a book can't be registered (id or folder taken).
- `src/infrastructure/filesystem/FileSystemService.ts` — `about.json` writes use a unique temp name and run one at a time per book (`updateBookMeta`, `ensureBookId`, `ensureBookIds`). `shelvePitch` and `shelvePitchDraft` pick a free name in `_pitches/` (`-2`, ...) so books with the same title no longer overwrite each other's shelved pitch; re-shelving the same book updates its own file.
- Tests: `DatabaseService.books.test.ts`, `FileSystemService.books.test.ts`, `FileSystemService.pitches.test.ts`.

### Architecture Impact
- New function: `syncBooks` (`src/application/syncBooks.ts`), called from `composition.ts` and `books:create`.
- Schema change: new table `books(id PK, folder UNIQUE, title)`; `book_id` added to `conversations`, `file_versions`, `word_count_snapshots`, `stream_sessions`.
- No new IPC channels.

### Migration Notes
- Migration v6 (forward-only, idempotent; the issue called it v4, but v4 and v5 were already taken): `CREATE TABLE IF NOT EXISTS books`, two pseudo-book rows, `ALTER TABLE ... ADD COLUMN book_id TEXT` where missing, indexes, triggers. `book_id` on old rows is filled by `syncBooks` at the next launch, which also writes an `id` into each existing book's `about.json`. Rows whose folder has no book are reported in the log and kept.
- Existing EPUBs keep their random ID; the first build after upgrade assigns the book's id.
- Books created after this change may have a folder that no longer matches the title.
- A data-folder import that copies a book with an id already in use gets a new id at the next launch (the copy with history keeps it).

---

## [2026-12-01] — Author edits to chapter 01 are tracked (#135)

### Summary

Four places treated "chapter number 2 or higher" as the Verity drafts, a rule from when `01-dedication` was front matter. Story chapters now start at 01, so chapter 01 had no tracked-edit bar, no editing pause while an agent worked, an Edit button in the Explorer, and its author edits were left out of Verity's "Author Edits Since Your Last Draft" section. The rule is now one domain helper. `BuildService` had the same threshold and refused to build a book whose only body chapter was 01; it uses the helper too. A pre-2026-03-21 book that still has `01-dedication` now gets that chapter tracked like any other. That is harmless, so there is no migration.

### Added
- `src/domain/constants.ts` — `isBodyChapterSlug()` and `isVerityDraftPath()`
- `src/domain/constants.test.ts` — tests for both helpers, including front and back matter

### Changed
- `src/renderer/components/Manuscript/ManuscriptView.tsx` — uses `isVerityDraftPath()`; chapter 01 gets the tracked bar, **View my changes** and the agent-activity pause
- `src/renderer/components/Workbench/companion/ExplorerTab.tsx` — uses `isVerityDraftPath()`; no Edit button on chapter 01
- `src/application/VersionService.ts` — `getChapterEditStatuses()` uses `isBodyChapterSlug()`
- `src/application/BuildService.ts` — body-chapter check uses `isBodyChapterSlug()`
- `src/renderer/components/Manuscript/ManuscriptView.test.tsx`, `src/renderer/components/Workbench/companion/ExplorerTab.test.tsx`, `src/application/VersionService.test.ts`, `src/application/BuildService.test.ts` — chapter 01 cases

### Architecture Impact
- None — no wiring changes

### Migration Notes
- None

---

## [2026-11-28] — Links from chat replies to files, chapter lines and tasks (#117)

### Summary

Replies cite file paths, "ch 12, line 40" and "Task 7", and the author had to find each by hand. Assistant messages (finished and streaming) now turn these into links that open the companion pane at that spot: a file path in the tab that shows it, a chapter plus line in the Chapter tab scrolled to that source line, and "Task N" in `source/project-tasks.md` at its `- [ ] **N.` line. The target block flashes briefly. The reply text is parsed as written and never rewritten; links are added to the rendered HTML only, and only while a book is active. Chapter lines are the same source lines the viewer tags with `data-line` (#35). Not yet checked by hand in the running app.

### Added
- `src/renderer/utils/replyLinks.ts` — Reference parser (`findReplyReferences`), DOM linkifier (`linkifyReplyHtml`), `refFromElement`, `chapterSlugForNumber`, `findTaskLine`.
- `src/renderer/utils/openReference.ts` — Resolves a reference and opens the companion pane.
- `src/renderer/utils/handleReplyLinkClick.ts` — Click handler for rendered replies.
- `src/renderer/utils/replyLinks.test.ts` — Parser tests for each reference form, linkifier, chapter and task lookup.

### Changed
- `src/renderer/components/common/ProseViewer.tsx` — New `focusLine` prop (scroll to and flash a source line). `renderWithLineNumbers()` also tags top-level list items with `data-line`, so a task row can be targeted.
- `src/renderer/components/Workbench/CompanionPane.tsx` — `CompanionDocRequest` gains `line` and the `chapter` / `explorer` tabs. New `openCompanionLocation(path, line?)` and `companionTabForPath()`. A request made before the pane mounts is delivered on mount.
- `src/renderer/components/Workbench/companion/ChapterTab.tsx`, `ExplorerTab.tsx`, `ReportsTab.tsx`, `SourcesTab.tsx` — Handle a request with a line and pass `focusLine` to `ProseViewer`. Chapter selects the chapter; Explorer opens the file's preview.
- `src/renderer/components/Chat/MessageBubble.tsx`, `src/renderer/components/Chat/StreamingMessage.tsx` — Linkify assistant HTML when a book is active; click opens the reference.
- `src/renderer/styles/globals.css` — `.ne-reply-link` and `.ne-line-flash` styles.
- `src/renderer/components/common/ProseViewer.test.tsx`, `src/renderer/components/Chat/MessageBubble.test.tsx` — Cover `focusLine`, list-item line tags and link clicks.
- `docs/architecture/RENDERER.md` — New utils section; `ProseViewer` and `CompanionPane` rows.

### Architecture Impact
- None — no wiring changes, no IPC changes. Renderer only. `MessageBubble` and `StreamingMessage` now read `bookStore.activeSlug`.

### Migration Notes
- None.

---

## [2026-11-28] — Forge: reply format and one numbering scheme (#116)

### Summary

A 25-turn Fix Planning session showed Forge's replies were hard to follow. Findings sometimes appeared only in the narration between tool calls. Replies cited numbers defined many messages earlier or only in the file. Its IDs mixed "Task 18" and "Decision 2", (a)/(i) sub-options, "S01" and the reports' own markers, and open Phase 0 decisions got lost across turns. `agents/FORGE.md` now describes the structure to produce. The final message stands on its own. Every numbered item a reply mentions is restated in one line. Every reply ends with **Recorded** / **Needs your answer** / **Next**, with **Still open** while Phase 0 decisions are unanswered. Everything in `project-tasks.md`, decisions included, is "Task N" in the existing `- [ ] **N. Title**` form, options are N.a/N.b, and sessions are "Session N". Lumen's and Sable's IDs appear only in a task's source note. Answered decisions are ticked in the file with an **Answer:** line, so the open list comes from disk. The Revision Queue and `WRANGLER-PARSE.md` need no change. Checked with an 11-turn Fix Planning run on a throwaway book (Opus, with the dev guard): every reply followed the format, and the queue loaded the plan and ticked Session 1's tasks.

### Changed
- `agents/FORGE.md` — Task Format: source note on every task; Phase 0 tasks list options as N.a/N.b sub-bullets and are ticked with an **Answer:** line when answered. "Task Numbering" became "Numbering — One Scheme": Task N everywhere (decisions included), N.a options, Session N, report IDs only in source notes, stable numbers, and the checkbox line kept machine-readable for the queue. New "Reply Format" section: final message is the answer, restate numbered items, closing **Recorded** / **Needs your answer** / **Still open** / **Next**. **Still open** stays while any decision is open, even when all are asked above, and its count includes the ones asked above. A task's parts are unnumbered sub-bullets. Sable's minor findings and queries are one final-pass task with sub-bullets instead of an unnumbered checklist. Report Mode workflow records each answer in the turn it arrives. The feedback-vs-reports question and the Collaboration Etiquette example no longer use (a)/(b)/(c) or "Decision 2".
- `agents/prompt-history.json` — Regenerated (`npm run agent-hashes`) with the new `FORGE.md` hash, so unedited installed copies update.
- `docs/USER_GUIDE.md` — Forge paragraph explains task numbers, lettered options, ticked answers and the reply's closing headings.

### Architecture Impact
- None — no wiring changes. The `- [ ] **N.` checkbox form that `RevisionQueueService.approveSession()` ticks and the integer task numbers `WRANGLER-PARSE.md` reads are unchanged.

### Migration Notes
- None. Existing plans keep working. Ticked Phase 0 tasks count as completed in the queue's task progress.

---

## [2026-11-27] — Lumen's pipeline assessment runs all eight lenses (#115)

### Summary

The pipeline's Lumen steps had drifted from `agents/LUMEN.md` since upstream's multi-call change (f9b438c). They ran lenses 1–5, then a "Lens 6: Prose & Craft" and a "Lens 7: Thematic Integration" that LUMEN.md doesn't define, and asked the synthesis for "all 7 lens sections". Opening & Closing never ran, and pipeline assessments never rebuilt `flaggedPhrases`. The steps now use LUMEN.md's numbers and names. Lens 8 tallies repeated phrases from the read trackers and rebuilds `flaggedPhrases` as LUMEN.md describes; if #114 replaces the ledger with counts, that step changes with it.

### Added
- `src/domain/constants.test.ts` — "Lumen lens coverage": reads every `### Lens N: Name` heading in `agents/LUMEN.md` and checks the analysis steps and the synthesis use the same set.

### Changed
- `src/domain/constants.ts` — `LUMEN_MULTI_CALL_STEPS`: `lumen-lenses-6-7` replaced by `lumen-lens-6` (Thematic Coherence), `lumen-lens-7` (Opening & Closing, reads first and last chapters) and `lumen-lens-8` (Phrase & Pattern Audit). Lens 5 named "Scene Necessity Audit". Read steps track a "Repeated phrases and patterns" field. Synthesis reads five scratch files and asks for all 8 lens sections. Lumen quick actions (`Full assessment`, granular passes, `Synthesize report`) match.
- `src/application/MultiCallOrchestrator.ts` — `expandDynamicSteps()` fills `{{FIRST_LAST_CHAPTERS}}` in static steps, and replaces every `{{READ_TRACKER_FILES}}` occurrence.
- `docs/architecture/APPLICATION.md` — Lumen step list.

### Architecture Impact
- New step placeholder: `{{FIRST_LAST_CHAPTERS}}`. No new services, channels or stores.

### Migration Notes
- None. Scratch files `lumen-lenses-6-7.md` from earlier runs are ignored.

---

## [2026-11-27] — First pipeline message no longer dropped for Lumen, Sable, Ghostlight and Forge (#111)

### Summary

`ChatService.sendMessage` sent every first message of a pipeline chat with Lumen, Sable, Ghostlight or Forge to `MultiCallOrchestrator.runMultiCall`, which takes no message. Typed feedback ("Plan from my feedback"), "Pacing & scenes", "Character arcs" and "Build style sheet" all ran the full pass, and the author's text never reached the agent. Now only the full-pass quick actions start the run. The quick action's label travels with the prefill (no text matching); any other first message is a normal chat turn. Text the author adds after a full-pass action's prompt goes into every step's prompt as an author note.

### Added
- `src/domain/constants.ts` — `QuickAction.fullPass` flag on Read the manuscript, Full assessment, Copy edit, Create revision plan and Plan copy fixes; `isFullPassAction(agent, label)`.

### Changed
- `src/domain/types.ts` — `SendMessageParams` gains `actionLabel?` and `authorNote?`.
- `src/application/ChatService.ts` — multi-call branch also requires `isFullPassAction(agentName, params.actionLabel)`; passes `authorNote` on.
- `src/application/MultiCallOrchestrator.ts` — `runMultiCall` takes `authorNote`; each step prompt gets an `## Author note` section; the note is part of `stepsHash`.
- `src/renderer/components/Chat/QuickActions.tsx`, `src/renderer/components/Workbench/PhaseStarterCard.tsx`, `src/renderer/components/Workbench/ChatPane.tsx` — pass the action label with a pick and the prefill.
- `src/renderer/components/Chat/ChatInput.tsx` — remembers the picked action; on send, attaches `{ actionLabel, authorNote }` if the prompt is still intact at the start of the text, else sends a plain message.
- `src/renderer/stores/chatStore.ts` — `sendMessage` takes the action and sends it with `chat:send`.
- `docs/USER_GUIDE.md` — "Long reads run in steps" describes which first messages start a pass.

### Architecture Impact
- `chat:send` params gain `actionLabel` and `authorNote`. No new channels, services or wiring.

### Migration Notes
- None. A multi-call run interrupted before this change starts over once, because the run record's `stepsHash` now includes the note.

---

## [2026-11-27] — Source generation verifies the files it writes (#82)

### Summary

`SourceGenerationService` reported every step done when the provider call returned, even if no file was written. It also ran under the interactive "ask for approval before writing" rule, Spark's read guidance told it to skip `chapters/` while its prompt said to read them all, Spark had 5 turns, and the ledger prompt asked for flagged phrases, which turned the author's own repeated phrases into bans. A step now succeeds only when its expected files were written or changed during that step and are valid. Unattended runs get their own write and read instructions and 80 turns. Failed steps can be retried from the import wizard.

### Added
- `src/application/SourceGenerationService.ts` — `SOURCE_GENERATION_MAX_TURNS`; per-step `outputs`, before/after file check, ledger validation, and `flaggedPhrases` demotion to an `auditLog` observation; `stepIndexes` to run a subset.
- `src/renderer/components/Import/ImportWizard.tsx` — failed-step errors and a "Retry failed steps" button.

### Changed
- `src/application/ContextBuilder.ts` — `build({ unattended })` replaces the approval-first write rules and read guidance with unattended instructions.
- `src/domain/interfaces.ts`, `src/main/ipc/handlers.ts`, `src/preload/index.ts` — `generateSources(bookSlug, stepIndexes?)`.
- `src/renderer/stores/importStore.ts` — `retryFailedGeneration()`, `runGeneration()`; a retry's `started` event merges into existing steps.
- `src/application/SourceGenerationService.test.ts`, `src/renderer/stores/importStore.test.ts` — tests for a missing file, unchanged file, invalid ledger, retry, flagged-phrase demotion and the store retry.

### Architecture Impact
- IPC channel `import:generateSources` takes an optional second argument `stepIndexes`.

### Migration Notes
- None. A guarded run on a throwaway 4-chapter manuscript (fork data folder in a scratch dir, Claude CLI guard on) wrote all four documents (five files), and the ledger had no flagged phrases.

---

## [2026-11-25] — User guide rewritten for the current UI; docs rule covers it (#67, step 1)

### Summary

`docs/USER_GUIDE.md` was last rewritten on 2026-03-28 and still described the sidebar UI that upstream replaced on 2026-07-07 (icon rail, Library, Workspace, Manuscript, Exports, Query Manager, Statistics, command palette). Helper gets the whole guide in its system prompt, so it was giving directions to views that no longer exist. The guide is rewritten against the code. It also covers every user-visible fork change since 2026-11-04: model aliases, the CLI update banner, the on-demand Fable check, the phase starter card (#6), reading font, size and line numbers (#35), import from another data folder (#37), Web Access and agent file scope (#63), refused duplicate titles (#79), report and plan archives (#81), non-text files in the Explorer (#83), the series bible rule (#61), pre-migration backups (#58) and the data-folder lock (#75). `AGENTS.MD` now lists the guide, and `agents/HELPER.md` where affected, as docs to update for user-visible changes. While checking the guide against the code, the app turned out to differ from its own labels in a few places. The guide describes what the code does, and the differences are listed here for follow-up: the build makes no PDF although Exports and the Build phase list one (`BuildService` runs only DOCX and EPUB); the Reports tab labels `reader-report-v1.md` "Reader Report v2 / Post-revision read", but since #81 `-v1` is the earliest report; most edited prompts in `custom-agents/` apply only after a restart, because `AgentService.load()` caches the main prompts for the whole session (Verity's pipeline-chat prompt and the task files read with `loadRaw` are re-read on every call); the Settings tour list says "All 14 phases"; the thinking help text gives Spark 8K, but the registry has 4,000; and `isVerityDraft()` and `VersionService.getChapterEditStatuses()` treat only chapters numbered 02 and up as Verity's, so author edits to chapter 01 get no tracked-edit bar and aren't passed to Verity.

### Changed
- `docs/USER_GUIDE.md` — Rewritten. 15 phases with their completion rules and controls (Confirm & advance, Mark done, Revert here, Complete Revision, Auto Draft). New sections: Workspace, Manuscript view, Exports, Publishing and Querying, Version History, Statistics, Files and Folders. Library, Pitch Room, Series, Revision Queue, Settings and Troubleshooting redone for the current UI. Bug reports go to the fork's issues instead of upstream's. Removed claims that no longer hold: PDF builds, deleting conversations, "Load Plan", drag-and-drop covers, prompt edits applying on the next conversation.
- `agents/HELPER.md` — Application Map and Common Questions redone for the current UI: navigation, 15 phases with correct phase IDs and outputs (no `reader-report-2.md` or `project-tasks-2.md`), where things are, and FAQ answers that use today's buttons. The map defers to the guide when they differ.
- `agents/prompt-history.json` — Regenerated (`npm run agent-hashes`) for the new `HELPER.md`.
- `AGENTS.MD` — `docs/USER_GUIDE.md` (any user-visible change) and `agents/HELPER.md` (when its map or FAQ is affected) added to the docs to update. New "docs/USER_GUIDE.md — Author's Guide" section with rules: check claims in code, exact labels, no internals, no ghosts, say plainly when the app lists something it doesn't do, keep it short. The workflow's mapping and verify steps include the guide.

### Architecture Impact
- None — no code or wiring changes. Helper's system prompt grows with the guide, from about 4,000 to about 5,600 words.

### Migration Notes
- None. The new guide reaches existing installs on the next launch (`ensureUserGuide` copies it every time). The new `HELPER.md` replaces unedited copies in `custom-agents/` on the next launch. Edited copies keep the old map and FAQ and are listed under Settings → Profile → Agent Prompts.

---

## [2026-11-25] — Update Electron 33.4.0 to 33.4.11 (#96)

### Summary

Pinned `electron` to 33.4.11, the last release on the 33 line. Nothing else was upgraded. This doesn't make Electron 33 supported; the move to 45 is #42 and #43.

### Changed
- `package.json` — `electron` `33.4.0` → `33.4.11`
- `package-lock.json` — Lockfile follows the new pin
- `docs/architecture/ARCHITECTURE.md` — Technology stack table shows 33.4.11

### Architecture Impact
- None — no wiring changes

### Migration Notes
- None

---

## [2026-11-25] — Refuse a data folder another instance has open (#75)

### Summary

Nothing stopped two processes from opening one data folder. The app now takes an exclusive SQLite transaction on `{dataDir}/instance.lock` at startup and holds it until exit. The OS drops it when the process dies, so a crash leaves no stale lock. A second instance gets a dialog offering Quit or Use another folder. App name, host, PID and start time go in `instance.lock.json`, for the message only. Limits: upstream builds don't take the lock, and file locks may not work across VM or network file shares. The headless server (later) can call `acquireDataFolderLock()` and log the holder.

### Added
- `src/infrastructure/lock/DataFolderLock.ts`, `src/infrastructure/lock/index.ts` — `acquireDataFolderLock()`, `readHolderInfo()`, `describeHolder()`.
- `src/infrastructure/lock/DataFolderLock.test.ts` — Second holder refused, re-acquire after release, refusal across processes and success after the holder is SIGKILLed.
- `src/main/dataFolderLock.ts` — `acquireFolderLockOrAsk(host, …)` (through `HostAdapter`, no `electron` import): Quit / Use another folder dialog.

### Changed
- `src/main/electron/main.ts` — `initializeApp()` takes the lock after the startup data-folder checks. `before-quit` releases it.
- `docs/architecture/ARCHITECTURE.md`, `docs/architecture/INFRASTRUCTURE.md`, `docs/architecture/IPC.md` — New module, new file, startup step.

### Architecture Impact
- New infrastructure module: `lock/`. No new IPC channels, stores or schema changes.

### Migration Notes
- None. Two new files appear in the data folder: `instance.lock` and `instance.lock.json`.

---

## [2026-11-25] — Separate the composition root and IPC handlers from Electron (#72)

### Summary

Only `src/main/electron/` and `src/preload/` import `electron` now. `initializeApp()` used to build every service and `registerIpcHandlers` bound about 150 channels straight to `ipcMain`, with `BrowserWindow.getAllWindows()…webContents.send` at about 20 call sites and dialogs, `shell`, `nativeTheme`, notifications and relaunch called inline. Service construction moved to `composeApp()`, which takes resolved paths, a `HostAdapter` and an `EventSink`. Handlers register into a transport-neutral `ChannelRouter`, and an Electron binding attaches the router to `ipcMain` with the same sender check as before. This is the prerequisite for the headless server (#73). The desktop app behaves the same, apart from two small differences listed under Changed.

### Added
- `src/main/host.ts` — `HostAdapter` (pickFiles, saveFile, confirm, showError, openExternal, openPath, notify, isFocused, notificationsSupported, focusApp, setTheme, relaunch, exit, windowControl, isWindowMaximized), `EventSink`, `CallContext`.
- `src/main/composition.ts` — `composeApp()`: bootstrap, service construction, provider registration, startup recovery and pruning, theme sync, file watchers. Returns services, `booksDir`, `promptSync`, `onActiveBookChanged` and `dispose()`.
- `src/main/modelDiscovery.ts` — Codex, Ollama and llama-server model discovery, moved out of `index.ts`.
- `src/main/ipc/router.ts` — `ChannelRouter` (`handle`, `on`, `table`, `has`, `dispatch`) and the `IpcRouter` interface.
- `src/main/electron/main.ts` — app lifecycle, window, `novel-asset` protocol, startup wiring (the old body of `index.ts`).
- `src/main/electron/ElectronHost.ts`, `ElectronEventSink.ts`, `ipcBinding.ts` — the Electron implementations of `HostAdapter` and `EventSink`, and the router-to-`ipcMain` binding with the sender check.
- `src/domain/channels.ts` — `PUSH_CHANNELS` and `PushChannel`: the main-to-renderer event names.
- `src/test/fakeHost.ts` — fake `HostAdapter`, `EventSink` and `CallContext` for tests.
- `src/main/electronIsolation.test.ts`, `src/main/ipc/router.test.ts`, `src/main/electron/ipcBinding.test.ts`, `src/main/electron/ElectronHost.test.ts` — new tests.

### Changed
- `src/main/index.ts` — now only `import './electron/main'`. It stays the Forge entry, so the build output name does not change.
- `src/main/ipc/handlers.ts` — `registerIpcHandlers(router, host, events, services, paths, hooks?)`. No `electron` import. Dialogs, shell, theme and relaunch go through `host`. Every `webContents.send` loop is `events.broadcast`. `window:*` channels are registered here and delegate to `host`. New exports `IpcServices` and `IpcPaths`. `paths.isAppUrl` is gone; the sender check moved to `ipcBinding.ts`.
- `src/main/notifications.ts` — `NotificationManager(settings, host)` uses `host.notify`, `isFocused` and `notificationsSupported`. No `electron` import.
- `src/main/dataFolderDialogs.ts` — all dialogs through `HostAdapter`. `chooseDataFolder(host, ctx, …)`, `resetDataFolder(host, ctx, …)` and `runStartupDataFolderChecks(host, …)` take the host. The local `relaunch()` is gone; `host.relaunch()` replaces it.
- `src/main/ipc/handlers.test.ts`, `src/main/notifications.test.ts`, `src/main/dataFolderDialogs.test.ts` — run on fake host and sink. The channel-completeness test now compares the router table with the preload's invoke, send and subscribe channels in both directions.
- `vitest.config.ts` — coverage excludes `src/main/electron/main.ts`.
- Behavior: a dialog opened with no caller window is now shown unparented instead of throwing `No window found`. `ipcMain.on` channels (`window:minimize`, `window:maximize`, `window:close`) now get the same sender check as invoke channels; a refused call is logged and dropped.

### Architecture Impact
- New dependency: `composeApp()` ← `src/main/electron/main.ts`. `NotificationManager` and the data-folder dialogs → `HostAdapter`.
- New interfaces: `HostAdapter`, `EventSink`, `CallContext`, `IpcRouter`.
- No new IPC channels. `window:*` registration moved from `index.ts` into `handlers.ts`.

### Migration Notes
None. No schema, settings or channel changes.

---

## [2026-11-23] — File history uses / separators on every platform (#84)

### Summary

On Windows, `BookWatcher` passed `fs.watch` names through with `\`, and `buildFileTree` built entry paths with `path.join`. Version history stored those paths as given, while chapter history and author-edit detection look up `chapters/<slug>/draft.md` with `/`. So on Windows those lookups missed the watcher's agent snapshots and split one file's history in two, and on a data folder moved to Linux the `\` rows could not be reached at all. The watcher and the file tree now report `/` paths, `VersionService` keys rows by the `/` form whatever the caller passes, and migration v5 rewrites existing rows. Row ids don't change, so each file's merged history keeps its write order. The pre-migration database snapshot (#58) holds the old rows.

### Added
- `src/domain/constants.ts` — `toStoredBookPath(relativePath)`: every `\` becomes `/`.
- `src/infrastructure/filesystem/bookPaths.ts` — `toPortablePath(rel, sep = path.sep)`: converts only the platform separator, so a `\` inside a Linux or macOS file name is kept.

### Changed
- `src/infrastructure/database/migrations.ts` — Migration v5 (see Migration Notes). New private `tableExists()`.
- `src/infrastructure/database/bookHistory.ts` — `importBookHistory()` rewrites `\` to `/` in the `file_versions` rows it merges, for snapshots older than v5.
- `src/application/VersionService.test.ts` — `\` and `/` callers share one history. A fixture DB rolled back to v4 with both forms migrates to one history per file in id order, and author-edit detection finds the agent baseline that was stored with `\`.
- `src/infrastructure/database/migrations.test.ts` — v5 rewrites `\` paths and keeps row ids.
- `src/infrastructure/database/bookHistory.test.ts` — Imported `\` rows are stored with `/`; rows outside the import are untouched.
- `src/infrastructure/filesystem/BookWatcher.test.ts`, `src/infrastructure/filesystem/FileSystemService.paths.test.ts` — Nested watcher and `listDirectory()` paths are `/` paths. These also run on the Windows CI job.
- `src/infrastructure/filesystem/bookPaths.test.ts`, `src/domain/constants.test.ts` — Helper cases.
- `docs/architecture/DOMAIN.md`, `docs/architecture/INFRASTRUCTURE.md`, `docs/architecture/APPLICATION.md` — New helpers, `/` paths from the watcher and file tree, v5, history keys.

### Fixed
- `src/infrastructure/filesystem/BookWatcher.ts` — Changed paths go through `toPortablePath()`. On Windows they had `\`.
- `src/infrastructure/filesystem/FileSystemService.ts` — `buildFileTree()` entry paths go through `toPortablePath()`, so `listDirectory()` returns `chapters/01-one/draft.md` on Windows too.
- `src/application/VersionService.ts` — `snapshotFile`, `snapshotContent`, `getHistory`, `getVersionCount`, `revertToVersion` and `getUserEditsSinceAgentBaseline` key `file_versions` by `toStoredBookPath(filePath)`. Disk reads and writes still use the caller's path.

### Architecture Impact
- Schema change: migration v5 rewrites `file_versions.file_path` to `/` separators. `APP_SCHEMA_VERSION` is now 5.
- No wiring, IPC or store changes.

### Migration Notes
- v5 runs on first launch: `UPDATE file_versions SET file_path = REPLACE(file_path, char(92), '/') WHERE instr(file_path, char(92)) > 0`. It is skipped if the table is missing. The app first writes `{userData}/backups/novel-engine-pre-v4-to-v5-<timestamp>.db` (#58).
- The startup prune (`pruneVersions(slug, 50)` in `src/main/index.ts`) runs right after. A file whose history was split across both forms kept up to 50 versions per form. Now it keeps the newest 50 overall plus the pinned agent baseline. The older versions remain only in the pre-migration backup.
- A build from before this change refuses history snapshots exported after it (schema v5).

---

## [2026-11-23] — Ghostlight's cold read no longer gets the series bible (#61)

### Summary

On a book in a series, Ghostlight got the series bible twice: `ContextBuilder` added a "Series Context" section to every agent's prompt, and Ghostlight's read guidance listed `series-bible.md` as read-if-relevant. The bible is the author's reference (world rules, timeline, sometimes intent), which no reader of the earlier books has, so the read was neither a new reader's nor a returning reader's. Ghostlight now gets neither the section nor the bible path, in chat and in every multi-call step. Hot take never used `ContextBuilder` and never got it. Other agents are unchanged. Until #62 lands, Ghostlight reads a sequel as a new reader.

### Changed
- `src/domain/constants.ts` — `AGENT_READ_GUIDANCE.Ghostlight.readIfRelevant` is now empty (was `['series-bible.md']`).
- `src/application/ContextBuilder.ts` — `build()` drops `seriesBiblePath` unless the private `wantsSeriesBible(agentName)` is true: a creative agent whose guidance lists `series-bible.md` (alwaysRead or readIfRelevant), or an agent without guidance (Wrangler, Helper). The placeholder replacement uses the new `SERIES_BIBLE_FILE` constant.
- `src/application/ContextBuilder.test.ts` — Ghostlight on a series book: no Series Context section, no bible path, no `series-bible` mention. Every other agent (the six creative agents, Wrangler, Helper) still gets the section with the path.
- `src/application/MultiCallOrchestrator.test.ts` — `makeOrchestrator()` takes an optional bible path. On a series book, no Ghostlight read or synthesis step carries the bible path or section; Lumen's synthesis still does.
- `docs/architecture/DOMAIN.md`, `docs/architecture/APPLICATION.md` — Series-bible rule in the read guidance and the context assembly steps; hot take builds its prompt without `ContextBuilder`.

### Architecture Impact
- None — no wiring changes.

### Migration Notes
- None.

---

## [2026-11-22] — Refuse book titles that already exist (#79)

### Summary

A book's folder name comes from its title, and `createBook()` never checked whether that folder existed. Creating or importing a book with an existing title rewrote the old book's `about.json`, copyright and dedication files, and the import then wrote its chapters over any with the same names. `createBook()` now refuses a title when a live or archived book has the same folder (in any case) or a title that differs only in case or punctuation. All four callers check the title first and offer another one: New Book (and onboarding's first book), manuscript import, series import, and pitch promotion and restore. Series import refuses the whole batch before creating the series or any volume, and also catches two volumes with the same title. "Import as a new draft of this book" comes with #88.

### Added
- `src/domain/constants.ts` — `slugifyBookTitle()` (the folder-name rule, moved from `FileSystemService.slugify`), `describeBookTitleConflict()` (one refusal message for main and renderer), `bookTitleFromPitch()` (first `# ` heading, else "Untitled Book").
- `src/domain/types.ts` — `BookTitleConflict { slug, title, archived }`, `SeriesImportTitleProblem { volumeNumber, message }`.
- `src/renderer/utils/bookTitle.ts` — `findTitleConflictMessage()`, `ipcErrorMessage()`, `PitchToBookResult`.
- `src/renderer/components/common/BookTitleModal.tsx` — Title prompt that stays open with the reason. Replaces LibraryView's inline `NewBookModal` and serves as "Choose another title" for pitches.
- `src/application/bookTitleConflict.test.ts` — Runs every caller (create, manuscript import, series import, promote, restore) against a real temp data folder for a same, case/punctuation and archived title, and checks that the whole folder is byte-identical afterwards.
- `src/renderer/utils/bookTitle.test.ts`.

### Changed
- `src/domain/interfaces.ts` — `IFileSystemService.findTitleConflict(title)`; `restorePitch(pitchSlug, title?)`; `promotePitchToBook(conversationId, title?)`; `ISeriesImportService.checkTitles(volumes)`.
- `src/infrastructure/filesystem/FileSystemService.ts` — `findTitleConflict()` scans `books/` and `books/_archived/` (folder name in any case, or `about.json` title slug). `createBook()` throws `describeBookTitleConflict()` before writing anything, then claims the folder with a non-recursive `mkdir` (`EEXIST` → same refusal). `updateBookMeta()` renames use the same check, skipping the book's own folder. `restorePitch()`/`promotePitchToBook()` accept a replacement title. `slugify()` delegates to `slugifyBookTitle()`.
- `src/application/SeriesImportService.ts` — Takes `IFileSystemService`. New `checkTitles()`: repeats of an earlier volume's slug, then `findTitleConflict()`. `commit()` throws `Volume N: …` lines before creating the series or any book.
- `src/main/index.ts` — `new SeriesImportService(manuscriptImport, series, fs)`.
- `src/main/ipc/handlers.ts` — New `books:findTitleConflict`, `import:seriesCheckTitles`. `pitches:restore` and `pitchRoom:promote` pass an optional string `title`.
- `src/preload/index.ts` — `books.findTitleConflict`, `seriesImport.checkTitles`; `pitches.restore(slug, title?)`, `pitchRoom.promote(id, title?)`.
- `src/renderer/stores/importStore.ts` — `titleConflict`: set when the preview loads and on commit (which then stays on the preview); cleared by `updateTitle`. Commit is ignored while `importing`. Errors drop the IPC prefix.
- `src/renderer/stores/seriesImportStore.ts` — `titleProblems` (by volume index) and `refreshTitleProblems()`, run on preview and after every title edit, skip and move, with a sequence counter against late answers. Commit re-checks and is ignored while `importing`.
- `src/renderer/stores/pitchRoomStore.ts` — `promoteActivePitch(title?)` returns `PitchToBookResult` and checks the title before promoting.
- `src/renderer/stores/pitchShelfStore.ts` — `restorePitch(slug, title?)` returns `PitchToBookResult` and checks the title before restoring; no longer throws.
- `src/renderer/components/Library/LibraryView.tsx` — New Book uses `BookTitleModal`; a taken title or create error keeps the modal open with the reason.
- `src/renderer/components/Onboarding/OnboardingWizard.tsx` — A taken first-book title keeps the ready step open, before onboarding is marked complete.
- `src/renderer/components/Import/ImportWizard.tsx` — Shows `titleConflict` under the Title field; Import disabled while set.
- `src/renderer/components/Import/ImportSeriesWizard.tsx`, `VolumePreviewList.tsx` — Per-volume title problems; Import disabled while an included volume has one.
- `src/renderer/components/PitchRoom/PitchRoomView.tsx`, `PitchRail.tsx` — A taken pitch title opens `BookTitleModal`, prefilled with that title.
- `src/test/novelEngineMock.ts`, `src/test/fakes.ts` — Stubs for the new bridge and interface methods.
- Tests: `FileSystemService.books.test.ts` (the test that recorded the silent reuse now asserts the refusal; `findTitleConflict`, `EEXIST` backstop, archived rename), `FileSystemService.pitches.test.ts` (restore after archive needs a new title), `SeriesImportService.test.ts`, `handlers.test.ts`, `constants.test.ts`, and the store and component tests for each caller.
- `docs/architecture/{ARCHITECTURE,DOMAIN,INFRASTRUCTURE,APPLICATION,IPC,RENDERER}.md` — Updated for the above. `INFRASTRUCTURE.md` also corrects the shelved-pitch and Pitch Room draft paths (`books/_pitches/`, `books/__pitch-room__/drafts/`).

### Fixed
- `src/infrastructure/filesystem/FileSystemService.ts` — Creating, importing, promoting or restoring a book with an existing title no longer overwrites that book (#79). Renaming onto an archived book's title is refused, so unarchiving can't collide later. Renaming a folder whose name differs from its slug only in case no longer collides with itself.

### Architecture Impact
- New dependency: SeriesImportService → IFileSystemService
- New IPC channels: `books:findTitleConflict`, `import:seriesCheckTitles`
- Changed IPC channels: `pitches:restore` and `pitchRoom:promote` take an optional `title`

### Migration Notes
- None. No schema or on-disk format change. Libraries that already hold two books whose titles differ only in case or punctuation keep working; only new books are refused.

---

## [2026-11-22] — Opening or editing a binary file no longer corrupts it (#83)

### Summary

The Explorer offered Edit on every file but Verity's drafts, images included. The editor decoded the file as UTF-8, and a save (or leaving after a change) wrote that text back, which destroyed the file. Text handling is now an allowlist: `isTextFilePath()` in the domain names the extensions the app opens as text. The Explorer preview, its Edit and History buttons and the manuscript editor apply it; any other file shows its name, type and size and is never read. As a backstop, `FileSystemService.writeFile` refuses to overwrite an existing file that isn't a known text type and whose first bytes look binary, which covers every caller of the write path. Find and replace skips non-text paths. Version history already kept only `.md` and `.json` files, so the issue's report of garbled snapshots did not reproduce; a refused write now also takes no snapshot.

### Added
- `src/test/fixtures/binaryFiles.ts` — PNG, JPEG (JFIF header) and GLB byte fixtures.
- `src/infrastructure/filesystem/FileSystemService.binary.test.ts` — Each fixture survives a read, edit and write round trip byte for byte, with both writes refused; binary detection by bytes for unlisted extensions; unlisted text files, new files and `.md` files still write; `listDirectory` sizes.

### Changed
- `src/domain/constants.ts` — `TEXT_FILE_EXTENSIONS` and `isTextFilePath()`.
- `src/domain/types.ts` — `FileEntry.size?` (bytes, files only).
- `src/infrastructure/filesystem/FileSystemService.ts` — `buildFileTree` sets `size` on file entries.
- `src/renderer/components/Files/FileBrowser.tsx` — `onFileSelect(path, entry?)` passes the clicked entry.
- `src/renderer/components/Workbench/companion/ExplorerTab.tsx` — Non-text files are not read; the preview shows name, type and size, and History and Edit are hidden.
- `src/renderer/components/Manuscript/ManuscriptView.tsx` — A non-text editor path (Explorer Edit deep link) is not read or opened in `FileEditor`, and file-change signals don't read it.
- `src/application/FindReplaceService.ts` — `apply` skips paths that fail `isTextFilePath()`.
- `src/domain/constants.test.ts`, `src/application/FindReplaceService.test.ts`, `src/main/ipc/handlers.test.ts`, `src/renderer/components/Workbench/companion/ExplorerTab.test.tsx`, `src/renderer/components/Manuscript/ManuscriptView.test.tsx`, `src/renderer/components/Files/FileBrowser.test.tsx` — Cases for the above.
- `docs/architecture/DOMAIN.md`, `docs/architecture/INFRASTRUCTURE.md`, `docs/architecture/APPLICATION.md`, `docs/architecture/IPC.md` — New constant and helper, `FileEntry.size`, the write guard, the find-and-replace skip.
- `docs/architecture/RENDERER.md` — Rows for `companion/ExplorerTab.tsx` and a `Manuscript/` section, which were missing.

### Fixed
- `src/infrastructure/filesystem/FileSystemService.ts` — `writeFile` refused nothing, so text from the editor, find and replace or any other caller could overwrite an image or model file. It now throws `Not a text file: … was left unchanged` when the existing target isn't a known text type and its first 8192 bytes hold a NUL or invalid UTF-8.

### Architecture Impact
- None — no wiring changes. `files:write` can now reject; `files:listDir` entries carry `size`.

### Migration Notes
- None

---

## [2026-11-22] — Book status, title and cover changes keep the rest of about.json (#80)

### Summary

`FileSystemService.updateBookMeta()` rebuilt `about.json` from the five `BookMeta` fields and dropped every other key. Spark writes genre, subgenre, audience and comp titles there, so a status change (for example, finishing First Draft), a rename or a new cover erased them. Ghostlight picks its reader persona from the genre, and Quill builds positioning and metadata from these fields. `updateBookMeta()` now writes the known fields over the parsed file. Other keys keep their values and their position, so the file's diff shows only the change.

### Changed
- `src/infrastructure/filesystem/FileSystemService.ts` — New private `readAboutJson(slug)` and `toBookMeta(slug, about)`, shared by `getBookMeta()` and `updateBookMeta()`. `getBookMeta()` now also throws "malformed about.json" when the file parses to something other than an object (`null`, an array, a string or a number). Before, `null` threw a `TypeError` and the others returned empty fields.
- `docs/architecture/INFRASTRUCTURE.md` — `getBookMeta` and `updateBookMeta` behavior under the filesystem module.
- `docs/architecture/DOMAIN.md` — `updateBookMeta` row says it keeps other keys.

### Fixed
- `src/infrastructure/filesystem/FileSystemService.ts` — `updateBookMeta()` spreads the parsed `about.json` before the known fields instead of writing only those fields. Unknown keys in the `partial` are still ignored.
- `src/infrastructure/filesystem/FileSystemService.books.test.ts` — Top-level and nested agent keys survive a status change, a rename and a cover change, in their original order. Known fields missing from the file get added. Non-object `about.json` is reported as malformed.

### Architecture Impact
- None — no wiring changes.

### Migration Notes
- None. Keys already dropped from a book's `about.json` don't come back; the agent that wrote them (Spark for genre and comp titles) has to write them again.
## [2026-11-22] — Repeat passes run every step and keep earlier reports (#81)

### Summary

A second Forge pass skipped "Build Task List": `MultiCallOrchestrator` treated any existing output as a finished step, so the old `project-tasks.md` was reused, the session prompts were rebuilt from it, and the archive instruction inside that step never ran. The same rule let an interrupted read resume from scratch notes about chapters that had since changed. Separately, `completeRevision()` overwrote `reader-report-v1.md` / `dev-report-v1.md` on every revision, and reverting Revision deleted both. Now a multi-call run keeps a run record and resumes only its own finished steps, and only while the book is unchanged. The app, not the agents, archives earlier plans and reports under the next free `-vN` number and never deletes them. Phase detection compares against the newest archive. Minimal fix ahead of the run log in #87.

### Added
- `src/application/archives.ts` — Versioned archive helpers: `archivePath`, `archiveVersions`, `latestArchive`, `latestPlanArchive`, `archiveGroup` (copy or move a group under one shared version; no new archive when the newest already matches), `archivePlan` (task list + session prompts, and on a move `session-handoffs/` → `session-handoffs-vN/`). Path constants `PLAN_FILES`, `SESSION_HANDOFFS_DIR`, `READER_REPORT`, `DEV_REPORT`.

### Changed
- `src/application/MultiCallOrchestrator.ts` — Run record at `source/.scratch/<agent>-run.json` (`stepsHash`, `inputsHash`, `completedSteps`). A run resumes only when the step list and a content fingerprint of the manifest's files (minus scratch, re-taken after each finished step) match; it then skips only steps the record lists. Otherwise it deletes this agent's scratch files and archives the agent's earlier output before step 1: Forge's plan moves (`archivePlan(..., 'move')`), reports are copied. Each attempt deletes its own stale scratch file first. A step whose output file existed before it ran fails unless it changes that file. The record is removed after synthesis.
- `src/application/PipelineService.ts` — `completeRevision()` copies `reader-report.md` (required; clear error if missing), `dev-report.md` and the plan to their next free version instead of overwriting `-v1`. `revertPhase('revision')` no longer deletes archives. New `ACTION_GATED` set (`revision`): such a phase is never `pending-completion`, so with archives kept it returns to `active` after a revert. Detection uses the newest archive: `revision-plan-1` = live plan pair or any plan archive; `second-read` / `second-assessment` compare with the newest report archive; `revision-plan-2` compares task list and prompts with the newest archived plan and no longer requires a prompts archive at that version. Done stubs write a `-v1` archive only when none exists. Removed `safeDelete()`.
- `src/application/RevisionQueueService.ts` — Cycle 2 is detected from any plan archive (`latestPlanArchive`), not `project-tasks-v1.md`. With an audit report, `loadPlan` refuses a live plan that matches the newest archived plan (`isArchivedPlan`, checkbox ticks ignored): that is still the first revision's plan. The error text names Forge instead of an "agent action".
- `src/domain/constants.ts` — `FORGE_MULTI_CALL_STEPS` "Build Task List" prompt: the app has already archived any earlier plan; Forge must not rename, move or delete files.
- `src/domain/interfaces.ts` — `IPipelineService.completeRevision` / `revertPhase` JSDoc describe versioned archives and the action-gated revision phase.
- `agents/FORGE.md` — "Report Archival" (agent renames to `-v1`) replaced by "Earlier Plans": the app archives plan, prompts and handoffs to `-vN` before each pipeline run and on Complete Revision; Forge never renames, moves or deletes them. Session start, both workflows, partial-input rules, red lines, directory tree and owned-files table updated.
- `agents/GHOSTLIGHT.md`, `agents/LUMEN.md`, `agents/SABLE.md` — Red line "archive the prior report yourself (e.g. `-v1`)" replaced by "never rename, move or delete reports; the app archives the previous one (`-vN`) before each pipeline run".
- `agents/prompt-history.json` — Regenerated (`npm run agent-hashes`) for the four changed prompts.
- `src/test/fakes.ts` — `makeFakeFs` gains `renameFile` (files and directories).
- `src/application/MultiCallOrchestrator.test.ts` — Forge three times (all six steps run; plans, prompts and handoffs kept as v1, v2), resume from the run's own finished step, start over after a report or chapter change, report archive on a new read, no duplicate archive, synthesis that leaves the report unchanged fails. Replaces the "skip any existing output" test.
- `src/application/PipelineService.test.ts` — Revision completed three times keeps reader/dev v1–v3 and plan v1–v2; unchanged reports add no archive; revert keeps archives and returns revision to `active`; newest-archive detection for second-read, revision-plan-1 and revision-plan-2 (including a task-list-only archive).
- `src/application/RevisionQueueService.queue.test.ts` — Updated message; new test refusing the archived first-cycle plan as the mechanical fixes plan.
- `TECHNICAL.md`, `docs/architecture/APPLICATION.md`, `docs/architecture/DOMAIN.md`, `docs/architecture/ARCHITECTURE.md` — Versioned archives, run record, detection rules, new file.

### Fixed
- `src/application/MultiCallOrchestrator.ts` — Forge's second pass skipped "Build Task List" and overwrote the earlier session prompts; interrupted reads resumed from stale scratch notes.
- `src/application/PipelineService.ts` — A second Complete Revision replaced the first archived reports; reverting Revision deleted them. Fix Planning wasn't detected when only the task list had an archive.

### Architecture Impact
- New module: `src/application/archives.ts`, used by `PipelineService`, `MultiCallOrchestrator` and `RevisionQueueService`. No DI, IPC or store changes.
- New on-disk file: `source/.scratch/<agent>-run.json` (exists only while a multi-call run is unfinished).
- Archives are now `source/<name>-vN.md` and `source/session-handoffs-vN/`, written only by the app.

### Migration Notes
- None required. Existing `-v1` archives are read as version 1; the next archive becomes v2.
- Scratch files from a run interrupted before this change have no run record, so the next run of that agent discards them and starts over.
- The Reports tab still lists only the `-v1` files; later versions show in the file tree.



## [2026-11-22] — Codex CLI provider turned off

### Summary

The Codex CLI provider is switched off until its sandbox and the user-level Codex configuration it loads get the same review as the Claude CLI. The code stays in place and is turned back on with one constant.

### Changed
- `src/domain/constants.ts` — New `CODEX_CLI_ENABLED` (false).
- `src/main/composition.ts` — Registers the Codex provider only when `CODEX_CLI_ENABLED` is true; otherwise sets `hasCodexCli` to false.
- `src/main/ipc/handlers.ts` — `settings:detectCodexCli` returns false without running `codex` while the provider is off.
- `src/main/ipc/handlers.test.ts` — Test for that.

### Architecture Impact
- `CodexCliClient` is no longer constructed at startup.

### Migration Notes
- Saved settings or agents that use a Codex model fall back to the default provider, with the existing "Selected model is unavailable" warning. The Codex entry leaves the saved provider list the next time provider settings are saved.

---

## [2026-11-22] — Self-contained agent runs, book file tools

### Summary

Agent runs no longer depend on how Claude Code is set up on the machine, as the headless build needs. The app supplies the settings, the tool list and three book file tools, so agents have the same tools on every platform and no shell.

### Added
- `src/infrastructure/claude-cli/agentRun.ts` — Per-run settings, environment and executable lookup.
- `src/infrastructure/claude-cli/bookFileTools.ts` — `move`, `trash` and word count, bound to one book.
- `src/infrastructure/claude-cli/bookToolsServer.ts` — Loopback MCP server for those tools, one per run.
- `src/infrastructure/claude-cli/agentRun.test.ts`, `bookFileTools.test.ts`, `bookToolsServer.test.ts` — Tests.

### Changed
- `src/domain/constants.ts` — `CLAUDE_CLI_AGENT_TOOLS`, `CLAUDE_CLI_BOOK_TOOLS`, more `CLAUDE_CLI_AGENT_ENV` entries. `buildClaudeCliAllowedTools()` takes `bookTools`.
- `src/infrastructure/claude-cli/ClaudeCodeClient.ts` — Passes `--tools`, `--settings`, empty setting sources, strict MCP config and `--disable-slash-commands`. A lone message starting with `/` is sent as text.
- `src/infrastructure/claude-cli/FableProbe.ts` — Same executable lookup; slash commands off.
- `src/main/index.ts` — Passes `trashDir` to the Claude client.
- `agents/PITCH-ROOM.md`, `agents/prompt-history.json` — No longer mentions Bash `mkdir`.
- `src/application/ChatService.ts`, `src/application/ContextBuilder.ts`, `src/application/context/readAuthorProfile.ts` — Comments follow the tool change.

### Removed
- `src/domain/constants.ts` — `CLAUDE_CLI_ALLOWED_BASH_COMMANDS`. Claude agents have no Bash.

### Architecture Impact
- ClaudeCodeClient starts a short-lived loopback HTTP server for each run on a book.
- New folder `{userData}/trash`. No IPC or schema changes.

### Migration Notes
- Claude agents ignore `~/.claude` settings, CLAUDE.md, skills, plugins, MCP servers and account connectors. Managed settings still apply.
- Logins that depend on `apiKeyHelper`, or on provider or proxy variables in the settings `env` block, must set them in the app's environment instead. A normal subscription login is unaffected.
- Agents rename with `mcp__book__move` and delete with `mcp__book__trash`. The Helper and Pitch Room can't rename or delete. Trash is never emptied by the app.
- Verified on Claude CLI 2.1.318 and 2.1.330 on Linux.

---

## [2026-11-22] — Groundwork for v1.0: tool scopes, working directories, sandboxed export

### Summary

Consistency work ahead of the headless build. Agents always run in the books folder with the same scopes for every file tool, series and cover paths are validated like book paths, and Pandoc runs sandboxed. Revision-queue sessions now run in their book's folder, so relative chapter paths resolve.

### Added
- `src/application/build/pandocRun.ts` — Sandbox flag, minimal environment and export date. The EPUB identifier is the book id from #125, not a new one.
- `src/application/build/zipEntries.ts` — Edits one text entry in a DOCX or EPUB.
- `src/application/build/zipEntries.test.ts` — Tests for both helpers.
- `src/application/BuildService.pandoc.test.ts` — Export tests against the bundled Pandoc; skipped where it isn't downloaded.

### Changed
- `src/domain/constants.ts` — `buildClaudeCliAllowedTools()` scopes `Grep` and `Glob` like `Read`. New `CLAUDE_CLI_AGENT_ENV`. `isSafePathSegment()` also rejects names made only of dots and spaces.
- `src/infrastructure/claude-cli/ClaudeCodeClient.ts` — Working directory defaults to the books folder and must be inside it. `@path` in prompts stays plain text; a system-prompt note tells agents to Read those files.
- `src/application/HelperService.ts` — With no active book, works in the books folder.
- `src/infrastructure/series/SeriesService.ts` — Validates slugs. The folder name is the series slug.
- `src/infrastructure/filesystem/FileSystemService.ts` — Cover replace and lookup stay inside the book, links resolved.
- `src/application/BuildService.ts`, `src/application/ManuscriptImportService.ts` — Pandoc runs with `--sandbox` and a minimal environment.

### Fixed
- `src/application/RevisionQueueService.ts` — Session calls pass `bookSlug`, so the CLI starts in the book instead of the app's working directory.

### Architecture Impact
- New application helpers under `src/application/build/`. No wiring, IPC or schema changes.

### Migration Notes
- Exports no longer fetch images from URLs or absolute paths in the manuscript; Pandoc logs a warning and leaves them out. A manuscript `css:` path now fails that format with Pandoc's error.
- A pasted `@chapters/…` reference is no longer inlined by the Claude CLI; the agent reads the file.
- The Claude CLI setting was verified on 2.1.318 and 2.1.330.

---

## [2026-11-22] — Entry-page check compares file paths; DOMPurify 3.4.18

### Summary

The packaged app recognizes its own page by URL, and the window lock and the IPC sender check both depend on it. The check compared escaped URL text, but `BrowserWindow.loadFile` and Node's `pathToFileURL` escape some characters differently. An install path with `^` or `|` fails on Electron 33, and one with `~`, `[` or `]` (for example a Windows short name like `RUNNER~1`) fails on Electron 45 (#43). In both cases the app loads and every IPC call is refused. The check now compares decoded file paths. DOMPurify moves up one patch release.

### Changed
- `package.json`, `package-lock.json` — `dompurify` 3.4.17 → 3.4.18 (exact pin). DOMPurify's fixes to the sanitizer's clobbering check and SVG allow-list.
- `docs/architecture/ARCHITECTURE.md` — DOMPurify version; entry-page check description.
- `docs/architecture/IPC.md` — Sender check compares file paths.

### Fixed
- `src/main/appUrl.ts` — `createAppUrlMatcher()` compares `fileURLToPath` results, with the drive letter's case normalized.
- `src/main/appUrl.test.ts` — Cases for both spellings of `~ [ ] ^ |`, and a Windows-only drive-letter case.

### Architecture Impact
- None — no wiring changes.

### Migration Notes
None

---

## [2026-11-21] — Release workflow ready for the first Spur release (#57)

### Summary

`release.yml` was still upstream's pipeline with the names changed. It would have blocked every release on an unsigned macOS build nobody tests, and the Playwright smoke test (#41) still looked for upstream's binary names. Now macOS is opt-in and can't block the release, the packaged app must pass the smoke test on Linux before anything is uploaded, versions are checked against Squirrel's rules, and the draft release notes explain the side-by-side install and the first-launch copy prompt. The smoke test also passes the app's own `--data-dir` flag, so a machine with a pre-rename `Novel Engine` folder no longer gets the blocking import dialog.

### Changed
- `.github/workflows/release.yml`:
  - `workflow_dispatch` takes `include_macos` (default off). The macOS job runs only when asked, has `continue-on-error`, and the `release` job requires only the Windows and Linux builds.
  - `resolve-version` rejects versions other than `1.2.3` or `1.2.3-<word>` (Squirrel uses NuGet SemVer 1, so `-rc.1` fails) and outputs `prerelease`. The GitHub release is marked as a prerelease when the version has a label.
  - Linux x64 runs `npx playwright test` under `xvfb-run` after `make` (with `kernel.apparmor_restrict_unprivileged_userns=0` for Chromium's sandbox on Ubuntu 24.04). Windows runs it report-only (`continue-on-error`) until it's proven there.
  - `actions/checkout`, `setup-node`, `upload-artifact`, `download-artifact` `@v4` → `@v5`. Workflow-level `permissions: contents: read`; only `release` gets `contents: write`.
  - Release body: side-by-side install table (program and data folders), the first-launch Copy / Use in place / Start fresh choices, the pre-migration backup, unsigned-installer warnings, shared Claude CLI login and limits. macOS removed from the download table.
- `e2e/launch.ts` — `findPackagedExecutable()` looks for `out/Novel Engine Spur-<platform>-<arch>/novel-engine-spur[.exe]` (and the Spur `.app` on macOS). Launch adds `--data-dir=<temp>` alongside `--user-data-dir`.
- `e2e/smoke.spec.ts` — Expects the window title `Novel Engine Spur`.
- `TECHNICAL.md` — New paragraph on the release workflow: version rule, required vs. optional builds, smoke test, draft output.
- `docs/architecture/ARCHITECTURE.md` — Testing section: `--data-dir`, Spur binary names, smoke test in the release workflow.

### Fixed
- `scripts/download-pandoc.js` — On Windows, zips are extracted with `System32\tar.exe` instead of `powershell Expand-Archive`. Started from PowerShell 7 (GitHub's Windows runners), Windows PowerShell 5.1 inherited `PSModulePath`, loaded PS7's Archive module and failed. It also exited 0, so the script only stopped later with "Could not find 'pandoc.exe'".
- `.github/workflows/release.yml` — Linux x64 builds on `ubuntu-24.04` instead of `ubuntu-latest` (now 26.04). The newer rpm there breaks `electron-installer-redhat`'s spec (`cp: cannot stat 'usr/*'` in `%install`).
- `e2e/launch.ts`, `e2e/smoke.spec.ts` — The smoke test from #46 still used upstream's binary names and title after the rename (#54) and couldn't find the packaged app.

### Architecture Impact
- None — no wiring changes.

### Migration Notes
- None. `package.json` stays at `0.2.0`; `scripts/ci-build.js` writes the release version into it at build time.

---

## [2026-11-20] — Snapshot the database before schema migrations (#58)

### Summary

Opening the app's database used to run schema migrations in place with no backup. That matters when Spur uses the old Novel Engine folder in place (#39) and on every Spur release that adds a migration. Now, when migrations are pending, `DatabaseService` first writes a consistent single-file copy to `{userData}/backups/novel-engine-pre-v<from>-to-v<to>-<timestamp>.db` and keeps the newest 3. If the copy fails, nothing is migrated: startup shows an error dialog and quits. The copy uses SQLite `VACUUM INTO` rather than better-sqlite3's async `db.backup()`, because `DatabaseService` opens and migrates synchronously. Like `db.backup()`, it includes pages still in another connection's WAL.

### Added
- `src/infrastructure/database/backup.ts` — `backupBeforeMigrations(db, backupDir, now?)`, `pruneMigrationBackups(dir, keep)`, `migrationBackupFileName(from, to, now)`, `MigrationBackupError`, `MIGRATION_BACKUPS_KEPT` (3). No snapshot when nothing is pending or the DB has no tables yet. A DB without `schema_version` is labelled `unversioned` in the file name.
- `src/infrastructure/database/backup.test.ts` — Snapshot on pending migrations, WAL contents included, none when up to date or empty, pruning by timestamp, abort on a failed snapshot (DB left unmigrated).

### Changed
- `src/infrastructure/database/DatabaseService.ts` — Constructor takes `options.migrationBackupDir`. When set, it snapshots before `initializeSchema`; on failure it closes the connection and rethrows. Without the option, there is no snapshot (tests, and the temp copy in `SourceDataFolder.ts`).
- `src/infrastructure/database/migrations.ts` — Added `APP_SCHEMA_VERSION` (moved from `bookHistory.ts`) and `readAppliedVersion(db)`, which reads the applied version without creating `schema_version`.
- `src/infrastructure/database/bookHistory.ts` — Re-exports `APP_SCHEMA_VERSION` from `migrations.ts`.
- `src/infrastructure/database/SourceDataFolder.ts` — `readSchemaVersion` uses `readAppliedVersion`.
- `src/infrastructure/database/index.ts` — Exports `MigrationBackupError`.
- `src/main/index.ts` — Opens the DB with `migrationBackupDir: {userData}/backups`. On `MigrationBackupError` it logs, shows `dialog.showErrorBox`, and calls `app.exit(1)`.

### Architecture Impact
- None — no new services, IPC channels or stores. New data folder `{userData}/backups/` holds pre-migration snapshots.

### Migration Notes
- None. No schema change. The first launch that runs a migration writes a snapshot to `{userData}/backups/`.

---

## [2026-11-20] — Harden renderer and agent defaults (#63)

### Summary

Tighter defaults for rendering content and running agents, ahead of the first release. All rendered markdown now goes through one helper that sanitizes the HTML with DOMPurify. The main window stays on the app's own page: `https:` links open in the system browser, and every IPC handler serves only that page. Book paths go through one helper that checks the slug and keeps the path inside the book. `shell:openExternal` and `shell:openPath` accept fewer targets. For the Claude CLI, `Read`/`Write`/`Edit` are limited to the books folder, the series folder and the author profile, the CLI loads user settings only, and WebFetch becomes a setting (Settings → Writing → Web Access, on by default). Agents can still write chapters and edit the series bible and author profile; this was checked against Claude CLI 2.1.318.

### Added
- `src/renderer/utils/markdown.ts` — `renderMarkdown()` (marked + DOMPurify) and `sanitizeHtml()`. Sets marked's options once (`gfm`, `breaks`, `async: false`).
- `src/main/appUrl.ts` — `createAppUrlMatcher()`: true only for the app's entry page (packaged: the exact `index.html` file URL; dev: the Vite server origin).
- `src/infrastructure/filesystem/bookPaths.ts` — `resolveBookPath()` and `safeSegment()`.
- `src/domain/agentToolScope.test.ts`, `src/infrastructure/filesystem/bookPaths.test.ts`, `src/infrastructure/filesystem/FileSystemService.paths.test.ts`, `src/main/appUrl.test.ts`, `src/renderer/utils/markdown.test.ts` — Tests for the above.
- `package.json` — `dompurify` 3.4.17.

### Changed
- `src/domain/constants.ts` — `CLAUDE_CLI_ALLOWED_TOOLS` replaced by `buildClaudeCliAllowedTools({ scopes, webFetch })`. Added `toClaudeCliRulePath()` (absolute paths in the CLI's `//…` rule form, Windows drive paths as `//c/…`), `isSafePathSegment()`, `CLAUDE_PROJECT_CONFIG_DIR`. `DEFAULT_SETTINGS.allowWebFetch = true`.
- `src/domain/types.ts` — `AppSettings.allowWebFetch: boolean`.
- `src/domain/interfaces.ts` — `IFileSystemService.getAbsolutePath(bookSlug, relativePath)`.
- `src/infrastructure/claude-cli/ClaudeCodeClient.ts` — Builds `--allowedTools` per spawn from the books dir plus `options.extraToolScopes`; WebFetch only when `options.loadSettings()` says `allowWebFetch`, with a prompt note when it's off. Adds `--setting-sources user`. Writes the system prompt file in a private `mkdtemp` directory (0700, file 0600) and removes the directory after exit. Refuses a `bookSlug` that isn't one folder name.
- `src/infrastructure/filesystem/FileSystemService.ts` — Book-relative paths go through `resolveBookPath()`; pitch slugs and draft IDs through `safeSegment()`. `getCoverImageAbsolutePath()` returns null for a cover outside the book. `unarchiveBook()` removes the book's `.claude/` folder. Added `getAbsolutePath()`.
- `src/infrastructure/filesystem/index.ts` — Exports `resolveBookPath`.
- `src/application/DataFolderImportService.ts` — Drops a `.claude/` folder from each staged book.
- `src/main/index.ts` — Main window gets `sandbox: true`, `will-navigate`/`will-redirect` handlers and a deny-all `setWindowOpenHandler` (`https:` URLs go to the system browser). `novel-asset://cover` resolves through `resolveBookPath()`. `ClaudeCodeClient` gets the series folder and author profile as extra scopes and the settings loader. Passes `isAppUrl` to `registerIpcHandlers`.
- `src/main/ipc/handlers.ts` — All channels register through `handle()`, which checks `event.senderFrame.url` with `isAppUrl`. `shell:openExternal` accepts `https:`/`mailto:` only. `shell:openPath` accepts the books folder and files saved through the export save dialogs this session. `books:getAbsolutePath` and `build:exportZip` use `fs.getAbsolutePath()`.
- `index.html` — CSP adds `form-action 'none'; base-uri 'none'; object-src 'none'`.
- `src/renderer/components/Chat/{MessageBubble,ChatModal,ThinkingBlock,StreamingMessage}.tsx`, `src/renderer/components/Files/FileEditor.tsx`, `src/renderer/components/PitchRoom/PitchRoomView.tsx`, `src/renderer/components/RevisionQueue/RevisionSessionPanel.tsx`, `src/renderer/components/Sidebar/PitchPreviewModal.tsx`, `src/renderer/components/common/ProseViewer.tsx` — Render through `renderMarkdown()`/`sanitizeHtml()`; per-component `marked.setOptions` removed.
- `src/renderer/components/Settings/SettingsView.tsx` — Author profile renders through `renderMarkdown()`. New `WebAccessSection` (Writing tab) toggles `allowWebFetch`.
- `src/main/ipc/handlers.test.ts`, `src/infrastructure/claude-cli/ClaudeCodeClient.test.ts`, `src/application/DataFolderImportService.test.ts`, `src/test/novelEngineMock.ts` — Tests for the sender check, shell limits, tool scopes, WebFetch switch, temp directory, slug check and `.claude/` removal.
- `docs/architecture/{ARCHITECTURE,DOMAIN,INFRASTRUCTURE,APPLICATION,IPC,RENDERER}.md` — Updated for the above.

### Architecture Impact
- New dependency: `dompurify` (renderer).
- `registerIpcHandlers` takes `paths.isAppUrl`; every invoke channel checks its sender.
- `ClaudeCodeClient` constructor takes an optional third `options` argument (`extraToolScopes`, `loadSettings`).
- New setting: `AppSettings.allowWebFetch` (default `true`; merged from defaults for existing settings files).
- No new IPC channels, stores or schema changes.

### Migration Notes
- None for data. Existing settings files pick up `allowWebFetch: true` from the defaults.
- Agents can no longer read or write files outside `books/`, `series/` and `author-profile.md` in the data folder. Prompts that pointed agents elsewhere will get a permission error.
- The CLI no longer loads `.claude/` settings or hooks from a book folder.
- `shell:openPath` refuses paths outside the books folder unless they were saved through an export dialog in the same session.
## [2026-11-20] — Move dev, CI and release to Node 22 (#40)

### Summary

Node 20 has been end-of-life since 2026-04. Dev, CI and release builds now use Node 22. This changes only the Node that installs, tests and packages the app. The shipped app still runs on the Node built into Electron 33 (20.18). Node 22 is also a prerequisite for the later better-sqlite3 13 (#42) and Electron 45 (#43) upgrades. Lint and all unit tests pass on Node 22.23.5 with the existing dependencies, so no dependency versions changed.

### Added
- `.nvmrc` — Pins Node `22` for nvm and fnm.

### Changed
- `.github/workflows/ci.yml` — `node-version` `'20'` → `'22'`.
- `.github/workflows/release.yml` — `NODE_VERSION` `'20'` → `'22'`.
- `package.json`, `package-lock.json` — Added `"engines": { "node": ">=22.12" }`. This is the minimum that Electron 45's npm package declares.
- `README.md` — The Node prerequisite for building from source goes from 18+ (stale) to 22.12+.
- `CLAUDE.md` — The Verify section says dev, CI and releases use Node 22. Dropped the note telling readers to ignore FORGE-CONFIG's Node 22.

### Architecture Impact
- None — no wiring changes.

### Migration Notes
- Contributors need Node 22.12 or later. `npm` only warns on an older Node, because `engine-strict` is not set.

---

## [2026-11-14] — Rename to Novel Engine Spur, data folder selection, bundled prompt sync (#39)

### Summary

The fork is renamed **Novel Engine Spur**. Upstream and the fork shared the product name, so they shared `%APPDATA%\Novel Engine`, and a fork install would have migrated upstream's live database and probably replaced the upstream program (same Squirrel ID). Spur now has its own display name, default data folder (`{appData}/Novel Engine Spur`), executable, macOS bundle ID, Squirrel ID, deb/rpm package and installer file names, so both apps install side by side. Code identifiers and on-disk names (`window.novelEngine`, `novel-engine.db`, `novel-asset://`, `novel-engine:*` localStorage keys) keep the original name so data folders stay compatible. On first launch, if the pre-rename `Novel Engine` folder holds data, Spur offers once to copy it in, use it in place, or start fresh. The data folder can also be chosen in Settings: a pointer file in the default folder records the choice, and `--data-dir=` or `NOVEL_ENGINE_DATA_DIR` override it for one run. The app redirects Electron's `userData` before `whenReady`, so the DB, books, agents, settings and series move together with no service changes. Separately, `ensureAgents` no longer copies with `COPYFILE_EXCL` only. It now updates prompts the user hasn't edited when the bundled version changes (the #30 `VERITY-LEDGER.md` fix never reached existing installs) and reports edited ones in Settings.

### Added
- `src/main/dataLocation.ts` — `resolveDataDir()` (flag › env › pointer › default, with usability checks), `readPointer()`/`writePointer()` (atomic) for `data-location.json`, `classifyFolder()` (ignores Chromium profile entries), `checkUsable()`, `LEGACY_DATA_FOLDER_NAME`, `needsLegacyImport()`, `copyAppData()` (skips Chromium profile entries, `Singleton*` and the pointer; never overwrites; removes partial copies on failure).
- `src/main/dataFolderDialogs.ts` — `runStartupDataFolderChecks()` (unusable folder; first-launch legacy import: copy / use in place / start fresh), `chooseDataFolder()`, `resetDataFolder()`, `relaunch()`.
- `scripts/agent-hashes.js` and npm script `agent-hashes` — Writes `agents/prompt-history.json` with SHA-256 hashes (CRLF→LF) of every bundled prompt version from git history plus the working tree.
- `agents/prompt-history.json` — Generated history of past prompt versions. Bundled with `extraResource: ['./agents']`.
- `src/main/dataLocation.test.ts`, `src/main/dataFolderDialogs.test.ts` — Resolution priority, pointer I/O, folder classification, legacy detection and copy, startup dialog flows.

### Changed
- `package.json`, `package-lock.json` — `name` `novel-engine-spur`, `productName` `Novel Engine Spur` (sets the default data folder). `author` is now the fork maintainer (name only); deb/rpm Maintainer fields derive from it. Added the `agent-hashes` script.
- `vite.renderer.config.ts`, `vitest.config.ts` — Define `__APP_VERSION__` from `package.json` `version` for the renderer.
- `forge.config.ts` — Packager `name` `Novel Engine Spur`, `executableName` `novel-engine-spur`, `appBundleId` `io.github.foozinator.novel-engine-spur`. Squirrel `name` `NovelEngineSpur`. Deb/rpm `name` `novel-engine-spur`, `productName` `Novel Engine Spur`, deb `mimeType` `application/x-novel-engine-spur`.
- `scripts/ci-build.js`, `.github/workflows/release.yml` — Artifacts are `Novel-Engine-Spur-{version}-{platform}-{arch}.{ext}`. The release is titled `Novel Engine Spur {tag}`.
- `index.html`, `src/renderer/components/Layout/TitleBar.tsx`, `src/renderer/components/Onboarding/OnboardingWizard.tsx`, `src/renderer/components/Helper/HelperPanel.tsx`, `src/renderer/components/Helper/HelperMessageList.tsx`, `src/renderer/components/Chat/ChatModal.tsx`, `src/renderer/components/Settings/ProviderSection.tsx` — Product name in UI copy.
- `src/renderer/components/Settings/SettingsView.tsx` — Profile tab gains `DataFolderSection` and `AgentPromptsSection`. About shows `APP_NAME` and the real version (`__APP_VERSION__`; was hard-coded `v0.1.0`), credits upstream, and links to the fork (was the nonexistent `github.com/novel-engine/novel-engine`) and the original project. Product name in UI copy.
- `src/domain/constants.ts` — Added `APP_NAME`, `APP_REPO_URL` and `UPSTREAM_REPO_URL`.
- `src/domain/types.ts` — Added `DataFolderSource`, `DataFolderKind`, `DataFolderInfo`, `PromptSyncResult` and `PromptSyncStatus`.
- `src/application/PipelineService.ts`, `src/infrastructure/codex-cli/CodexCliClient.ts` — Product name in agent-facing text (manual phase advancement note, Codex system instruction).
- `agents/HELPER.md` — Product name. Bug reports go to the fork's issues instead of the frozen upstream repo.
- `src/main/bootstrap.ts` — `ensureAgents()` returns `PromptSyncResult`. It keeps `custom-agents/.bundled-manifest.json` (filename → installed hash), replaces unedited prompts when the bundled version changes, and leaves edited ones alone. Pre-manifest installs are matched against `prompt-history.json`. Added `hashPrompt()`, `PROMPT_MANIFEST` and `PROMPT_HISTORY`.
- `src/main/index.ts` — Resolves the data folder at module top level and calls `app.setPath('userData', …)`. Computes the legacy folder (`{appData}/Novel Engine`). Runs the startup data-folder checks before bootstrap. Passes `dataFolder` and `promptSync` to the IPC handlers.
- `src/main/ipc/handlers.ts` — New channels `agents:promptSync`, `dataFolder:get`, `dataFolder:change` and `dataFolder:reset`. `paths` gains `dataFolder` and `promptSync`.
- `src/preload/index.ts` — `agents.promptSync()` and a new `dataFolder` namespace (`get`, `change`, `reset`).
- `src/test/mocks/electron.ts` — Mocks `app.relaunch`, `app.exit` and `dialog.showMessageBox`.
- `src/test/novelEngineMock.ts`, `src/main/bootstrap.test.ts`, `src/main/ipc/handlers.test.ts`, `src/preload/index.test.ts`, `src/renderer/components/Settings/SettingsView.test.tsx`, `src/renderer/App.test.tsx`, `src/renderer/components/Onboarding/OnboardingWizard.test.tsx`, `src/renderer/components/Helper/HelperPanel.test.tsx`, `src/renderer/components/Helper/HelperMessageList.test.tsx`, `src/infrastructure/pandoc/pandoc.test.ts` — New bridge methods, prompt-sync table cases, a history-completeness check, channel and UI tests, and renamed strings.
- `README.md`, `TECHNICAL.md`, `docs/USER_GUIDE.md` — Spur branding with upstream credit; fork release, clone and issue links (the upstream author's email removed from contact text); data folder, legacy import and prompt updates documented.
- `CLAUDE.md`, `AGENTS.MD`, `FORGE-CONFIG.md`, `CHANGELOG.md` header — Product name; `CLAUDE.md` records the naming rules.
- `docs/architecture/ARCHITECTURE.md`, `docs/architecture/IPC.md`, `docs/architecture/DOMAIN.md`, `docs/architecture/RENDERER.md` — Product identity, data folder convention, new files, channels, types, constants and UI.

### Architecture Impact
- New IPC channels: `agents:promptSync`, `dataFolder:get`, `dataFolder:change`, `dataFolder:reset`
- New preload namespace: `dataFolder`
- `registerIpcHandlers` `paths` gains `dataFolder: DataFolderInfo` and `promptSync: PromptSyncResult`
- `userData` defaults to `{appData}/Novel Engine Spur` and may be redirected. Chromium `sessionData` (renderer localStorage) follows it.

### Migration Notes
- **New default data folder.** Spur no longer reads `{appData}/Novel Engine` automatically. On first launch with data only there, a one-time dialog offers Copy (recommended; the original folder is untouched), Use in place (pointer to the old folder; shares DB and prompts with any upstream install) or Start fresh. Every answer writes `data-location.json` in Spur's folder.
- **New install identity.** On Windows, Spur installs as `NovelEngineSpur` and no longer replaces an upstream `NovelEngine` install. Shortcuts, Start menu entries and the Linux package are new; an earlier fork build installed under the old IDs must be uninstalled separately.
- On the first launch after upgrading, prompts in `custom-agents/` that match any past bundled version are replaced with the current one. Files that match no known version are treated as edited, left in place, and listed in Settings. `custom-agents/.bundled-manifest.json` is created.
- No DB schema change.
- After editing anything under `agents/`, run `npm run agent-hashes`. A test fails otherwise.

---

## [2026-11-14] — Import books from another Novel Engine data folder (#37)

### Summary

The import menu has a third choice, "From another Novel Engine folder…". It lists the books in another data folder, such as an old install, a copy from another machine, or a restore. Each book shows its word count, chats and history size. The chosen books are copied with their chats, token usage, version history and word-count snapshots. The source is never written: its `novel-engine.db` and `-wal` are copied to a temp dir, and only the copy is opened and migrated. Each book is staged as its folder plus `.novel-engine/history.sqlite`, which is the per-book snapshot from the spike #36 design. Installing a book merges the snapshot into this DB in one transaction and then moves the folder into `books/`. If any step fails, neither rows nor a folder are left behind. A clash with a live or archived folder, or with leftover DB rows under that slug, is resolved by renaming the import or skipping it. A book whose conversations already exist here is treated as already imported. Series that include imported books can be copied, with renamed volumes rewritten. The author profile is copied only over an empty or template profile. `custom-agents/` and `settings.json` are never copied.

### Added
- `src/infrastructure/database/bookHistory.ts` — Per-book history snapshot functions:
  - `exportBookHistory` (ATTACH plus CREATE TABLE AS SELECT; covers conversations, messages, token_usage, file_versions, word_count_snapshots and schema_version).
  - `importBookHistory`: one-transaction merge. It copies columns by name, keeps TEXT ids, reassigns integer ids, pins `book_slug`, and refuses a snapshot from a newer schema.
  - `revertBookHistoryImport`, `findExistingConversationIds`, `listConversationIds`, `getBookHistoryStats`, `getSchemaVersion`, `APP_SCHEMA_VERSION`.
- `src/infrastructure/database/SourceDataFolder.ts` — `makeSourceDataFolderOpener(ownUserDataPath, tmpRoot)`:
  - Validates the folder and refuses this app's own data folder.
  - Copies the source DB and its `-wal` to a temp dir, then reads the pre-migration schema version.
  - Opens and migrates the copy only.
- `src/application/DataFolderImportService.ts` — Implements `IDataFolderImportService`:
  - `preview()` lists source books and flags clashes and earlier imports.
  - `commit()` stages and installs each book, then copies series and the author profile.
- `src/renderer/stores/dataFolderImportStore.ts` — Wizard state: steps, per-book choices (import/rename/skip), series and author-profile toggles.
- `src/renderer/components/Import/DataFolderImportWizard.tsx` — Book list with sizes, inline rename for clashes, result summary with warnings.
- Tests:
  - `src/infrastructure/database/bookHistory.test.ts`
  - `src/infrastructure/database/SourceDataFolder.test.ts` (a live WAL source stays byte-for-byte unchanged; a v0 source migrates on the copy)
  - `src/application/DataFolderImportService.test.ts`
  - `src/renderer/stores/dataFolderImportStore.test.ts`
  - `src/renderer/components/Import/DataFolderImportWizard.test.tsx`

### Changed
- `src/domain/types.ts` — Added `DataFolderBookSummary`, `DataFolderPreview`, `DataFolderBookAction`, `DataFolderImportConfig`, `DataFolderImportResult`, `BookHistoryCounts`, `BookHistoryImportReceipt`.
- `src/domain/interfaces.ts`:
  - `IDatabaseService` gained `exportBookHistory`, `importBookHistory`, `revertBookHistoryImport`, `findExistingConversationIds`, `listConversationIds`, `getBookHistoryStats`, `getSchemaVersion`.
  - Added `ISourceDataFolder`, `OpenSourceDataFolder`, `IDataFolderImportService`.
- `src/domain/constants.ts` — Added `BOOK_HISTORY_DIR` (`.novel-engine`) and `BOOK_HISTORY_FILE` (`history.sqlite`).
- `src/infrastructure/database/DatabaseService.ts` — Delegates the new history methods to `bookHistory.ts`.
- `src/infrastructure/database/index.ts` — Exports `makeSourceDataFolderOpener`.
- `src/main/bootstrap.ts` — Exports `AUTHOR_PROFILE_TEMPLATE`.
- `src/main/index.ts` — Constructs `DataFolderImportService` (tmp root `os.tmpdir()`) and passes it to `registerIpcHandlers`.
- `src/main/ipc/handlers.ts` — Added the `import:selectDataFolder`, `import:dataFolderPreview` and `import:dataFolderCommit` handlers.
- `src/preload/index.ts` — Added the `dataFolderImport` namespace: `selectFolder`, `preview`, `commit`.
- `src/test/novelEngineMock.ts`, `src/preload/index.test.ts` — Cover the new namespace.
- `src/renderer/components/Sidebar/ImportChoiceModal.tsx` (+ test) — Third card and `onImportFromDataFolder` prop.
- `src/renderer/components/Library/LibraryView.tsx` — Wires the card to `useDataFolderImportStore.startImport`.
- `src/renderer/components/Layout/AppLayout.tsx` — Mounts `DataFolderImportWizard` in `GlobalBookModals`.

### Architecture Impact
- New service: `DataFolderImportService` → `IDatabaseService`, `ISeriesService`, `OpenSourceDataFolder` (infra `makeSourceDataFolderOpener`).
- New IPC channels: `import:selectDataFolder`, `import:dataFolderPreview`, `import:dataFolderCommit`.
- New preload namespace: `window.novelEngine.dataFolderImport`.
- New Zustand store: `dataFolderImportStore`.
- Per-book history snapshot format (`<book>/.novel-engine/history.sqlite`). It exists only in staging today; #36 archive/backup zips are meant to reuse it.

### Migration Notes
- None. No schema change. A temporary `books/_importing-<slug>` folder exists only while a book is being installed. `listBooks` skips it because of the `_` prefix.

---

## [2026-11-14] — Untrack accidentally committed `notes` and `devtools` symlinks

### Summary

Commit ef54cf9 (#35) committed two worktree symlinks, `notes` and `devtools`, that point at the main checkout. Both folders are personal and untracked. The local exclude patterns (`notes/`, `devtools/`) match only directories, so they missed the symlinks. When main was pulled into the root checkout, git replaced the real (ignored) folders with self-referencing symlinks and deleted their contents. This entry removes both paths from the index. Those folders hold only untracked personal tooling, so no tracked file changes.

### Removed
- `notes` — symlink committed by mistake; local working notes only
- `devtools` — symlink committed by mistake; local dev tooling only

### Architecture Impact
- None — no wiring changes

### Migration Notes
- Local clones: change the `.git/info/exclude` entries `notes/` and `devtools/` to `/notes` and `/devtools`. The trailing-slash form matches only directories, so worktree symlinks get staged by `git add -A`.
- A checkout that pulled ef54cf9 or later has self-referencing `notes`/`devtools` symlinks where its folders used to be. After pulling this fix, delete the symlinks and restore the folders from a backup.

---

## [2026-11-14] — Phase starter card on a fresh workbench phase (#6)

### Summary

Opening a phase in the workbench used to show an empty chat (or "No conversation for this phase yet") with the starting prompts hidden in the small "Quick actions ▾" chip. A fresh phase now shows a card where the conversation goes. It has the phase label, agent and role, the phase description, and curated "Common starting points" buttons. A button fills and focuses the chat input exactly as the Quick actions menu does. If the phase has no conversation yet, it creates one first. The card disappears once the first message is sent. The Quick actions chip stays for mid-conversation steps and saved prompts.

### Added
- `src/renderer/components/Workbench/PhaseStarterCard.tsx` — The card. Props: `phase`, `starters`, `onPick(prompt)`, optional `onStartBlank`, `disabled`.
- `src/renderer/components/Workbench/PhaseStarterCard.test.tsx` — Description and buttons render, pick passes the full prompt, blank-start option, disabled state.

### Changed
- `src/domain/constants.ts` — Added `PHASE_STARTER_ACTIONS` (phase → quick-action labels) and `getPhaseStarterActions(phaseId, agent)`, which resolves labels against `AGENT_QUICK_ACTIONS` and falls back to the agent's full list.
- `src/renderer/components/Chat/ChatInput.tsx` — New optional `prefill: { text, nonce }` prop. Each new nonce runs the existing quick-action handler (set value, focus).
- `src/renderer/components/Workbench/ChatPane.tsx` — Shows `PhaseStarterCard` instead of the empty `MessageList`, and instead of the "No conversation for this phase yet" block (its "Start with X" button becomes "Start a blank conversation"). Not shown on read-only phases, ad-hoc conversations or while streaming. Prefill resets on phase change. Conversation creation from a pick is guarded against double clicks.
- `src/domain/constants.test.ts` — Every `PHASE_STARTER_ACTIONS` label must exist in its phase agent's quick actions; resolver order, fallback and non-creative agents.
- `src/renderer/components/Chat/ChatInput.test.tsx` — Prefill applies, focuses, and re-applies on a new nonce.
- `src/renderer/components/Workbench/ChatPane.test.tsx` — Card visibility rules, pick fills the input, pick with no conversation creates one first; empty-state test uses the new button label.
- `docs/architecture/DOMAIN.md`, `docs/architecture/RENDERER.md` — New constant and helper; new Workbench/ component table.

### Architecture Impact
- None — no wiring changes. No new IPC channels or stores.

### Migration Notes
- None
## [2026-11-14] — Reading font selection (#35)

### Summary

Completes #35. The earlier entry today added prose font size and chapter line numbers, and theme selection already existed. Typeset prose views (Chapter, Sources, Reports and Explorer tabs, and the Manuscript reader) now use a reading font chosen in Settings → Appearance → Reading. The presets are Fraunces (default), Classic serif (Georgia, falling back to the system serif), Sans (Inter) and Monospace (JetBrains Mono). Fraunces, Inter and JetBrains Mono are already bundled, so no new packages. "Custom" takes the name of any installed font. The name is sanitised, and Fraunces stays in the stack as the fallback. A preview line shows the choice. Interface fonts are unchanged.

### Changed
- `src/domain/types.ts` — Added `ProseFontId`. `AppSettings` gains `proseFont: ProseFontId` and `proseFontCustom: string`.
- `src/domain/constants.ts` — `DEFAULT_SETTINGS` gets `proseFont: 'fraunces'` and `proseFontCustom: ''`. Added `PROSE_FONTS`, `sanitizeFontFamilyName()` and `resolveProseFontStack()`.
- `src/renderer/components/common/ProseViewer.tsx` — Inline `fontFamily` from `resolveProseFontStack(settings.proseFont, settings.proseFontCustom)`. Raw (monospace) mode is unchanged.
- `src/renderer/components/Settings/SettingsView.tsx` — `ReadingSection`: "Reading font" select, a custom-name input (saved on blur or Enter, not per keystroke) and a preview line.
- `src/domain/constants.test.ts`, `src/renderer/components/common/ProseViewer.test.tsx`, `src/renderer/components/Settings/SettingsView.test.tsx` — Font helper, rendering and settings UI tests.
- `src/test/novelEngineMock.ts` — `makeAppSettings` includes the two new fields.
- `docs/architecture/DOMAIN.md`, `docs/architecture/RENDERER.md` — New type, fields, constants and UI.

### Architecture Impact
- None — no wiring changes. The new fields ride `settings:update`.

### Migration Notes
- None. Missing fields are filled from `DEFAULT_SETTINGS` on load.

---

## [2026-11-14] — Reading font size (Ctrl+wheel) and chapter line numbers (#35)

### Summary

Typeset prose views (Chapter, Sources, Reports and Explorer tabs, and the Manuscript reader) had a fixed 16.5 px font. The size is now a setting, `proseFontSize`. Ctrl/Cmd + mouse wheel, Ctrl/Cmd + `=`/`-` step it by 1 px. Ctrl/Cmd + `0` resets it. Settings → Appearance → Reading has the same controls. Headings and code scale with it. A new `showChapterLineNumbers` setting (off by default) shows each block's `draft.md` source line in a left gutter. It applies in the Chapter tab and the Manuscript single-chapter reader, and the numbers match what an agent's Read tool shows. This covers the two priority items of #35. Font family selection is not done; theme already existed.

### Added
- `src/renderer/hooks/useProseZoom.ts` — Window-level non-passive `wheel` and `keydown` listeners. Updates `settingsStore` at once and persists via `settings.update` debounced 400 ms, so one wheel spin is one write. Mounted in `App.tsx`.
- `src/renderer/hooks/useProseZoom.test.tsx` — Wheel up/down, no-Ctrl passthrough, key steps and reset, clamp, debounced single persist.

### Changed
- `src/domain/types.ts` — `AppSettings` gains `proseFontSize: number` and `showChapterLineNumbers: boolean`.
- `src/domain/constants.ts` — `DEFAULT_SETTINGS` gets `proseFontSize: 16.5` and `showChapterLineNumbers: false`. Added `PROSE_FONT_SIZE_DEFAULT` / `_MIN` (12) / `_MAX` (28) / `_STEP` (1) and `clampProseFontSize()`.
- `src/renderer/components/common/ProseViewer.tsx` — Font size comes from settings (inline style plus `--ne-prose-size`). Heading, code and table sizes are now em-relative (same px at the 16.5 default). Raw mode scales at 12.5/16.5. New `lineNumbers` prop. New exported `renderWithLineNumbers()` renders each top-level marked token separately and tags its opening tag with `data-line`. It locates each token in the source with `indexOf`, because marked drops link-definition tokens. CRLF is normalised.
- `src/renderer/styles/globals.css` — `.ne-prose-lines` gutter: `[data-line]::before` shows the number in the left padding, in mono, faint ink, not selectable.
- `src/renderer/components/Workbench/companion/ChapterTab.tsx`, `src/renderer/components/Manuscript/ManuscriptView.tsx` (chapter scope only) — Pass `lineNumbers` from `showChapterLineNumbers`.
- `src/renderer/components/Settings/SettingsView.tsx` — New `ReadingSection` after Appearance: A−/A+/Reset font size stepper and a line-number checkbox.
- `src/renderer/App.tsx` — Mounts `useProseZoom()`.
- `src/renderer/components/common/ProseViewer.test.tsx` — Font size from settings and line-number tests, including a parity check against plain `marked.parse` output.
- `src/test/novelEngineMock.ts` — `makeAppSettings` includes the two new fields.
- `docs/architecture/DOMAIN.md`, `docs/architecture/RENDERER.md`, `docs/architecture/ARCHITECTURE.md` — New fields, constants, hook and settings section.

### Architecture Impact
- None — no wiring changes. No new IPC channels or stores; the new fields ride `settings:update`.

### Migration Notes
- None. `SettingsService` merges `DEFAULT_SETTINGS` under stored settings, so existing `settings.json` files pick up the defaults.

---

## [2026-11-14] — Cost estimates count prompt-cache tokens and use the CLI's own cost (#15)

### Summary

Token counts and cost estimates read far too low because NE recorded only `usage.input_tokens` from the Claude CLI result event. That field excludes prompt-cache reads and writes, which make up nearly all the input on a Claude Code run. NE now records cache-read and cache-write tokens, and stores the CLI's own cost for each run. `total_cost_usd` is cumulative across a `--resume`d CLI session, so the per-run cost comes from `model_usage_since_last_result[*].costUSD`. Statistics use the reported cost where there is one, and estimate the rest from `MODEL_PRICING` with cache multipliers. Separately, attempts that ran out of turns were recorded as zero usage. The CLI's `error_max_turns` result now carries its usage, and `AutoTurnResumer` adds it to the merged total.

### Added
- `src/application/streamUsage.ts` — `EMPTY_STREAM_USAGE`, `addStreamUsage()` (sums usage, keeps cost only while every part is priced), `pickStreamUsage()` (copies usage fields for recording).
- `src/application/streamUsage.test.ts` — Tests for the helpers.

### Changed
- `src/domain/types.ts` — New `StreamUsage` type. `done` is now `StreamUsage & { filesTouched, isMaxTurns?, model? }`; `error` gains `usage?: StreamUsage`. `UsageRecord` gains `cacheReadTokens`, `cacheWriteTokens`, `costUsd: number | null`. New `NewUsageRecord` input type. `UsageSummary` gains `totalCacheReadTokens`/`totalCacheWriteTokens`. `UsageCostBasisRow` now carries `reportedCostUsd` plus `unreported*` token counts. `BookStatistics.totalTokens` gains `cacheRead`/`cacheWrite`.
- `src/domain/interfaces.ts` — `IDatabaseService.recordUsage` and `IUsageService.recordUsage` take `NewUsageRecord`.
- `src/domain/constants.ts` — Added `CACHE_READ_PRICE_MULTIPLIER` (0.1) and `CACHE_WRITE_PRICE_MULTIPLIER` (1.25).
- `src/infrastructure/claude-cli/ClaudeCodeClient.ts` — `extractResultUsage()` reads cache tokens and cost from the result event. Exported `extractRunCostUsd()` uses the per-run cost and falls back to `total_cost_usd` only on runs without `--resume`. A max-turns `error` now carries `usage`.
- `src/infrastructure/claude-cli/StreamSessionTracker.ts` — `markResumedRun()` / `isResumedRun()`.
- `src/infrastructure/database/migrations.ts` — Optional `Migration.apply(db)`; v4 adds `token_usage.cache_read_tokens`, `cache_write_tokens`, `cost_usd`, each only if missing.
- `src/infrastructure/database/DatabaseService.ts` — Inserts and reads the new columns. Summary totals include cache tokens. The cost basis sums `cost_usd` and counts tokens only from unpriced rows.
- `src/application/AutoTurnResumer.ts` — Accumulates full `StreamUsage` across attempts, including max-turns attempts.
- `src/application/StreamManager.ts`, `src/application/AuditService.ts` — Record usage via `pickStreamUsage(event)`.
- `src/application/UsageService.ts` — Takes `NewUsageRecord`; doc comment no longer claims NE does no costing.
- `src/application/StatisticsService.ts` — Cost = reported cost + estimate for unpriced rows (cache reads/writes at their multipliers). `totalTokens` includes cache counts.
- `src/renderer/components/Statistics/StatisticsView.tsx` — Total Tokens card includes cached tokens and shows a "cached" figure.
- Tests: `ClaudeCodeClient.test.ts`, `AutoTurnResumer.test.ts`, `StreamManager.test.ts`, `StatisticsService.test.ts`, `DatabaseService.usage.test.ts`, `migrations.test.ts`, plus fixture updates in `src/test/` and exact-shape expectations elsewhere.

### Fixed
- `src/infrastructure/claude-cli/ClaudeCodeClient.ts` — Cache tokens were dropped; cost estimates for Claude CLI calls left out most input.
- `src/application/AutoTurnResumer.ts` — Usage from attempts that hit max turns was lost (counted as zero).

### Architecture Impact
- Schema change: `token_usage` gains `cache_read_tokens INTEGER NOT NULL DEFAULT 0`, `cache_write_tokens INTEGER NOT NULL DEFAULT 0`, `cost_usd REAL` (migration v4).
- New application module: `streamUsage.ts` (pure helpers, no dependencies).
- No new IPC channels, stores or DI wiring.

### Migration Notes
- Migration v4 runs on launch: `ALTER TABLE token_usage ADD COLUMN cache_read_tokens INTEGER NOT NULL DEFAULT 0; ALTER TABLE token_usage ADD COLUMN cache_write_tokens INTEGER NOT NULL DEFAULT 0; ALTER TABLE token_usage ADD COLUMN cost_usd REAL;` Each column is added only if missing. Existing rows keep 0 cache tokens and NULL cost, so their estimates stay as low as before. Upstream builds ignore the new columns (their INSERT names its columns).

---

## [2026-11-14] — Playwright smoke test for the packaged Electron app (#41)

### Summary

The repo had no end-to-end tests. `npm run test:e2e` now packages the app and runs a Playwright smoke test against the packaged binary. The test checks that the app starts on a temp data folder (it asserts `app.getPath('userData')`), opens the SQLite DB, and renders the library. It then creates a book through the New Book modal, writes a chapter and a version snapshot through the preload bridge, reads both back, and opens the chapter in the Chapter companion tab. Model CLIs are stubbed and the environment is reduced to an allow-list, so the test never calls a model. It is the baseline for the Electron upgrade (#43) and passes on Electron 33.4.0. Not wired into CI yet.

### Added
- `playwright.config.ts` — Playwright config: `e2e/` test dir, one worker, 90 s timeout, traces kept on failure, output in `test-results/e2e`.
- `e2e/launch.ts` — `launchApp()` and `findPackagedExecutable()`. Launches `out/Novel Engine-<platform>-<arch>/` with a fresh temp `--user-data-dir`, seeded `settings.json` (onboarding done, tours done, CLI update reminder off), stub `claude`/`codex`/`ollama` commands on PATH, and a stub login SHELL for `fixShellPath()`. Cleans up the temp folder.
- `e2e/smoke.spec.ts` — The smoke test.

### Changed
- `package.json` — Added `@playwright/test` ~1.64.0 (devDependency) and the `pretest:e2e` (`electron-forge package`) and `test:e2e` (`playwright test`) scripts.
- `tsconfig.json` — `include` adds `e2e/**/*` and `playwright.config.ts`, so `npm run lint` type-checks the e2e code.
- `.gitignore` — Ignores `test-results/` and `playwright-report/`.
- `docs/architecture/ARCHITECTURE.md` — Added a Testing section and test rows in the Technology Stack table.

### Architecture Impact
- None — no wiring changes. Test-only code outside `src/`; Vitest still collects only `src/**`.

### Migration Notes
- None. `npm run test:e2e` needs `resources/pandoc` (`npm run download-pandoc`) because packaging bundles it.

---

## [2026-11-12] — Revision Queue panel resizes horizontally (#12)

### Summary

The expanded Revision Queue panel was fixed at `w-[600px] max-w-[50vw]`. With a session open, the 208 px session list left the conversation about 390 px wide, while the main chat area behind it sat unused. The panel now has a drag handle on its left edge. It reuses the existing `useResizeHandle` hook and `ResizeHandle` component that `PipelineSpine` uses. Width ranges from 480 px to the viewport minus 32 px, defaults to 600 px, persists in renderer localStorage, and resets on double-click. All extra width goes to `RevisionSessionPanel`; the session list stays `w-52`.

### Changed
- `src/renderer/components/RevisionQueue/RevisionQueueModal.tsx` — `ExpandedModal` split into an unclipped outer frame (fixed position, inline `width` from `useResizeHandle`, CSS `maxWidth: calc(100vw - 32px)` so a saved width never overflows a smaller window) holding a left-side `ResizeHandle`, and an inner `overflow-hidden` rounded card with the unchanged content. Added `RQ_DEFAULT`, `RQ_MIN`, `RQ_VIEWPORT_GUTTER`, `RQ_STORAGE_KEY`. Outer frame has `data-testid="revision-queue-panel"`.
- `src/renderer/components/RevisionQueue/RevisionQueueModal.test.tsx` — Resize tests: default width, drag-to-widen with persistence, mouseup-before-render persistence, min and viewport clamps, persisted-width restore, double-click reset.
- `docs/architecture/RENDERER.md` — `RevisionQueueModal.tsx` row; `ResizeHandle.tsx` and `useResizeHandle.ts` rows now name both users.

### Fixed
- `src/renderer/hooks/useResizeHandle.ts` — `widthRef` was only synced in a post-render effect, so a mouseup that landed before React committed the last move persisted the previous width. `onMouseMove` now updates the ref directly. Also affects `PipelineSpine`.
- `docs/architecture/RENDERER.md` — The `RevisionQueue/` table listed `RevisionQueueView.tsx`, which no longer exists. Replaced with `RevisionQueueModal.tsx`.

### Architecture Impact
- None — no wiring changes. Reuses `useResizeHandle` / `ResizeHandle`.

### Migration Notes
- None. New renderer localStorage key `novel-engine:revision-queue-width`; no settings or schema change.

---

## [2026-11-12] — Auto-save fallback no longer writes chat replies into phase output files (#8)

### Summary

The post-stream fallback in `ChatService` wrote a pipeline agent's reply text into any missing phase output file whenever the turn made no Write/Edit calls. A Forge turn in Fix Planning that answered in chat, or archived files with `mv`, could put a chat reply into `source/revision-prompts.md` while Forge was holding that file until the author answered Phase 0. The only sign was a status line. The fallback now runs only for non-Claude-CLI providers, only when the turn made no tool calls at all, and only when none of the phase's output files has content yet. When it does write, it emits a `warning` instead of a `status`.

### Changed
- `src/application/ChatService.ts` — `sendMessage()` computes `fallbackOutputFiles` (empty for Claude CLI) and wraps `onEvent` to record any `toolUse` event. The `onDone` and `onError` hooks extract only when `fallbackOutputFiles` is set and no tool call was seen. This replaces the `done.filesTouched` check. `extractResponseToFiles()` now skips if any output file is populated, where before it filled the missing subset. It emits a `warning` through the new module helper `autoSaveNotice()` instead of a `status`. Moved the method's orphaned JSDoc onto it.
- `src/domain/constants.ts` — `PHASE_OUTPUT_FILES` doc comment describes the new extraction conditions.
- `src/application/ChatService.test.ts` — The harness takes `providerId`. Added tests for: Claude CLI never auto-saving (done and error paths), a tool call suppressing extraction, the issue's repro (Forge with `project-tasks.md` present doesn't create `revision-prompts.md`, on both done and error), and the Forge two-file split still working when both files are missing. The existing auto-save test expects the `warning`.
- `docs/architecture/APPLICATION.md` — Rewrote the "Pipeline file fallback" description.

### Architecture Impact
- None — no wiring changes. The auto-save notice moved from a `status` to a `warning` StreamEvent; both already exist.

### Migration Notes
- None. Files that earlier auto-saves already wrote are not touched; check `source/revision-prompts.md` in books that went through Fix Planning or Revision Plan.

---

## [2026-11-12] — Revision queue: explicit completion, choice gates never auto-answered (#17)

### Summary

The revision queue marked a session complete whenever the last paragraph of Verity's reply lacked one of 13 approval keywords. "A or B?" or "Which version do you prefer?" slipped through, so the author's decision was skipped and `runAll` moved on. A turn-limit cutoff did the same. When a gate was caught, Approve, Approve All, auto-approve and auto-skip all sent fixed text that couldn't answer a choice. Now Verity's system prompt in the queue tells her to end a finished session with `<!-- session-complete -->`. The queue completes a session only on that marker; every other ending is a gate. Gates are classified as `confirm` or `choice`. Quick replies (buttons, auto modes, Approve All) answer only `confirm` gates, capped at 8 in a row; `choice` gates always wait for a typed answer. Approve All no longer tells Verity to stop asking. Typed feedback is its own action (`reply`, was `reject`), and a new Mark Complete action closes a session whose marker is missing without spending a call.

### Added
- `src/application/revisionGate.ts` — `isSessionComplete()`, `classifyGate()`, `stripCompletionMarker()`. Replaces the private keyword check `isApprovalGate`.
- `src/application/revisionGate.test.ts` — Completion marker rules; confirm vs choice classification (fallback "or" offers, review questions, lettered options, numbered change reports).

### Changed
- `src/domain/types.ts` — `ApprovalAction`: `reject` renamed `reply`; added `complete`. New `GateKind = 'confirm' | 'choice'`. `session:gate` event carries `gateKind`.
- `src/domain/constants.ts` — Added `REVISION_SESSION_COMPLETE_MARKER`, `REVISION_QUEUE_PROTOCOL`, `MAX_AUTO_GATE_REPLIES` (8).
- `src/application/RevisionQueueService.ts` — `runSession` appends `REVISION_QUEUE_PROTOCOL` to Verity's system prompt. `runConversationLoop` completes only on `isSessionComplete()`; otherwise classifies the gate. Auto modes and Approve All answer `confirm` gates only, up to `MAX_AUTO_GATE_REPLIES` per run (`autoReplyCounts`). Approve All sends the plain approval text. New `reply` and `complete` decisions. `respondToGate` ignores `approve`/`approve-all` on a `choice` gate (`gateKinds`) and leaves it open.
- `src/renderer/stores/revisionQueueStore.ts` — `gateKind` state (cached per book, reset to `confirm`); `sendGateMessage` answers with `reply`.
- `src/renderer/hooks/useRevisionQueueEvents.ts` — Stores `gateKind` from `session:gate`.
- `src/renderer/components/RevisionQueue/RevisionSessionPanel.tsx` — Choice gates hide Approve/Approve All and prompt for a typed answer. New Mark Complete button.
- `src/renderer/components/RevisionQueue/QueueControls.tsx` — Auto mode descriptions say choices pause.
- `src/application/RevisionQueueService.run.test.ts` — Final-reply fixture carries the marker; new gate-detection suite (no-keyword question, missing marker, complete, choice in auto modes, ignored approve on choice, Approve All, auto-reply cap).
- `src/renderer/components/RevisionQueue/RevisionSessionPanel.test.tsx`, `src/renderer/stores/revisionQueueStore.test.ts`, `src/renderer/hooks/useRevisionQueueEvents.test.tsx` — `reply` action, `gateKind`, choice bar, Mark Complete.
- `docs/USER_GUIDE.md` — Execution modes and gate bar rewritten; Auto-Skip documented.

### Architecture Impact
- New module: `src/application/revisionGate.ts` (pure; used by `RevisionQueueService`)
- `revision:respondToGate` accepts `reply` and `complete`; `reject` is gone
- `session:gate` push event payload gains `gateKind`

### Migration Notes
- None for data. `ApprovalAction` values are not persisted.
- Behavior: sessions run under a model that never emits the marker now pause at the end instead of completing. Mark Complete closes them.

---

## [2026-11-12] — Fable access check runs on demand only, never at launch (#16)

### Summary

`probeFableModel()` in `src/main/index.ts` sent a real prompt to the `fable` alias on every launch and cached nothing. On accounts with access the request is billed, and Fable can draw paid credits. The 10 s timeout made it worse: a full Claude Code system prompt plus a Fable reply could outlast it, so the probe paid, returned false, never listed Fable, and ran again on the next launch. The launch probe is gone. Settings → Model Selection now has a "Check for Fable access" button, shown when the Claude CLI is installed and Fable isn't listed. It records the last result in settings. The probe now replaces the default system prompt and loads no tools, MCP servers, hooks or settings, runs from the temp dir, and allows 60 s so a billed answer isn't thrown away.

### Added
- `src/infrastructure/claude-cli/FableProbe.ts` — `FableProbe` (implements `IFableProbe`), `FABLE_PROBE_ARGS`, `classifyFableProbeOutput()` → `available` / `unavailable` / `error`.
- `src/infrastructure/claude-cli/FableProbe.test.ts` — Output classification, argument set, timeout and missing-CLI mapping.
- `src/application/FableAccessService.ts` — `check()`: probe, save `lastFableProbe`, add `FABLE_MODEL_INFO` to the `claude-cli` provider on `available`. Never removes Fable.
- `src/application/FableAccessService.test.ts` — Records each status; adds Fable once; leaves models alone on `unavailable`/`error`.

### Changed
- `src/domain/types.ts` — Added `FableProbeStatus`, `FableProbeResult`; `AppSettings.lastFableProbe`.
- `src/domain/constants.ts` — Added `FABLE_MODEL_INFO` (moved from the inline entry in `main/index.ts`); `DEFAULT_SETTINGS.lastFableProbe = null`; `FABLE_MODEL_ID` doc comment.
- `src/domain/interfaces.ts` — Added `IFableProbe`, `IFableAccessService`.
- `src/infrastructure/claude-cli/index.ts`, `src/application/index.ts` — Barrel exports.
- `src/main/index.ts` — Removed `probeFableModel()` and the startup probe block. Wires `FableAccessService(settings, new FableProbe(), providerRegistry)` as `fableAccess`.
- `src/main/ipc/handlers.ts` — `fableAccess` service; `claudeCli:checkFableAccess` handler.
- `src/preload/index.ts` — `claudeCli.checkFableAccess()`.
- `src/renderer/components/Settings/SettingsView.tsx` — `FableAccessCheck` in Model Selection: button, last result, paid-credits note; reloads settings and models after a check.
- `src/renderer/components/Settings/SettingsView.test.tsx` — Button never probes on its own; hidden once Fable is listed.
- `src/test/novelEngineMock.ts` — `lastFableProbe` default; `claudeCli.checkFableAccess` mock.
- `docs/architecture/DOMAIN.md`, `INFRASTRUCTURE.md`, `APPLICATION.md`, `IPC.md`, `RENDERER.md`, `ARCHITECTURE.md` — Documented the above.

### Fixed
- `src/main/index.ts` — Every launch spent a Fable request (fork #16).

### Architecture Impact
- New IPC channel: `claudeCli:checkFableAccess`.
- New service: `FableAccessService` → `ISettingsService`, `IFableProbe` (`FableProbe`), `IProviderRegistry`.
- No launch-time Claude CLI call for Fable.

### Migration Notes
- New setting `lastFableProbe` (default `null`); existing settings files merge with defaults, no migration.
- Installs that already list Fable keep it. Installs that don't must use the Settings button once.

---

## [2026-11-12] — Cut Verity's first-draft cost: CLI session resume, turn budget, tool-use guidance

### Summary

In spike #22, drafting one chapter cost about twice as much in NE as in Claude Code, and NE hit max turns twice (#24). The transcripts showed four causes:
- Verity's 30-turn budget ran out after the draft was written, during post-write work.
- Each auto-resume spawned a fresh CLI process that had lost every tool result, so Verity re-read the draft, outline, ledger and bible.
- 9 of 10 tool errors were Bash commands outside `--allowedTools`. NE's system prompt replaces Claude Code's own, so agents were never told the limits.
- Ledger updates went in one Edit per turn.

Changes:
- `AutoTurnResumer` now continues the same CLI session with `--resume`.
- Verity's turn budget is 60.
- Every system prompt gets tool-use guidance, and Claude CLI prompts also get a Bash limits note.
- The author profile is inlined for agents that use it.

### Added
- `src/application/context/readAuthorProfile.ts` — Reads the app-level author profile for inlining. Returns `''` when the file is missing or unreadable.

### Changed
- `src/domain/types.ts` — New `StreamEvent` variant `{ type: 'cliSession'; sessionId }`.
- `src/domain/interfaces.ts` — Optional `resumeCliSessionId` on `sendMessage` params of `IClaudeClient`, `IModelProvider` and `IProviderRegistry`.
- `src/domain/constants.ts` — Verity `maxTurns` 30 → 60. New `CLAUDE_CLI_ALLOWED_BASH_COMMANDS` and `CLAUDE_CLI_ALLOWED_TOOLS`; the `--allowedTools` string moved here from the CLI client and is unchanged.
- `src/infrastructure/claude-cli/ClaudeCodeClient.ts`:
  - Emits `cliSession` from the init event's `session_id`.
  - With `resumeCliSessionId`, adds `--resume <id>` and refuses IDs that aren't UUIDs.
  - Appends a `## Bash Limits` note to every system prompt file.
- `src/application/AutoTurnResumer.ts`:
  - Consumes `cliSession`.
  - On max turns, resumes the same CLI session with only the continue instruction, falling back to text replay for providers without sessions.
- `src/application/ContextBuilder.ts`:
  - New `## Tool Use` section: batch independent calls, read files whole and once, make all Edits to one file in one turn, no scripts.
  - New `authorProfileContent` param. Spark, Verity and Quill get the profile inlined, capped at 4000 words; a missing profile is dropped from the guidance.
  - New static `wantsAuthorProfile(agentName)`.
- `src/application/ChatService.ts` — Reads the author profile and passes it to `ContextBuilder` when the agent wants it.
- `agents/VERITY-LEDGER.md` — Ledger Format Rules: finish the audit first, then apply every change as targeted Edits in a single turn. No parse scripts and no full-file rewrites; Write only to create a ledger. Behavioral change for Verity's post-write ledger update.
- `src/application/AutoTurnResumer.test.ts`, `src/application/ContextBuilder.test.ts`, `src/infrastructure/claude-cli/ClaudeCodeClient.test.ts` — Tests for session resume and its fallback, the init `cliSession` event, `--resume` args, resume-ID validation, the Bash limits note, tool-use guidance, and profile inlining, omission and truncation.
- `src/application/RevisionQueueService.run.test.ts` — Expects Verity's new 60-turn budget.

### Architecture Impact
- New `StreamEvent` variant: `cliSession`. It is internal to `AutoTurnResumer` and not forwarded to the renderer.
- New provider param: `resumeCliSessionId`. Only `ClaudeCodeClient` honours it.
- No new IPC channels, stores or DI wiring.

### Migration Notes
- Agent prompts are copied into `{userData}/custom-agents/` once and never overwritten. Existing installs keep their old `VERITY-LEDGER.md` until it is deleted or replaced by hand. The code-level `## Tool Use` section carries the same batching rule regardless.
- No schema or settings changes.

---

## [2026-11-12] — Ghostlight reads the voice profile after the read (#25)

### Summary

Spike #22's best-rated reader report came from a run that read `source/voice-profile.md` and compared the author's stated intent with how the chapters read. NE put the voice profile on Ghostlight's Skip list, and the synthesis task forbade any file beyond the batch trackers, even though `GHOSTLIGHT.md` already describes a post-read "Reader vs. Author Intent" section. `ReadGuidance` gains an optional `readAfter` tier for files read only after the agent's main pass. Ghostlight's voice profile moves there. Multi-call read steps still hide it. The synthesis task now reads the trackers first, then the voice profile if present, and ends the report with a short "Intent vs. experience" section.

### Changed
- `src/domain/constants.ts` — `ReadGuidance.readAfter?: string[]`. Ghostlight: `source/voice-profile.md` moved from `neverRead` to `readAfter`; pitch, outline, story bible, author profile, dev report and chapter notes stay in `neverRead`. `ghostlight-synthesis` prompt: trackers first ("Step 1"), then the voice profile if it is in the manifest ("Step 2"), plus an "Intent vs. experience" output item rated match / partial / mismatch, written last and only when the profile exists.
- `src/application/ContextBuilder.ts` — `buildReadGuidance()` renders `readAfter` as "**Read only after your main pass is done** (the author's stated intent, to check your findings against, not a guide to read by)".
- `src/application/context/readRules.ts` — Added `readAfterRules`, `isSkippedDuringRead`, `filterForReadStep` (`neverRead` + `readAfter`).
- `src/application/MultiCallOrchestrator.ts` — `buildLightweightSystemPrompt()` filters with `filterForReadStep` and adds a "**Not in this step**" line naming `readAfter` files.
- `agents/GHOSTLIGHT.md` — Reference-docs intro now says the reader lacks the voice profile *while reading*, not at all. The "Reader vs. Author Intent" block says to keep it short, omit it without a profile, and not revise earlier sections after reading it. Bundled prompt only: `ensureAgents()` never overwrites existing `custom-agents/` copies, so existing installs keep their current file. The behavior change ships through the guidance and synthesis task, not this file.
- `src/domain/constants.test.ts`, `src/application/ContextBuilder.test.ts`, `src/application/context/readRules.test.ts`, `src/application/MultiCallOrchestrator.test.ts` — Disjointness covers `readAfter`; Ghostlight guidance, rendering, read-step filtering, and synthesis ordering tests.
- `docs/architecture/APPLICATION.md`, `docs/architecture/DOMAIN.md`, `docs/architecture/ARCHITECTURE.md` — Documented the above.

### Architecture Impact
- None — no wiring changes. New optional field on `ReadGuidance`.

### Migration Notes
- None.

---

## [2026-11-12] — Multi-call synthesis gets the agent prompt; read steps keep the agent's reading rules (#23)

### Summary

Ghostlight's, Lumen's and Sable's multi-call runs wrote their final reports under a generic ~1 KB "careful manuscript reader" prompt, because the synthesis steps were marked `lightweightPrompt`. Spike #22 measured every such spawn at 1,090 bytes. The synthesis steps now get the agent's full prompt through `ContextBuilder`. Read steps keep the light prompt but now carry the agent's own reading rules. Ghostlight's read step had opened chapter `notes.md` files, which a cold reader must never see, and Lumen's never read the notes its prompt requires. Chapter notes are now in `AGENT_READ_GUIDANCE`, filtered out of Ghostlight's file list, and listed next to each draft for Lumen and Sable.

### Added
- `src/application/context/readRules.ts` — `matchesReadRule`, `getReadGuidance`, `isNeverRead`, `filterNeverRead`, `chapterNotesRule`. Path matching for `AGENT_READ_GUIDANCE` entries (exact, `dir/` prefix, `*` single segment).
- `src/application/context/readRules.test.ts` — Matcher and per-agent rule tests.

### Changed
- `src/domain/constants.ts` — Added `CHAPTER_NOTES_PATTERN` (`'chapters/*/notes.md'`): in Ghostlight's `neverRead`, in Lumen's and Sable's `readIfRelevant`. Removed `lightweightPrompt: true` from `sable-synthesis`, `lumen-synthesis` and `ghostlight-synthesis`. Lumen and Sable read-step prompts now say to read "the chapter files and notes listed above". Ghostlight read-step prompts add "Do NOT open any `notes.md` file".
- `src/domain/types.ts` — `MultiCallStep.lightweightPrompt` doc comment: read steps only.
- `src/application/MultiCallOrchestrator.ts` — `buildLightweightSystemPrompt(manifest, agent)` names the agent and role, drops `neverRead` files from "Available Files", and adds a `## Reading Rules` section. `computeChapterBatches()` takes the agent name and lists each chapter's `notes.md` under its draft when the agent's guidance reads notes. New `buildStepInstructions()` is passed as `purposeInstructions` to every full-prompt step (analysis and synthesis). It says the step's file list overrides the agent's standalone workflow, that no author is present to approve writes, and which file the step must write. This also applies to the lens/analysis steps and Forge's steps, which already had the full prompt.
- `src/application/MultiCallOrchestrator.test.ts` — Tests that synthesis steps for Ghostlight, Lumen and Sable carry the agent prompt and step instructions, that Ghostlight's read step neither lists nor names chapter notes, and that Lumen's and Sable's read steps list them.
- `src/application/ContextBuilder.test.ts` — The chapter-notes rule renders in chat read guidance.
- `src/domain/constants.test.ts` — Invariant: only dynamic read steps may be lightweight; no synthesis step is.
- `docs/architecture/APPLICATION.md`, `docs/architecture/DOMAIN.md`, `docs/architecture/ARCHITECTURE.md` — Documented the above.

### Architecture Impact
- New application helper module: `MultiCallOrchestrator` → `context/readRules` → `AGENT_READ_GUIDANCE`.
- Chat context for Ghostlight, Lumen and Sable now includes the chapter-notes rule in "Context Loading Guidance".
- No IPC, schema or DI changes.

### Migration Notes
- None. Synthesis spawns grow from ~1 KB to the agent prompt's size (~16–22 KB plus manifest), so they cost more input tokens per run.
## [2026-11-12] — Worktree rule for Claude Code sessions

### Summary

Several Claude Code sessions run against this repo at once. Without worktrees they share one checkout, so a branch switch in one session moves every other session onto that branch, and their uncommitted changes mix. `CLAUDE.md` now requires each code-change session to work in its own worktree and keeps the root checkout on `main`.

### Changed
- `CLAUDE.md` — Added "Worktrees (required for code changes)" under Fork conventions: call `EnterWorktree` before the first edit, rename its `worktree-<name>` branch to the branch convention, never switch the root checkout, ask before the first push, no bare `git stash`, and a separate `npm ci` per worktree (better-sqlite3 is built per ABI, so `node_modules` isn't shared).

### Architecture Impact
- None — no wiring changes.

### Migration Notes
- None.

---

## [2026-11-05] — Fork setup: CI workflow and fork conventions

### Summary

Upstream is frozen, so the Foozinator fork is now the project. A CI workflow runs the type check and the test suite on Linux and Windows for pushes to `main` and for pull requests. Before this, the only workflow was the tag-triggered release build, so nothing checked a change before it landed. `CLAUDE.md` now imports `AGENTS.MD`, so its changelog and architecture-doc rule loads automatically, and it documents the fork's branching, labels and ground rules.

### Added
- `.github/workflows/ci.yml` — `npm ci`, `npm run lint` and `npm test` on `ubuntu-latest` and `windows-latest` with Node 20. Runs on pushes to `main` and on pull requests. Read-only `contents` permission. Uses `actions/checkout@v5` and `actions/setup-node@v5` (Node 24 action runtime).

### Changed
- `CLAUDE.md` — Added an `@AGENTS.MD` import and a "Fork conventions" section (ground rules, branch and PR flow, labels, verify commands). The maintainer's existing sections are unchanged.

### Architecture Impact
- None — no wiring changes.

### Migration Notes
- None.

---

## [2026-11-04] — Claude CLI update flow: version-required banner, weekly reminder, Settings toggle

### Summary

Model aliases can move to a model the installed Claude CLI is too old to run. The call then fails with "Claude Code X does not support this model; version Y or newer is required", and because every NE call is a short `-p` process the CLI's own background auto-update may never run. A new app-wide banner above the StatusBar recognises that error from any flow (chat, revision queue, audits, …), explains it plainly, and offers **Update Claude CLI**, which runs `claude update` and shows its output. For a chat message it then offers **Retry message**. At launch, at most once a week, the banner offers to check for updates (reads `claude --version` first; runs `claude update` only when asked). The update is refused while any Claude CLI process is running (on Windows a running `claude.exe` blocks it). When the update fails, or leaves the CLI below the required version, the banner shows the output and the manual command. Settings → Built-in CLI Status gains a toggle for the weekly reminder and a "Check for updates now" button. Reference implementation for the intake brief `claude-model-aliases-and-cli-updates.md` (part 3 of 3).

### Added
- `src/domain/types.ts` — `ClaudeCliUpdateStatus`, `ClaudeCliUpdateResult`, `ClaudeCliUpdateReminder`. `AppSettings` gains `claudeCliUpdateReminder` (default `true`) and `lastClaudeCliUpdateCheck` (default `null`).
- `src/domain/constants.ts` — `CLAUDE_CLI_UPDATE_CHECK_INTERVAL_MS` (7 days), `CLAUDE_CLI_MANUAL_UPDATE_COMMAND`, `parseClaudeCliVersion()`, `parseClaudeCliVersionError()`, `isVersionAtLeast()`.
- `src/domain/interfaces.ts` — `IClaudeCliUpdater`, `IClaudeCliUpdateService`.
- `src/infrastructure/claude-cli/ClaudeCliUpdater.ts` — `getVersion()` / `update()`.
- `src/application/ClaudeCliUpdateService.ts` — weekly reminder decision + update.
- IPC `claudeCli:checkUpdateReminder`, `claudeCli:runUpdate`; preload `window.novelEngine.claudeCli`.
- `src/renderer/stores/cliUpdateStore.ts`, `src/renderer/components/CliUpdate/CliUpdateBanner.tsx`.
- Tests: `ClaudeCliUpdater.test.ts`, `ClaudeCliUpdateService.test.ts`, `cliUpdateStore.test.ts`, `CliUpdateBanner.test.tsx`; version-helper cases in `constants.test.ts`.

### Changed
- `src/main/index.ts` — Constructs `ClaudeCliUpdateService(settings, new ClaudeCliUpdater(() => claudeClient.hasActiveProcesses()))` and passes it to `registerIpcHandlers`.
- `src/main/ipc/handlers.ts` — `claudeCliUpdate` service + the two handlers.
- `src/renderer/components/Layout/AppLayout.tsx` — Renders `CliUpdateBanner` above `StatusBar`.
- `src/renderer/components/Settings/SettingsView.tsx` — `ClaudeCliUpdateControls` in Built-in CLI Status.
- `src/test/novelEngineMock.ts` — `claudeCli` bridge mock; settings fixture fields.
- `docs/architecture/DOMAIN.md`, `INFRASTRUCTURE.md`, `APPLICATION.md`, `IPC.md`, `RENDERER.md`, `ARCHITECTURE.md` — Updated for the above.

### Architecture Impact
- New IPC namespace `claudeCli:*` (2 invoke channels) and preload bridge `claudeCli`. New application service and infrastructure class, wired in the composition root. New renderer store with its own `chat:streamEvent` listener.

### Migration Notes
- Existing `settings.json` files gain `claudeCliUpdateReminder: true` and `lastClaudeCliUpdateCheck: null` via the defaults merge, so existing users see the reminder on their next launch (if the CLI is installed), then at most weekly.
- **Retry message** resends the conversation's last user message, so the transcript shows that message twice (the failed attempt and the retry). Other flows show no retry button; the user runs the step again.
- Live `claude update` was not exercised in development (unit tests mock the CLI); `claude --version` was.

---

## [2026-11-04] — Show the model a Claude alias resolved to, and price usage per model

### Summary

The Claude CLI's `system`/`init` stream event names the concrete model an alias resolved to (`opus` → `claude-opus-5-5`). NE ignored it. `ClaudeCodeClient` now emits it as a new `modelResolved` stream event and attaches it to `done` as `model`, so usage rows record the model that actually ran. The CLI Activity panel and the StatusBar show it as "Opus 5.5". Statistics no longer apply the first pricing entry to every call: usage is grouped by agent, phase and model and each group is priced at its own model's rate. Reference implementation for the intake brief `claude-model-aliases-and-cli-updates.md` (part 2 of 3; the CLI update flow is not included).

### Added
- `src/domain/constants.ts` — `getModelPricing(modelId)` (exact entry → family alias for an unlisted `claude-<family>-N[-M]` ID → first entry) and `formatModelLabel(modelId)` (`claude-opus-5-5` → "Opus 5.5"). `MODEL_PRICING` gains the resolved full IDs `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`, `claude-fable-5-1`.
- `src/domain/types.ts` — `StreamEvent` variant `{ type: 'modelResolved'; model }`; optional `model` on `done`; `UsageCostBasisRow`.
- `src/domain/interfaces.ts`, `src/infrastructure/database/DatabaseService.ts` — `getUsageCostBasis(bookSlug?)`: token totals grouped by agent, phase (null → `adhoc`) and model.

### Changed
- `src/infrastructure/claude-cli/ClaudeCodeClient.ts` — Reads `model` from the `init` event once per process, emits `modelResolved`, and sets `done.model`.
- `src/infrastructure/claude-cli/StreamSessionTracker.ts` — `getResolvedModel()` / `setResolvedModel()`.
- `src/application/AutoTurnResumer.ts` — Carries the resolved model (from `modelResolved` or an intermediate `done.model`) onto every merged `done`.
- `src/application/StreamManager.ts`, `src/application/AuditService.ts` — `recordUsage` uses `event.model ?? <requested model>`.
- `src/application/StatisticsService.ts` — Per-agent, per-phase and total cost estimates are summed from `getUsageCostBasis()` rows priced with `getModelPricing()`. Rounding happens after summing.
- `src/renderer/stores/cliActivityStore.ts` — Handles `modelResolved` (updates `callMeta.model`/`modelLabel`, logs `Model: …` once). `getModelLabel` uses `formatModelLabel` for full Claude IDs (previously `claude-opus-5-5` → "Opus 5 5"). `ActiveCallSummary` gains `modelLabel`.
- `src/renderer/components/StatusBar/StatusBar.tsx` — Shows the model label after the agent name.
- `docs/architecture/DOMAIN.md`, `docs/architecture/INFRASTRUCTURE.md`, `docs/architecture/APPLICATION.md`, `docs/architecture/RENDERER.md` — Updated for the above.

### Tests
- `ClaudeCodeClient.test.ts` — init event → one `modelResolved` + `done.model`; no model when init has none.
- `AutoTurnResumer.test.ts` — resolved model survives a max-turns resume onto the merged `done`.
- `StreamManager.test.ts` — usage recorded against `done.model`.
- `StatisticsService.test.ts` — mixed models (resolved ID, alias, Haiku, legacy Opus 4) priced per model, per agent and per phase.
- `DatabaseService.usage.test.ts` — `getUsageCostBasis` grouping and book filter.
- `cliActivityStore.test.ts` — `modelResolved` relabels the call once.
- `constants.test.ts` — `getModelPricing` and `formatModelLabel` cases.

### Architecture Impact
- New `StreamEvent` variant `modelResolved`. It flows through the existing stream IPC unchanged; consumers that don't handle it ignore it. New `IDatabaseService` method. No new IPC channels, stores or DI wiring.

### Migration Notes
- No schema change. Existing usage rows keep the model they were recorded with (aliases or legacy IDs) and are priced by that entry. New rows from the Claude CLI record the resolved full ID.
- Cost estimates remain best-effort: `done.inputTokens` is the CLI result's `usage.input_tokens`, which excludes cache reads and cache writes. With Claude Code's large cached context that is most of the input, so estimates still undercount. Not changed here.

---

## [2026-11-04] — Claude CLI model aliases replace dated model IDs

### Summary

The built-in Claude models were dated IDs (`claude-opus-4-20250514`, `claude-sonnet-4-20250514`), so new users started on models several releases old. The Claude CLI provider now ships the CLI aliases `opus`, `sonnet` and `haiku`, which the CLI resolves to Anthropic's current recommended models. Saved settings are migrated once on load: legacy built-in IDs are swapped for the aliases, user-added IDs are kept, and `model`/`secondaryModel` move to `opus`/`sonnet` only if they still named a legacy ID. The Fable probe now uses the `fable` alias instead of `claude-fable-5`. Because aliases are always recognized by the CLI, revision-queue sessions honor Forge's `opus`/`sonnet` tier again on the Claude CLI. An error result with `subtype: "success"` and `is_error: true` no longer renders as "Claude CLI run failed (success)". Reference implementation for the intake brief `claude-model-aliases-and-cli-updates.md` (part 1 of 3; the resolved-model display and the CLI update flow are not included).

### Added
- `src/infrastructure/settings/claudeModelMigration.ts` — `migrateClaudeModelAliases(settings)`. Pure. Returns the same reference when nothing needs migrating.
- `src/infrastructure/settings/claudeModelMigration.test.ts` — Covers legacy-only lists, a probed `claude-fable-5` entry, user-added IDs and a user-chosen primary, non-Claude primaries, no-op, idempotence and immutability.

### Changed
- `src/domain/constants.ts` — Added `CLAUDE_CLI_ALIAS_MODELS` (`opus`, `sonnet`, `haiku`) and `LEGACY_CLAUDE_CLI_MODEL_IDS`. `BUILT_IN_PROVIDER_CONFIGS[0].models` is now the alias list with `defaultModel: 'opus'`, so `CLAUDE_CLI_PRIMARY_MODEL`/`CLAUDE_CLI_SECONDARY_MODEL` derive to `opus`/`sonnet`. `FABLE_MODEL_ID` is now `'fable'`. `AVAILABLE_MODELS` (deprecated) lists the aliases. `MODEL_PRICING` gains alias entries first (`opus` $4/$20, `sonnet` $2/$10, `haiku` $0.10/$0.50, `fable` $10/$50 per 1M tokens, as of 2026-10); legacy dated entries are kept after them.
- `src/infrastructure/settings/SettingsService.ts` — `load()` runs `migrateClaudeModelAliases()` on the merged settings and writes the file back once when it changed.
- `src/infrastructure/settings/index.ts` — Exports `migrateClaudeModelAliases`.
- `src/main/index.ts` — `probeFableModel()` probes the `fable` alias. The probed model is labelled "Claude Fable (latest)" and its description notes the separate weekly limit.
- `src/application/RevisionQueueService.ts` — Added exported `resolveSessionModel(tier, settings)`. `runSession()` uses it instead of always using `settings.model`.
- `src/application/StatisticsService.test.ts` — Expected costs updated for the new first pricing entry (`opus` $4/$20 instead of Opus 4's $15/$75).
- `src/domain/constants.test.ts` — Asserts aliases are the built-ins, `best` is absent, `FABLE_MODEL_ID` is `fable`, and the default model is first in `MODEL_PRICING`.
- `src/infrastructure/settings/SettingsService.test.ts` — Asserts a pre-alias settings file is migrated and persisted, and that a file needing no migration is not rewritten.
- `src/application/RevisionQueueService.run.test.ts` — Asserts a `sonnet`-tier session runs on `sonnet`, and covers `resolveSessionModel` fallbacks.
- `src/infrastructure/claude-cli/ClaudeCodeClient.test.ts` — Asserts the `success` + `is_error` label.
- `docs/architecture/DOMAIN.md`, `docs/architecture/INFRASTRUCTURE.md`, `docs/architecture/APPLICATION.md`, `docs/architecture/ARCHITECTURE.md` — Updated for the above.

### Fixed
- `src/infrastructure/claude-cli/ClaudeCodeClient.ts` — Error results with `subtype: "success"` and `is_error: true` were labelled "Claude CLI run failed (success)". The subtype is now shown only when it names an error kind.

### Architecture Impact
- None — no wiring changes. `SettingsService` gains a module-local dependency on `claudeModelMigration.ts`. No new IPC channels or stores.

### Migration Notes
- `settings.json` is rewritten once on first load after upgrade when the claude-cli provider lists none of the aliases. Legacy dated Claude IDs are removed from that provider; other IDs are kept.
- Cost estimates drop, because the first `MODEL_PRICING` entry is now `opus` ($4/$20) rather than Opus 4 ($15/$75). Historical usage rows are re-estimated at the new rate.
- `docs/architecture/DOMAIN.md` still lists `WRANGLER_MODEL`, which no longer exists in `src/domain/constants.ts`. Pre-existing discrepancy, not changed here.

---

## [2026-07-23] — Auto-draft retries transient audit/fix failures and respects active provider for model resolution

### Summary

Two fixes for the auto-draft workflow. (1) The audit/fix pass paused the loop on every failure, including transient ones (timeouts, aborts, network blips). For unattended runs with slow cloud models, a single fix pass exceeding the 5-minute `FIX_TIMEOUT_MS` cap would abort the stream and pause the loop until the user clicked Resume — defeating the "come back to a finished book" workflow. The audit/fix block now retries transient failures up to `MAX_AUDIT_FIX_RETRIES` (3) times before recording the chapter in `skippedAudits` and continuing. Genuine logic errors still pause for human decision. (2) All three AuditService entry points (`auditChapter`, `fixChapter`, `runMotifAudit` single + multi-call) bypassed `ProviderRegistry.resolveModelSelection` and passed `appSettings.model` directly, ignoring `appSettings.activeProviderId`. When the user's selected model ID was registered to a non-default provider (e.g. Ollama), `ProviderRegistry.resolveModelSelection` fell back to the default provider (Claude CLI) — silently routing calls to Claude Opus instead of the user's selected model. All three entry points now resolve the model via `resolveModelSelection(appSettings.model, appSettings.activeProviderId)` before calling `providers.sendMessage`, and emit a `warning` event when fallback occurs.

### Changed
- `src/renderer/stores/autoDraftStore.ts` — Added `MAX_AUDIT_FIX_RETRIES = 3` constant. Replaced the single-try audit/fix `try/catch` with a `while` retry loop. Transient failures (matched by `'timed out'`, `'aborted'`, `'network'`, `'fetch'`) trigger a brief delay then retry the entire audit+fix pass from scratch. After exhausting retries the chapter is recorded in `skippedAudits` and the loop continues. Non-transient errors still record the skip and pause for human decision. Stage labels and IPC attach messages now include `(retry N/M)` suffix on retry attempts.
- `src/application/AuditService.ts` — `resolveAuditModel()` now calls `this.providers.resolveModelSelection(appSettings.model, appSettings.activeProviderId)` instead of returning `appSettings.model` directly. `fixChapter()` resolves the model the same way before calling `providers.sendMessage`, replacing `model: appSettings.model` with `model: fixModel`. `runMotifAuditSingleCall()` and `runMotifAuditMultiCall()` both resolve via `resolveModelSelection` before calling `providers.sendMessage`. All three methods now emit a `warning` event when fallback occurs. `runMotifAudit` and both private methods' `appSettings` param type extended with `activeProviderId: ProviderId`. Imported `ProviderId` type.

### Fixed
- `src/application/AuditService.test.ts` — Added `activeProviderId: 'ollama-cli'` to `APP_SETTINGS` test fixture to satisfy the extended type.

### Tests
- `src/renderer/stores/autoDraftStore.test.ts` — Added `retries the audit/fix pass on transient failures and succeeds on the second attempt` (first fix times out, retry succeeds, `skippedAudits` empty, `fixChapter` called twice) and `records the chapter in skippedAudits after exhausting transient retries` (all 3 fix attempts time out, chapter recorded in `skippedAudits`, loop continues).

### Architecture Impact
- None — no new IPC channels, stores, or DI wiring changes. The `runMotifAudit` handler in `src/main/ipc/handlers.ts` already passes the full `appSettings` object (including `activeProviderId`) from `services.settings.load()`.

### Migration Notes
- None — no breaking changes. Existing pause-on-error behavior is preserved for non-transient errors; only transient failures now retry before skipping. Model resolution now honors `activeProviderId` consistently with `ChatService`.

---

## [2026-07-23] — Fix phantom turns and renderer reads (program-032)

### Summary

Addresses four issues in the 2026-07-23 crash log that program-031 did not cover: (1) ManuscriptView repeatedly calling `files:read` for chapters without a `draft.md`, (2) OllamaCodeClient treating 0-token "phantom" responses as natural completion, (3) AutoTurnResumer re-spawning forever with no attempt or progress cap, (4) autoDraftStore looping through "Verity did prep work" iterations indefinitely with no time budget and no no-progress cap. Four small, bounded guards now keep the loop from churning silently.

### Added
- `src/renderer/components/Manuscript/ManuscriptView.tsx` — Default chapter selection now prefers body chapters with `hasDraft === true` before falling back to first body, then first overall. Eliminates repeated `files:read → File not found` IPC noise during auto-draft.
- `src/infrastructure/ollama-cli/OllamaCodeClient.ts` — Added `MAX_CONSECUTIVE_EMPTY_TURNS = 3` constant + `consecutiveEmptyTurns` counter in the agent loop. Phantom empty turn (0 content + 0 tool calls) emits `warning` and retries same turn index via `turn--; continue`. Exceeding bound sets `exitReason = 'max-turns'` so `done` carries `isMaxTurns: true`.
- `src/application/AutoTurnResumer.ts` — Added exported `MAX_RESUME_ATTEMPTS = 5` hard cap and exported `NO_PROGRESS_LIMIT = 2` consecutive zero-progress guard. Both stop the loop with `warning` + merged `done` (`isMaxTurns: true`). Added `doneEmitted` flag in `sendMessage` to guard against double-emit on the natural-completion path.
- `src/renderer/stores/autoDraftStore.ts` — Added `MAX_AUTO_DRAFT_DURATION_MS` (4h) time budget and `MAX_NO_PROGRESS_RETRIES = 3` iteration cap. Extended `AutoDraftSession` type with `startedAt: number | null` and `noProgressCount: number`. Time budget checked at the top of every iteration; exceeding pauses with `Time budget reached (Nh) — resume to continue or stop` and resets `startedAt` on resume. No-progress counter increments in the "prep work" branch and pauses at the cap with `Verity produced no new chapter after N attempts — the model may be stuck. Resume to retry or stop.` Counter resets on chapter written or on resume.

### Changed
- `src renderer/components/Manuscript/ManuscriptView.tsx` — Default selection effect now prefers `chapters.find((c) => c.kind === 'body' && c.hasDraft)` over the prior `chapters.find((c) => c.kind === 'body')`.
- `src/infrastructure/ollama-cli/OllamaCodeClient.ts` — Replaced the single-line `if (turnResult.toolCalls.length === 0)` natural-exit branch with a phantom-aware version: content > 0 → natural break; 0 content + 0 tools → bounded retry; otherwise reset the phantom counter.
- `src/application/AutoTurnResumer.ts` — Class docstring updated to document the two new safety valves (previous version said "No cap on resume attempts — keeps going until the task finishes naturally"). Hard-cap branch inserted at the top of the `while` loop after `attempt++`. No-progress branch inserted between the totals accumulation and the re-spawn logging.
- `src/renderer/stores/autoDraftStore.ts` — `start()` now stamps `startedAt: Date.now()` at session init; loop top runs the budget check before `iteration++`; happy-path `chaptersWritten` patch also resets `noProgressCount: 0`; "prep work" branch now increments, pauses at cap, and resets on resume.

### Tests
- `src/renderer/components/Manuscript/ManuscriptView.test.tsx` — Added `skips a draftless body chapter and selects the first drafted one as default`. Asserts the reader loads `chapters/02-written/draft.md` and `files.read` is never called for `chapters/01-empty/draft.md`.
- `src/infrastructure/ollama-cli/OllamaCodeClient.test.ts` — Added `retries a single phantom empty turn and completes when content follows` and `exits as max-turns after MAX_CONSECUTIVE_EMPTY_TURNS phantom turns`.
- `src/application/AutoTurnResumer.test.ts` — Imported `MAX_RESUME_ATTEMPTS` and `NO_PROGRESS_LIMIT`; added `stops after MAX_RESUME_ATTEMPTS resume attempts and emits a merged done (isMaxTurns: true)` (uses strictly longer text per attempt so the no-progress guard never fires) and `aborts after NO_PROGRESS_LIMIT consecutive attempts with no new text or files`.
- `src/renderer/stores/autoDraftStore.test.ts` — Updated two inline session literals (`reconnect` and `reset` tests) to include `startedAt: Date.now()` and `noProgressCount: 0`. Added `pauses when the time budget is exceeded and resets the budget on resume` (uses `vi.spyOn(Date, 'now')` to jump the clock +5h after `start()`) and `pauses when the model produces no new chapter for MAX_NO_PROGRESS_RETRIES consecutive iterations`.

### Architecture Impact
- Renderer behavior: `ManuscriptView` default selection no longer chooses draftless body chapters — eliminates IPC noise during auto-draft.
- Ollama protocol: phantom empty turns now bounded-retry instead of silent exit; `isMaxTurns: true` is set on phantom-induced exits.
- Application safety: `AutoTurnResumer` exports two new constants (`MAX_RESUME_ATTEMPTS`, `NO_PROGRESS_LIMIT`) — first exported symbols on this class. Behavior flows through the existing `isMaxTurns` field in `done`; no new IPC channels, no new stores.
- Renderer store: `AutoDraftSession` type extended with two non-optional fields; existing inline literals in tests updated.

### Migration Notes
- **Test update required**: any inline `AutoDraftSession` literal (any object literal that TypeScript checks against the type) must now include `startedAt` and `noProgressCount`. The two existing inline literals in `autoDraftStore.test.ts` were updated; check other test files that construct session objects if any exist outside the tested file.
- No breaking IPC or schema changes.
- No user-visible behavior change beyond the new pause reasons and the absence of "phantom done" silent exits.

---

## [2026-07-23] — Fix renderer crash recovery (program-031)

### Summary

Fixes two crash vectors found in the 2026-07-23 crash log: (1) main process sending stream events to disposed render frames (hundreds of "Render frame was disposed" log lines per crashed stream), and (2) renderer OOM from unbounded thinking buffer accumulation with per-token `setState` causing O(N²) string concatenation and thousands of React re-renders. SESSION-01 guards all 14 `BrowserWindow.getAllWindows()` broadcast loops with an `isWebContentsAlive()` helper. SESSION-02 caps renderer buffers at 50K chars and debatches delta updates via a 100ms `setInterval` flush, reducing re-renders from thousands per second to ~10/sec.

### Added
- `src/main/ipc/handlers.ts` — Added `isWebContentsAlive()` helper at module top. Checks both `window.isDestroyed()` and `window.webContents.isDestroyed()` before attempting `webContents.send()`.
- `src/renderer/stores/chatStore.ts` — Added `MAX_BUFFER_CHARS` (50,000) constant, `DELTA_FLUSH_INTERVAL_MS` (100) constant, module-scoped `_pendingThinking`/`_pendingText` accumulators, `startDeltaFlushTimer()`/`stopDeltaFlushTimer()` functions, and `_flushDeltasForTesting()` export for test sync.
- `src/main/ipc/handlers.test.ts` — Added `broadcast guards` describe block with test verifying windows with destroyed webContents are skipped during stream event broadcast.

### Changed
- `src/main/ipc/handlers.ts` — Applied `isWebContentsAlive()` guard to all 14 `BrowserWindow.getAllWindows()` broadcast loops: source generation progress + stream, versions:revert filesChanged, chat:send streamEvent + filesChanged, chat:deepDive, hot-take:start, adhoc-revision:start streamEvent + filesChanged, broadcastVerityEvent, emitVerityCallStart, revision queue event forwarding, helper:send, broadcastQueryStreamEvent.
- `src/main/index.ts` — Tightened BookWatcher and BooksDirWatcher callbacks to also check `!mainWindow.webContents.isDestroyed()` before calling `webContents.send()`.
- `src/test/mocks/electron.ts` — Added `isDestroyed: vi.fn((): boolean => false)` to `webContents` mock object on `BrowserWindow`.
- `src/renderer/stores/chatStore.ts` — Replaced direct `setState` in `onThinkingDelta`/`onTextDelta` with module-scoped accumulator + 100ms interval flush. Added `stopDeltaFlushTimer()` + pending cleanup to `onDone`, `onError`, `switchBook`, `destroyStreamListener`, `sendMessage` error path, and recovery poll fallback.
- `src/renderer/stores/chatStore.test.ts` — Updated delta assertion tests to call `_flushDeltasForTesting()` after emitting deltas where buffer content is asserted. Imported `_flushDeltasForTesting` from chatStore.

### Architecture Impact
- New helper: `isWebContentsAlive()` in `src/main/ipc/handlers.ts` — used by all broadcast loops
- Renderer store behavior change: `chatStore` `thinkingBuffer`/`streamBuffer` now capped at 50K chars, updated via 100ms debatched flush instead of per-token `setState`
- Test mock enhancement: `src/test/mocks/electron.ts` `webContents` now has `isDestroyed()` method

### Migration Notes
- None — no breaking changes. `_flushDeltasForTesting()` is a test-only export.

---

## [2026-07-23] — Auto-resume max-turns exhaustion (program-030)

### Summary

When any provider's CLI call hits the max-turns limit (Claude CLI `error_max_turns`, Ollama/llama-server loop exhaustion), the new `AutoTurnResumer` wrapper transparently re-spawns the call with the full conversation so far (including partial assistant output) plus a higher turn budget (+10 turns per attempt). No cap on resumes — keeps going until the task finishes naturally. Applies to every provider and every feature area via a single wrapper in the composition root.

### Added
- `src/application/AutoTurnResumer.ts` — Decorator class implementing `IProviderRegistry`. Wraps the real `ProviderRegistry`, intercepts `sendMessage`, detects `isMaxTurns: true` on terminal `done`/`error` events, suppresses the terminal event, accumulates partial text + tokens + file touches, appends the partial assistant output + a "Continue where you left off" instruction, and re-spawns with a fresh `sessionId` and bumped `maxTurns`. Emits `maxTurnsResume` and `warning` events to notify the UI.
- `src/application/AutoTurnResumer.test.ts` — 6 tests covering normal forwarding, error-path auto-resume (Claude pattern), done-path auto-resume (Ollama/Llama pattern), genuine error forwarding, `abortStream` delegation, and `callStart` deduplication across attempts.
- `src/domain/types.ts` — Added `isMaxTurns?: boolean` to the `done` and `error` `StreamEvent` variants; added new `maxTurnsResume` variant `{ attempt: number; newMaxTurns: number }`. Added JSDoc on the `StreamEvent` union documenting all three new fields.
- `src/renderer/stores/streamHandler.ts` — Added `onMaxTurnsResume?` optional callback to `StreamHandlerConfig` and a `case 'maxTurnsResume'` to the event dispatch switch.
- `src/renderer/stores/streamHandler.test.ts` — Added test for `maxTurnsResume` dispatch.
- `src/infrastructure/claude-cli/ClaudeCodeClient.test.ts` — Added test asserting `isMaxTurns: false` for `error_during_execution` subtype.
- `src/infrastructure/ollama-cli/OllamaCodeClient.test.ts` — Added `isMaxTurns: true` assertion on maxTurns test; `isMaxTurns: false` on happy-path test.
- `src/infrastructure/llama-server/LlamaServerClient.test.ts` — Same assertions as Ollama.

### Changed
- `src/infrastructure/claude-cli/ClaudeCodeClient.ts` — `processStreamEvent` now emits `isMaxTurns: subtype === 'error_max_turns'` on the error event (line ~484).
- `src/infrastructure/ollama-cli/OllamaCodeClient.ts` — Added `exitReason` tracker (`'natural' | 'context-ceiling' | 'max-turns'`) before the agent loop; sets `exitReason` on context-ceiling and natural-completion breaks; passes `isMaxTurns: exitReason === 'max-turns'` on the `done` event.
- `src/infrastructure/llama-server/LlamaServerClient.ts` — Same `exitReason` pattern as Ollama.
- `src/application/index.ts` — Added `export { AutoTurnResumer } from './AutoTurnResumer'`.
- `src/main/index.ts` — After all provider registrations on the raw `ProviderRegistry`, wraps it in `new AutoTurnResumer(providerRegistry)` and passes the wrapper (`providers`) to all service constructors and the IPC handler context. Raw registry still used for `setDefaultProvider` and `resolveModelSelection` before wrapping.

### Architecture Impact
- New service: `AutoTurnResumer` in application layer — decorator around `IProviderRegistry`
- New dependency: All services that take `IProviderRegistry` now receive the `AutoTurnResumer` wrapper instead of the raw `ProviderRegistry`. The wrapper is transparent for all methods except `sendMessage` (which has the resume logic).
- New StreamEvent variant: `maxTurnsResume` — emitted by `AutoTurnResumer` during resume
- Extended StreamEvent variants: `done` and `error` now carry optional `isMaxTurns: boolean`
- New renderer callback: `onMaxTurnsResume?` in `StreamHandlerConfig`

### Migration Notes
- None — all new fields are optional. Existing code that constructs `done`/`error` events without `isMaxTurns` still compiles. The `streamHandler` switch has no exhaustive check, so the `maxTurnsResume` variant was safely ignored until the new case was added.

---

## [2026-07-19] — ChapterDetector downstream ripple + docs (program-028 SESSION-02)

### Summary

Flipped the two `ManuscriptImportService` preview assertions that counted chapters before the new Front Matter pseudo-chapter was introduced in SESSION-01. Updated the `docs/architecture/APPLICATION.md` ChapterDetector subsection to describe the three heuristics (standalone-heading guard, title-page H1 skip when H2s are present, Front Matter `index: -1` capture) and the strategy priority chain. No production code changed this session.

### Changed
- `src/application/ManuscriptImportService.test.ts` — `preview.chapters.length` assertion at line 47 (`toBe(5)` → `toBe(6)`) and the DOCX-branch assertion at line 62 (`toBe(5)` → `toBe(6)`); added a boundary assertion that `preview.chapters[0].title === 'Front Matter'` and `preview.chapters[0].index === -1` to lock the SESSION-01 behavior at the service seam
- `docs/architecture/APPLICATION.md` — ChapterDetector subsection rewritten: added a detection-strategy table (chapter pattern / headings / fallback) with the standalone-heading and title-page H1 skip rules, added a Front Matter convention paragraph covering the `index: -1` synthetic chapter, `00-front-matter/draft.md` commit slug, and the ambiguity-math exclusion

### Architecture Impact
- None — no production code change this session. The Front Matter chapter surfaced by SESSION-01 flows through `ManuscriptImportService.preview` unchanged (the service passes the `chapters` array through verbatim).

### Migration Notes
- None — behavior migration was committed in SESSION-01's entry. This session closes the downstream test ripple and the architecture-doc debt.

---

## [2026-07-19] — ChapterDetector heuristic fix (bug 6)

### Summary

Fixes the three ChapterDetector heuristic bugs recorded as bug 6 in `program-026`'s STATE: mid-prose `Chapter N …` lines used to split into phantom chapters; the markdown-heading strategy counted a title-page `# Title` as chapter 1 when `##` headings followed; and content before the first detected split (title, byline, copyright, dedication) was silently dropped. Adds a standalone-heading guard, a title-page H1 skip when an H2 appears later, and a synthetic `Front Matter` pseudo-chapter (`index: -1`) emitted before the first real split when the first split is not at line 0. The Front Matter entry is excluded from ambiguity math. Flips the three previously-pinned limitation tests and adds regression tests for each decision plus the H1-only and first-split-at-line-0 edge cases.

### Added
- `src/test/fixtures/manuscripts.ts` — `H1_ONLY_CHAPTERS` (H1-only fallback regression fixture) and `MID_PROSE_FALSE_POSITIVE` (the prose-embedded `Chapter N` fixture, promoted from an inline test string)

### Changed
- `src/application/import/ChapterDetector.ts` — Added `isStandaloneHeading` helper; gated the three pattern branches in `detectByChapterPattern` on it (Decision 1)
- `src/application/import/ChapterDetector.ts` — Rewrote `detectByHeadings` to skip the first H1 when it is the first heading AND at least one H2 appears later; H1-only manuscripts keep all H1s (Decision 2)
- `src/application/import/ChapterDetector.ts` — Rewrote `buildResult` to prepend a `Front Matter` pseudo-chapter (`index: -1`, `title: 'Front Matter'`, `startLine: 0`) when `splits[0].lineIndex > 0`; no entry is emitted when the first split is at line 0 (Decision 3)
- `src/application/import/ChapterDetector.ts` — Rewrote `detectAmbiguity` to filter `index >= 0` before the uneven-size and few-chapters rules so the Front Matter block never triggers ambiguity
- `src/application/import/ChapterDetector.test.ts` — Flipped the three pinned limitation tests (`NUMBERED_CHAPTERS` now captures front matter; `HEADING_CHAPTERS` now skips the title-page `# Étoiles Mortes`; the `MID_PROSE_FALSE_POSITIVE` line is no longer a split). Added regression tests: standalone-heading guard, title-page-H1 skip, H1-only fallback, no-empty-Front-Matter, CRLF+Front-Matter. Updated the strategy-checklist header comment.

### Architecture Impact
- No public API change. `DetectedChapter.index` now reserves `-1` for the synthetic Front Matter entry emitted before the first detected split; the type itself (`src/domain/types.ts`) is unchanged.
- No new module, no IPC channel change, no preload change, no renderer change.
- Downstream consumers (`ManuscriptImportService`, `importStore`, `ImportWizard`, `ChapterPreviewList`, preload/handlers) are index-blind beyond array position; the Front Matter row simply appears as the first row of the import preview and can be merged or removed like any other chapter. The commit slug emits `00-front-matter/draft.md` for `index: -1`, which sorts before `01-…`.

### Migration Notes
- None at the type level. ImportWizard now displays a "Front Matter" row when the source manuscript has content before its first chapter heading; users can remove or merge the row before importing. If the user removes it, no `00-…` file is written (the `removeChapter` behavior discards first-chapter content). Downstream `ManuscriptImportService.test.ts` assertions at lines 47 and 62 (using `NUMBERED_CHAPTERS`) now expect 6 chapters instead of 5; that ripple is carried to SESSION-02.

---

## [2026-07-18] — Forge program for Ollama about.json corruption

### Summary

Built Forge session program `program-027` to fix the `ToolExecutor.extractStringValue` bug that strips JSON file contents to their first inner string when Ollama- or llama-server-backed agents write to `.json` files. Reproduced against live Ollama: `qwen3.5:cloud` (3/8 corrupt) and `llama3.1:8b` (4/6 corrupt) when run with the `SPARK_METADATA_PROMPT` from `src/renderer/components/Files/AboutJsonViewer.tsx`. The model sent valid escaped JSON content as the `Write` tool's `content` argument; the recursive parse-and-extract path in `extractStringValue` walked into it and salvaged only the title, writing the bare title to disk. Claude CLI and Codex CLI are unaffected (they don't use `ToolExecutor`). No source files modified in this session — only the Forge program was created.

### Added

- `prompts/session-program/program-027/MASTER.md` — Execution protocol, crash recovery, final report shape
- `prompts/session-program/program-027/STATE.md` — Session status, dependency graph, design decisions, handoff notes scaffold
- `prompts/session-program/program-027/SESSION-01.md` — Root fix: add `raw` flag to `requireString`/`extractStringValue`; pass `raw=true` only at the Write `content` extraction site. Modifies `src/infrastructure/ollama-cli/ToolExecutor.ts`
- `prompts/session-program/program-027/SESSION-02.md` — Defense in depth: add a `.json` file guard in `executeWrite` that restores the raw argument when extraction produces non-JSON; co-locates `src/infrastructure/ollama-cli/ToolExecutor.test.ts` with four regression tests. Installs Vitest if program-026 has not shipped its harness yet
- `prompts/session-program/program-027/SESSION-03.md` — Renderer-only: tighten `SPARK_METADATA_PROMPT` in `src/renderer/components/Files/AboutJsonViewer.tsx` to require valid JSON output, name preserved canonical fields, and forbid prose wrapping
- `prompts/session-program/program-027/input-files/REPRODUCTION_NOTES.md` — Source material: symptom, trigger path, root cause, reproduction rates, raw arg dump, required fix, scope decisions

### Architecture Impact

- None — no source files modified in this session. The 3 sessions in program-027, when executed, will affect M07 (ollama-cli `ToolExecutor`), transitively benefit M07-adjacent (llama-server via shared `ToolExecutor`), and one M10 renderer string. No new IPC channels, stores, or modules.

### Migration Notes

none — no source changes this session; downstream migrations (if any) are documented inside each SESSION-NN.md.

---

## [2026-07-13] — Deployment prep: release notes, README update, website rebuild

### Summary

Executed the full deployment prep pipeline for v0.9.0. Generated `RELEASE_NOTES.md` cataloging all 33 commits since v0.8.0 — 3 feature groups (Query Manager, WebSearch, query auto-populate), 3 improvement groups, 9 Codex CLI bug fixes, 2 documentation items. Updated `README.md` with pipeline 14→15 phases, Query Manager and WebSearch features, expanded Quill role. Rebuilt all 6 GitHub Pages HTML files — version v0.9.0, 2 new feature cards on landing page, updated stats (197 files, 142 IPC channels, 15 phases, 25 stores), 3 new changelog highlight cards, 21 new changelog entries, 2 new press kit differentiator cards, evaluation page phase count corrected.

### Added

- `RELEASE_NOTES.md` — Release notes for v0.9.0 with categorized changes, highlights, and full commit log
- `docs/releases/v0.9.0-RELEASE_NOTES.md` — Archive copy of v0.9.0 release notes

### Changed

- `README.md` — Pipeline phase count 14→15; "Pitch to Published" bullet includes query letters; Quill agent description expanded; Ship stage row updated; 2 new "What Else Is In The Box" items (Query Manager, Web search)
- `docs/index.html` — Version v0.9.0; meta description 15 phases; Quill agent card updated; pipeline heading 15 phases; Ship stage includes Query Agents chip; 2 new feature cards (Query Manager, Web search)
- `docs/architecture.html` — Version v0.9.0; file count 170→197; dependency graph added QueryService; source tree added QueryService.ts + WebSearcher + QueryManager components; IPC channels 131→142; component groups 24→25
- `docs/changelog.html` — Version v0.9.0; stats updated (99 entries, 197 files, 35+ bug fixes); 3 new highlight cards (Query Manager, WebSearch, Codex CLI hardening); 21 new changelog entries
- `docs/evaluation.html` — Version v0.9.0; evaluator disclosure phase count 14→15
- `docs/press.html` — Version v0.9.0; OG description 15 phases + 10 published novels; Quill description includes query letters; 2 new differentiator cards (Query Manager, Web search); By The Numbers updated (15 phases, 142 IPC, 197 files, ~50K LOC); quotable line "Fifteen phases"
- `docs/contact.html` — Version v0.9.0; footer tagline "Fifteen phases"

### Architecture Impact

None — no source code changes. All changes are to documentation and website HTML files only.

### Migration Notes

None — no breaking changes, schema migrations, or renamed IPC channels.

---

## [2026-07-13] — Codex CLI standalone_web_search flag

### Summary

The Codex CLI's native `web_search` tool must be explicitly enabled via `--enable standalone_web_search` on each `codex exec` spawn. The prior session's Codex `web_search` work wired up event parsing and tool-name recognition but missed adding the CLI flag, so the tool was never actually offered to the model. This small change passes the flag on every Codex CLI invocation, completing cross-provider WebSearch parity (Claude CLI, Ollama, llama-server, and Codex).

### Changed
- `src/infrastructure/codex-cli/CodexCliClient.ts` — Added `'--enable', 'standalone_web_search'` to the `args` array in `runCodexAttempt()` (line ~390). Always on; the CLI only activates its `web_search` tool when the agent prompt requests research (e.g. Quill's Query Manager prompts).

### Architecture Impact
- Codex CLI now has functional WebSearch parity with the other providers; prior Codex `web_search` parsing code in `extractToolInfo` / `normalizeToolName` was already in place but inert without the flag.

### Migration Notes
None — additive change, no behavior change for agents that don't request web search.

---

## [2026-07-12] — WebSearch for all CLIs + Query Manager activity in CLI panel

### Summary

All model providers (Ollama, llama-server, Codex) now support WebSearch for query-manager research. Previously only Claude CLI had web search capabilities. Additionally, all Query Manager streaming activity (research, generate letter, fill field) now broadcasts to the CLI Activity panel via `chat:streamEvent`, so users can monitor Quill's CLI calls alongside all other agent activity.

### Added
- `src/infrastructure/ollama-cli/WebSearcher.ts` — DuckDuckGo HTML-based web search executor for Ollama/llama-server agents (no API key, best-effort)
- `src/infrastructure/ollama-cli/tools.ts` — Added `WebSearch` tool definition to `OLLAMA_TOOLS`
- `src/infrastructure/ollama-cli/ToolExecutor.ts` — Added `executeWebSearch()` case and `getWebSearcher()` lazy singleton
- `src/domain/types.ts` — Added `'query'` to `StreamEventSource` union

### Changed
- `src/infrastructure/ollama-cli/OllamaCodeClient.ts` — Tool event extraction now includes `query`/`q` argument names for WebSearch call events
- `src/infrastructure/llama-server/LlamaServerClient.ts` — Tool event extraction now includes `query`/`q` argument names for WebSearch call events
- `src/infrastructure/codex-cli/CodexCliClient.ts` — `extractToolInfo` recognizes `web_search`/`websearch` item types; `normalizeToolName` returns `'WebSearch'`; `extractToolFilePath` returns the `action.query`/`query` field for web search items
- `src/infrastructure/claude-cli/StreamSessionTracker.ts` — `inferStage` treats `WebSearch` as a reading-stage tool (same as Read/LS)
- `src/main/ipc/handlers.ts` — Query handlers now broadcast stream events to both `query:onStream` and `chat:streamEvent` channels; each handler generates a unique `callId` for the CLI Activity panel
- `src/infrastructure/ollama-cli/index.ts` — Exported `WebSearcher`

### Architecture Impact
- Cross-provider capability parity: Ollama, llama-server, and Codex CLIs all support WebSearch
- Query Manager events now visible in CLI Activity panel via `chat:streamEvent` (previously only `query:onStream`)
- `StreamEventSource` union gains `'query'` value; CLI Activity store filters these like any other call

### Migration Notes
None — additions are backward compatible. Existing `query:onStream` channel still works for the query store; `chat:streamEvent` is a parallel broadcast for CLI Activity.

---

## [2026-07-12] — Query Manager auto-populate and per-field AI fill

### Summary

Quill can now research and auto-populate submission targets in bulk using web search, and any individual field on a target can be AI-filled on demand. This eliminates manual data entry for the Query Manager.

### Added
- `src/renderer/components/QueryManager/ResearchPanel.tsx` — Streaming panel showing Quill's research progress with "Research again" button
- `src/domain/types.ts` — Added `QueryFillableField`, `QueryResearchResult`, `QueryFieldFillResult` types
- `src/domain/interfaces.ts` — Added `researchTargets()` and `fillTargetField()` to `IQueryService`
- `src/application/QueryService.ts` — Added `researchTargets()` and `fillTargetField()` methods with `buildResearchPrompt()`, `buildFieldFillPrompt()`, `fieldToLabel()` helpers
- `src/main/ipc/handlers.ts` — Added `query:researchTargets` and `query:fillTargetField` IPC handlers
- `src/preload/index.ts` — Added `researchTargets` and `fillTargetField` to query bridge namespace
- `src/renderer/stores/queryStore.ts` — Added `researchTargets`, `fillTargetField` actions + `isResearching`, `researchBuffer`, `fillingFor` state
- `agents/QUILL.md` — Added Phase 7 (target research & field fill), updated Phase 6 personalization, updated Red Lines, added Query Tracker to Files Owned table

### Changed
- `src/infrastructure/claude-cli/ClaudeCodeClient.ts` — Added `WebSearch` to `--allowedTools` argument
- `src/renderer/components/QueryManager/QueryManagerView.tsx` — Added "Research Targets" button and ResearchPanel integration
- `src/renderer/components/QueryManager/TargetCard.tsx` — Added per-field AI fill buttons (`AiFillButton`), restructured info display to structured field rows

### Architecture Impact
- New IPC channels: `query:researchTargets`, `query:fillTargetField`
- CLI tool access: `WebSearch` now available to all agents (not just Quill)
- Agent behavioral change: Quill can now use web search for target research and query letter personalization

### Migration Notes
None — all additions are backward compatible. Existing query tracker files are unchanged.

---

## [2026-07-12] — PipelineSpine integration + pipeline detection for query-agents

### Summary

Integrated the `query-agents` phase into the PipelineSpine UI: added it to the SHIP stage, wired the phase click to navigate to the QueryManagerView instead of the workspace, and added `isPhaseComplete` detection via `source/query-tracker.md`. All architecture docs updated.

### Changed
- `src/application/PipelineService.ts` — Added `case 'query-agents'` to `isPhaseComplete` checking `source/query-tracker.md` via `hasSubstantiveFile`
- `src/renderer/components/PipelineSpine/stages.ts` — Added `'query-agents'` to SHIP stage phase IDs (now 3 phases: build, publish, query-agents)
- `src/renderer/components/PipelineSpine/PipelineSpine.tsx` — Intercepted `query-agents` phase click: navigates to `query-manager` view via `useViewStore` instead of `selectPhase`
- `docs/architecture/ARCHITECTURE.md` — Updated last-updated, added queryStore + QueryManager/ + PipelineSpine/ to source tree, added query-tracker.md + query-letters/ to book directory structure
- `docs/architecture/DOMAIN.md` — Updated last-updated, fixed IQueryService status from planned to implemented
- `docs/architecture/APPLICATION.md` — Updated last-updated
- `docs/architecture/IPC.md` — Updated last-updated
- `docs/architecture/RENDERER.md` — Updated last-updated

### Architecture Impact
- New pipeline phase clickable behavior: `query-agents` phase navigates to `query-manager` view, all other phases select in workspace
- PipelineSpine SHIP stage now has 3 phases (build, publish, query-agents)
- `markPhaseComplete` for `query-agents` was already in place from SESSION-01 (creates `source/query-tracker.md` stub)

### Migration Notes
- None — existing books show `query-agents` as `locked` until `publish` is complete. No breaking changes.

---

## [2026-07-12] — QueryManagerView, components, IconRail entry, view routing

### Summary

Built the full Query Manager UI: 5 React components (QueryManagerView, TargetCard, AddTargetForm, LetterPreview, FilterBar), added `'query-manager'` to ViewId union, added `'mail'` icon, added IconRail entry with book requirement, wired QueryManagerView into AppLayout's ViewContent.

### Added
- `src/renderer/components/QueryManager/QueryManagerView.tsx` — Book-scoped view: tracker load on mount, stats summary, filtered target list, add-target form toggle, letter preview modal
- `src/renderer/components/QueryManager/TargetCard.tsx` — Target card with status badge, inline status dropdown, generate/regenerate/view letter buttons, remove action
- `src/renderer/components/QueryManager/AddTargetForm.tsx` — Form with name, type, contact, method, link, personalization notes, general notes
- `src/renderer/components/QueryManager/LetterPreview.tsx` — Modal overlay for viewing/editing a query letter with save support
- `src/renderer/components/QueryManager/FilterBar.tsx` — Filter selectors by method, status, and type with clear-filters action

### Changed
- `src/renderer/stores/viewStore.ts` — Added `'query-manager'` to ViewId union
- `src/renderer/components/common/Icon.tsx` — Added `'mail'` to IconName union and `mail` envelope path to ICON_PATHS
- `src/renderer/components/Rail/IconRail.tsx` — Added `'query-manager'` to RailView type, added rail item with `mail` icon and `needsBook: true`
- `src/renderer/components/Layout/AppLayout.tsx` — Imported QueryManagerView, added always-mounted hidden-when-inactive div in ViewContent

### Architecture Impact
- New view ID: `'query-manager'` in viewStore and RailView
- New icon: `'mail'` in Icon.tsx
- New component group: `QueryManager/` (5 files)
- New IconRail entry after Exports

### Migration Notes
- None — purely additive. Persisted view state unaffected (new view ID, no legacy mapping needed).

---

## [2026-07-12] — Query Manager renderer store (queryStore)

### Summary

Created the `queryStore` Zustand store for the query management feature. Manages tracker/letter state for the active book, calls the `window.novelEngine.query.*` preload bridge, and exposes actions for target CRUD, letter generation streaming, and letter file I/O. All mutations auto-reload the tracker after completion.

### Added
- `src/renderer/stores/queryStore.ts` — Zustand store with tracker/letters/loading/generating/streamBuffer state. Actions: load, addTarget, updateTargetStatus, removeTarget, generateLetter, readLetter, saveLetter, clear, initStreamListener

### Architecture Impact
- New Zustand store: `queryStore` (`useQueryStore`)
- New stream listener: subscribes to `query:onStream` push events via `window.novelEngine.query.onStream`

### Migration Notes
- None — purely additive. No existing stores modified.

---

## [2026-07-12] — Composition root wiring + Quill Phase 6 prompt

### Summary

Cleaned up the composition root to use a named `queryService` variable instead of inline instantiation. Added Phase 6 (Personalized Query Letters) to `agents/QUILL.md` — covers target context, personalization rules, and output path for per-target query letter generation.

### Changed
- `src/main/index.ts` — Moved `new QueryService(fs, chat)` to named variable `queryService` (line 647), passed as `query: queryService` to handlers
- `agents/QUILL.md` — Added Phase 6: Personalized Query Letters section between Phase 5 and Relationship to Other Agents

### Architecture Impact
- Agent prompt change: QUILL.md now has Phase 6 — personalized per-target query letter generation with specific output path `source/query-letters/{target-slug}.md`

### Migration Notes
- None — the inline instantiation from SESSION-03 is replaced by a named variable. No behavioral change.

---

## [2026-07-12] — IPC handlers and preload bridge for query namespace

### Summary

Wired `QueryService` into the IPC layer: 9 new channels under `query:*` namespace (8 invoke + 1 push event for streaming), `query` namespace on the preload bridge with 9 methods. Composition root wiring (instantiation + injection) was done inline to satisfy the type checker since the handler services object now requires `IQueryService`.

### Added
- `src/main/ipc/handlers.ts` — `IQueryService` import, `query` in services param, 9 IPC handlers (loadTracker, saveTracker, addTarget, updateTargetStatus, removeTarget, generateLetter, listLetters, readLetter, saveLetter)
- `src/preload/index.ts` — Query type imports, `query` namespace with 9 methods (8 invoke + onStream listener)
- `src/main/index.ts` — `QueryService` import + inline instantiation `new QueryService(fs, chat)` in registerIpcHandlers call

### Architecture Impact
- New IPC channels: `query:loadTracker`, `query:saveTracker`, `query:addTarget`, `query:updateTargetStatus`, `query:removeTarget`, `query:generateLetter`, `query:listLetters`, `query:readLetter`, `query:saveLetter`
- New push event: `query:onStream` (StreamEvent from query:generateLetter)
- New preload namespace: `window.novelEngine.query`
- New composition root wiring: `QueryService(fs, chat)`

### Migration Notes
- None — purely additive. Existing code unaffected.

---

## [2026-07-12] — QueryService implementation: tracker I/O, CRUD, letter generation

### Summary

Implemented `QueryService` in the application layer. Parses/serializes `source/query-tracker.md` (markdown with `## [Name] — {Status}` sections), manages `source/query-letters/` directory, and generates personalized query letters by creating a Quill conversation and streaming via `IChatService.sendMessage`. Simplified constructor from 5 deps to 2 (IFileSystemService, IChatService) since chat service already handles context assembly internally.

### Added
- `src/application/QueryService.ts` — Full `IQueryService` implementation: tracker parsing/serialization, target CRUD, query letter generation via Quill, letter file management
- `src/application/index.ts` — Added `QueryService` barrel export

### Architecture Impact
- New service: `QueryService` (M08 application layer)
- Dependencies: `IFileSystemService`, `IChatService` (injected in composition root — wiring in SESSION-04)

### Migration Notes
- None — service exists but is not yet wired into the composition root or IPC handlers.

---

## [2026-07-12] — Query Manager domain types and pipeline phase registration

### Summary

Added the domain layer foundation for the query management system: new `PipelinePhaseId` value `'query-agents'` (15th phase, after `publish`), six new query types (`QueryTargetType`, `QueryStatus`, `QuerySubmissionMethod`, `QueryTarget`, `QueryTracker`, `QueryLetter`), the `IQueryService` interface, and two new Quill quick actions for query research. Also fixed the exhaustiveness guard in `PipelineService.markPhaseComplete` to handle the new phase.

### Added
- `src/domain/types.ts` — `QueryTargetType`, `QueryStatus`, `QuerySubmissionMethod`, `QueryTarget`, `QueryTracker`, `QueryLetter` types after the Revision Queue section
- `src/domain/interfaces.ts` — `IQueryService` interface with 9 methods: `loadTracker`, `saveTracker`, `addTarget`, `updateTargetStatus`, `removeTarget`, `generateQueryLetter`, `listQueryLetters`, `readQueryLetter`, `saveQueryLetter`
- `src/domain/constants.ts` — `'query-agents'` entry in `PIPELINE_PHASES` (Quill agent, 15th phase)
- `src/domain/constants.ts` — `'query-agents'` entry in `PHASE_OUTPUT_FILES` mapping to `['source/query-tracker.md']`
- `src/domain/constants.ts` — Two new Quill quick actions: 'Analyze for queries' and 'Find agents for this book'

### Changed
- `src/domain/types.ts` — `PipelinePhaseId` union extended with `| 'query-agents'` (14 → 15 values)
- `src/application/PipelineService.ts` — `markPhaseComplete` switch: added `case 'query-agents'` to satisfy exhaustiveness guard (creates stub `source/query-tracker.md`)

### Architecture Impact
- New pipeline phase: `'query-agents'` (15th phase, after `'publish'`)
- New service interface: `IQueryService` (implementation pending in SESSION-02)
- Quill quick actions expanded from 4 to 6 entries

### Migration Notes
- None — the new phase is additive. Existing books without `source/query-tracker.md` will show `query-agents` as locked until `publish` is confirmed.

---

## [2026-07-02] — Increase context ceiling + add compaction for Ollama/llama-server

### Summary

Large-context models (e.g., `kimi-k2.6:cloud` with 262K tokens) were hitting the 125K hard `MAX_CALL_CONTEXT_TOKENS` cap and the 90% context-ceiling in `OllamaCodeClient`/`LlamaServerClient`, causing the agent loop to break mid-task. Raised the global cap to 250K, softened the ceiling to 98%, added proactive compaction of old tool results at the 80% threshold, and integrated `compactToolHistory` from `contextCompactor` (was never imported) so the loop only stops after compaction fails.

### Changed
- `src/domain/constants.ts` — `MAX_CALL_CONTEXT_TOKENS` raised from `125_000` to `250_000`
- `src/infrastructure/ollama-cli/OllamaCodeClient.ts` — `contextCeiling` raised from 90% to 98%; added 80% compaction threshold that triggers `compactToolHistory` before hard-ceiling check
- `src/infrastructure/llama-server/LlamaServerClient.ts` — same ceiling/compaction changes as OllamaCodeClient
- `src/infrastructure/ollama-cli/contextCompactor.ts` — now imported by both OllamaCodeClient and LlamaServerClient

### Architecture Impact
- `MAX_CALL_CONTEXT_TOKENS` increased to 250K to match modern large-context models.
- Both Ollama and llama-server agents now compact old tool results and assistant messages when context exceeds 80% of window, rather than breaking at 90%.

### Migration Notes
None

---

## [2026-03-29] — Architecture Engine readme

### Summary

Wrote `prompts/meta/architecture-engine/readme.md` explaining what the architecture engine (Forge) does in plain language. Covers purpose, workflow, output structure, and when to use it. Notes the Opus requirement.

### Changed
- `prompts/meta/architecture-engine/readme.md` — Replaced empty heading with full explainer

### Architecture Impact
None — documentation only, no source code changes.

### Migration Notes
None

---

## [2026-03-29] — Sidebar bookshelf + FilesView tabs

### Summary

Restructured the UI in two ways: (1) FilesView's 2-tab layout (Files | Motif Ledger) replaced with 5 category tabs (Source, Chapters, Agents, Explorer, Motif Ledger), each rendering its panel directly without the StructuredBrowser/CollapsibleSection wrappers; (2) Sidebar's BookSelector dropdown + FileTree replaced with a permanently visible BookPanel component featuring an icon toolbar and scrollable book cards.

### Added

- `src/renderer/components/Sidebar/BookPanel.tsx` — Persistent bookshelf: icon toolbar (New Book, Shelved Pitches, Archived Books, Manage Series, Import), scrollable book cards with cover/title/status/wordcount/archive, series grouping via SeriesGroup. Migrates all data loading and management logic from BookSelector.
- `src/renderer/components/Sidebar/ImportChoiceModal.tsx` — Modal with two card choices: Single Book import or Series import.

### Changed

- `src/renderer/components/Files/FilesView.tsx` — 2-tab (Files | Motif Ledger) → 5-tab (Source, Chapters, Agents, Explorer, Motif Ledger). Browser mode renders tab-specific panels directly. Reader/editor mode unchanged. Removed StructuredBrowser import, added direct SourcePanel/ChaptersPanel/AgentOutputPanel imports.
- `src/renderer/components/Layout/Sidebar.tsx` — Removed BookSelector + FileTree. Replaced with BookPanel. PitchHistory capped at max-h-48.
- `src/renderer/tours/tourDefinitions.ts` — `welcome-file-tree` step retargeted from `[data-tour="file-tree"]` to `[data-tour="sidebar-nav"]` with updated body text.

### Removed

- `src/renderer/components/Files/StructuredBrowser.tsx` — Decomposed into individual tabs in FilesView.
- `src/renderer/components/Files/CollapsibleSection.tsx` — No longer used by any component.
- `src/renderer/components/Sidebar/FileTree.tsx` — Replaced by Explorer tab in FilesView.
- `src/renderer/components/Sidebar/BookSelector.tsx` — Replaced by BookPanel.

### Architecture Impact

- No new IPC channels, stores, or services.
- No domain/infrastructure/application changes.
- Tour target changed: `data-tour="file-tree"` removed from DOM, `welcome-file-tree` step retargeted.
- `data-tour="book-selector"` preserved on BookPanel root element.

### Migration Notes

None — renderer-only restructuring, no breaking API changes.

---

## [2026-03-28] — batch-find-replace feature (Sessions 01–04)

### Summary

Adds a bulk Find & Replace feature scoped to all chapter draft files in a book. Authors can search with literal or regex patterns, preview per-chapter match locations with inline highlighting, selectively apply replacements, and rely on automatic version snapshots (source='user') for safe revert. The feature is surfaced via a three-phase modal accessible from the FilesView header. No new Zustand store — all modal state is local.

### Added

- `src/domain/types.ts` — Added `FindReplaceOptions`, `FindReplaceMatchLocation`, `FindReplacePreviewItem`, `FindReplacePreviewResult`, `FindReplaceApplyResult` under new `// === Find & Replace ===` section
- `src/domain/interfaces.ts` — Added `IFindReplaceService` with `preview()` and `apply()` methods; added 3 type imports (`FindReplaceApplyResult`, `FindReplaceOptions`, `FindReplacePreviewResult`) to the import block
- `src/application/FindReplaceService.ts` — New: implements `IFindReplaceService`. Module-level `buildRegex()` helper. `preview()` scans `chapters/*/draft.md`, caps match locations at 20/file, sorts by match count descending. `apply()` snapshots before write (source='user'), skips files with no matches
- `src/renderer/components/Files/FindReplaceModal.tsx` — New: fixed overlay modal with three phases (input/preview/result). Sub-components: `InputSection`, `ToggleButton`, `PreviewSection`, `ChapterMatchRow`, `MatchLine`, `ResultSection`

### Changed

- `src/main/index.ts` — Imported `FindReplaceService`; instantiated `findReplace = new FindReplaceService(fs, version)` after `version`; added `findReplace` to `registerIpcHandlers(...)` call
- `src/main/ipc/handlers.ts` — Added `IFindReplaceService` to interface imports; added `FindReplaceApplyResult`, `FindReplaceOptions`, `FindReplacePreviewResult` to type imports; extended `services` parameter type; registered `findReplace:preview` and `findReplace:apply` handlers at end of function body
- `src/preload/index.ts` — Added `FindReplaceApplyResult`, `FindReplaceOptions`, `FindReplacePreviewResult` to type imports; added `findReplace: { preview, apply }` namespace before `helper`
- `src/renderer/components/Files/FilesHeader.tsx` — Added `onFindReplace?: () => void` to `FilesHeaderProps`; added "⇄ Find & Replace" button before the view mode switcher group
- `src/renderer/components/Files/FilesView.tsx` — Imported `FindReplaceModal`; added `showFindReplace` state; passed `onFindReplace` to `FilesHeader`; mounted `FindReplaceModal` conditionally before root closing div

### Architecture Impact

- New service: `FindReplaceService` → `IFileSystemService` + `IVersionService`
- New IPC channels: `findReplace:preview`, `findReplace:apply`
- New preload namespace: `window.novelEngine.findReplace.{ preview, apply }`

### Migration Notes

None — no schema changes, no renamed channels, no breaking changes.

---

## [2026-03-28] — Deployment Prep: release notes, README update, website rebuild

### Summary

Executed the full deployment prep pipeline. Generated `RELEASE_NOTES.md` (v0.6.0) cataloging all changes since v0.5.8 — 25 commits, 132 files changed, 4 new features. Updated `README.md` with Series Bible, Series Import, In-App Helper, Guided Tours & Tooltips features; corrected file count (136→158), store count (17→20); added new infrastructure/application/component/store entries to the source tree. Rebuilt all 6 GitHub Pages HTML files — updated version to v0.6.0, added 4 feature cards to landing page, updated stats (158 files, 20 stores, ~44K LOC), added 5 new changelog entries to changelog.html, updated architecture.html source tree and dependency graph.

### Added
- `RELEASE_NOTES.md` — Release notes for v0.6.0 with categorized changes, highlights, and full commit log

### Changed
- `README.md` — Added 4 new Key Features sections (Series Bible, Series Import, In-App Helper, Guided Tours & Tooltips); updated source tree with series/, HelperService, SeriesImportService, 4 new stores, 4 new component directories, tours/; corrected counts (158 files, 20 stores)
- `docs/index.html` — Version v0.6.0; added 4 feature cards (Series Bible, Series Import, In-App Helper, Guided Tours & Tooltips)
- `docs/architecture.html` — Version v0.6.0; 158 files; added series/ to infra, HelperService + SeriesImportService to app, updated stores (20), hooks (6), component groups (16), added tours/; updated dependency graph
- `docs/changelog.html` — Version v0.6.0; 63 entries; added 5 new entries + 3 new highlights
- `docs/press.html` — Version v0.6.0; updated stats (158 files, ~44K LOC, 20 stores)
- `docs/contact.html` — Version v0.6.0
- `docs/evaluation.html` — Version v0.6.0

### Architecture Impact
None — documentation and website assets only, no source code changes.

### Migration Notes
None

---

## [2026-03-28] — Add in-app Helper agent (floating help chat)

### Summary

Added a non-creative Helper agent accessible via a floating chat bubble in the bottom-right corner of the app. The helper uses a comprehensive user guide as its knowledge base and answers questions about Novel Engine features, workflows, agents, troubleshooting, and more. The helper conversation persists across book switches and view navigation.

### Added
- `src/domain/types.ts` — Added `'Helper'` to `AgentName`, excluded from `CreativeAgentName`, added `'helper'` to `ConversationPurpose`
- `src/domain/constants.ts` — Added `Helper` entry to `AGENT_REGISTRY` (blue-500, 2K thinking, 5 max turns), `HELPER_SLUG = '__helper__'` constant, `Helper` in `AGENT_RESPONSE_BUFFER`
- `src/domain/interfaces.ts` — Added `IHelperService` interface (sendMessage, getOrCreateConversation, getMessages, abortStream, resetConversation)
- `agents/HELPER.md` — Helper agent system prompt with behavior rules and conversation style
- `docs/USER_GUIDE.md` — Comprehensive 16-section user guide covering all features
- `src/application/HelperService.ts` — Implements `IHelperService`. Loads agent prompt + user guide, manages persistent conversation, delegates to CLI via `IProviderRegistry`
- `src/renderer/stores/helperStore.ts` — Zustand store for helper panel visibility, conversation, messages, streaming state
- `src/renderer/components/Helper/HelperButton.tsx` — Fixed-position floating help button (bottom-right)
- `src/renderer/components/Helper/HelperPanel.tsx` — Slide-up chat panel with header, message list, and input
- `src/renderer/components/Helper/HelperMessageList.tsx` — Scrollable message list with streaming, thinking, and empty state support
- `src/main/bootstrap.ts` — Added `ensureUserGuide()` function to copy USER_GUIDE.md to userData on every startup

### Changed
- `src/main/index.ts` — Instantiates `HelperService` in composition root, passes to IPC handlers, calls `ensureUserGuide` on startup
- `src/main/ipc/handlers.ts` — Added 5 `helper:*` IPC channels (getOrCreateConversation, getMessages, send, abort, reset)
- `src/preload/index.ts` — Added `helper` namespace to preload bridge API
- `src/renderer/components/Layout/AppLayout.tsx` — Added HelperButton, HelperPanel, and helper stream listener
- `src/renderer/components/Chat/ChatModal.tsx` — Added `'helper'` entry to `PURPOSE_LABELS` Record
- `forge.config.ts` — Added `./docs` to `extraResource` for packaged builds

### Architecture Impact
- New type union member: `'Helper'` in `AgentName`, `'helper'` in `ConversationPurpose`
- New constant: `HELPER_SLUG = '__helper__'`
- New interface: `IHelperService` in domain
- New service: `HelperService` in application layer
- New IPC channels: `helper:getOrCreateConversation`, `helper:getMessages`, `helper:send`, `helper:abort`, `helper:reset`
- New Zustand store: `helperStore`
- New components: `Helper/HelperButton`, `Helper/HelperPanel`, `Helper/HelperMessageList`
- New dependency: `HelperService` → `ISettingsService`, `IAgentService`, `IDatabaseService`, `IFileSystemService`, `IProviderRegistry`, `StreamManager`

### Migration Notes
None — no breaking changes. The new `'helper'` ConversationPurpose value and `'Helper'` AgentName are additive.

---

## [2026-03-28] — Onboarding Guide & Tooltips — SESSION-05: Polish, edge cases & documentation

### Summary

Final polish for the onboarding/tooltip system. Tooltips are now suppressed during active guided tours to prevent visual clutter. GuidedTourOverlay handles window resize and element resize (sidebar collapse/expand) via `resize` event listener and `ResizeObserver`. Accessibility improvements: `aria-modal`, `aria-live="polite"` on step body, `aria-describedby` on tooltip triggers, auto-focus on Next button. Added a help "?" button in the sidebar header with a popover to launch tours on demand. Updated all architecture documentation.

### Changed
- `src/renderer/components/common/Tooltip.tsx` — Suppress tooltips during active tours via `useTourStore`; added `aria-describedby` with `useId()`; added `id` to tooltip portal
- `src/renderer/components/common/GuidedTourOverlay.tsx` — Window resize listener; `ResizeObserver` on target element; `aria-modal="true"`; `aria-live="polite"` on step body; auto-focus Next button via ref
- `src/renderer/components/Layout/Sidebar.tsx` — Added `HelpButton` component with "?" icon and popover for launching Welcome Tour and Pipeline Guide
- `docs/architecture/ARCHITECTURE.md` — Updated source tree with tourStore, tours/, common/, useTooltip.ts
- `docs/architecture/RENDERER.md` — Updated Tooltip, GuidedTourOverlay, and Sidebar descriptions

### Architecture Impact
- No new IPC channels, stores, or infrastructure changes
- Tooltip suppression reads existing tourStore state — no new business logic
- Help button uses existing `startTour()` action

### Migration Notes
- None

---

## [2026-03-28] — Onboarding Guide & Tooltips — SESSION-03: Wire tours into app, auto-launch

### Summary

Wired the guided tour system into the app. `TourManager` hydrates the tour store from settings on mount. `TourOverlayRenderer` conditionally renders `GuidedTourOverlay` when a tour is active. The welcome tour auto-launches after onboarding via a 500ms delayed `startTour('welcome')`. Settings now has a "Guided Tours" section with replay buttons for all three tours, showing green checkmarks for completed ones.

### Changed
- `src/renderer/components/Layout/AppLayout.tsx` — Added `TourManager` + `TourOverlayRenderer` components; imports for tourStore, settingsStore, TOUR_DEFINITIONS, GuidedTourOverlay
- `src/renderer/components/Onboarding/OnboardingWizard.tsx` — Auto-launches welcome tour after `navigate('chat')` with 500ms delay
- `src/renderer/components/Settings/SettingsView.tsx` — Added `GuidedToursSection` with replay buttons for all 3 tours, green checkmarks for completed

### Architecture Impact
- No new IPC channels, stores, or infrastructure changes
- Tour lifecycle fully contained in renderer layer

### Migration Notes
- None

---

## [2026-03-28] — Onboarding Guide & Tooltips — SESSION-04: Tooltips everywhere

### Summary

Added contextual tooltips to 14 components across the renderer. Every sidebar button, pipeline phase, nav item, chat control, file view toggle, and window control now has a descriptive tooltip. NavButton and PhaseRow converted to `forwardRef` to support Tooltip's `cloneElement` ref merging. No business logic changes — purely presentational.

### Changed
- `src/renderer/components/Layout/Sidebar.tsx` — Import Tooltip; wrap each NavButton with placement="right" tooltips; convert NavButton to forwardRef
- `src/renderer/components/Layout/TitleBar.tsx` — Tooltips on minimize/maximize/close buttons
- `src/renderer/components/Sidebar/HotTakeButton.tsx` — Tooltip: "Get Ghostlight's unfiltered first impression"
- `src/renderer/components/Sidebar/AdhocRevisionButton.tsx` — Tooltip: "Start a one-off revision session"
- `src/renderer/components/Sidebar/VoiceSetupButton.tsx` — Tooltip: "Set up your writing voice profile"
- `src/renderer/components/Sidebar/CliActivityButton.tsx` — Tooltip: "View active and recent AI agent activity"
- `src/renderer/components/Sidebar/RevisionQueueButton.tsx` — Tooltip: "Open the automated revision queue"
- `src/renderer/components/Sidebar/PipelineTracker.tsx` — Tooltip per phase row showing agent + description; convert PhaseRow to forwardRef
- `src/renderer/components/Chat/ChatInput.tsx` — Tooltip on send button
- `src/renderer/components/Chat/QuickActions.tsx` — Tooltip on quick actions trigger
- `src/renderer/components/Chat/ThinkingBudgetSlider.tsx` — Tooltip on label and reset button
- `src/renderer/components/Files/FilesHeader.tsx` — Tooltips on browser/reader view mode buttons

### Architecture Impact
- None — purely presentational changes. No new state, IPC channels, or stores.

### Migration Notes
- None

---

## [2026-03-28] — Onboarding Guide & Tooltips — SESSION-02: Tour definitions, store, and data-tour attributes

### Summary

Created the three guided tour content definitions (welcome, first-book, pipeline-intro), a Zustand store for tour lifecycle management, and added `data-tour` attributes to 8 existing components for spotlight anchoring. The tour store persists completion state through the existing `settings:update` IPC channel.

### Added
- `src/renderer/tours/tourDefinitions.ts` — Tour step arrays for 3 tours: welcome (6 steps), first-book (3 steps), pipeline-intro (7 steps)
- `src/renderer/stores/tourStore.ts` — Zustand store: `activeTourId`, `completedTours`, `hydrate`, `startTour`, `completeTour`, `dismissTour`, `resetTour`

### Changed
- `src/renderer/components/Layout/Sidebar.tsx` — Added `data-tour="sidebar-nav"` and `data-tour="file-tree"`
- `src/renderer/components/Layout/AppLayout.tsx` — Added `data-tour="main-content"` to `<main>`
- `src/renderer/components/Sidebar/BookSelector.tsx` — Added `data-tour="book-selector"`
- `src/renderer/components/Sidebar/PipelineTracker.tsx` — Added `data-tour="pipeline-tracker"` and per-phase `data-tour="pipeline-phase-{id}"`
- `src/renderer/components/Chat/ChatView.tsx` — Added `data-tour="chat-view"`
- `src/renderer/components/Chat/ChatInput.tsx` — Added `data-tour="chat-input"`
- `src/renderer/components/Chat/QuickActions.tsx` — Added `data-tour="quick-actions"`

### Architecture Impact
- New store: `tourStore` (persists via existing `settings:update` channel)
- New directory: `src/renderer/tours/`
- 8 components gained inert `data-tour` attributes — zero behavioral change

### Migration Notes
- None

---

## [2026-03-28] — Onboarding Guide & Tooltips — SESSION-01: Foundation types and components

### Summary

Added the domain types and renderer foundation for the guided tour and tooltip system. New types (`TourId`, `TourStep`, `TourStepPlacement`, `TourState`) define the tour data model. A reusable `Tooltip` component renders via React portal with configurable placement, delay, and arrow. A `GuidedTourOverlay` component provides a spotlight-based tour engine with clip-path cutouts, keyboard navigation, and step-by-step popovers. `AppSettings` extended with `completedTours` to persist tour completion state.

### Added
- `src/renderer/hooks/useTooltip.ts` — Hook for tooltip positioning via `getBoundingClientRect`, configurable delays, viewport edge clamping
- `src/renderer/components/common/Tooltip.tsx` — Portal-based tooltip with arrow, fade+slide animation, multi-line support
- `src/renderer/components/common/GuidedTourOverlay.tsx` — Spotlight overlay with CSS clip-path, step navigation (keyboard + buttons), view auto-navigation

### Changed
- `src/domain/types.ts` — Added `TourId`, `TourStepPlacement`, `TourStep`, `TourState` types; added `completedTours: TourId[]` to `AppSettings`
- `src/domain/constants.ts` — Added `completedTours: []` to `DEFAULT_SETTINGS`

### Architecture Impact
- New types: `TourId`, `TourStep`, `TourStepPlacement`, `TourState`
- `AppSettings` extended with `completedTours` field
- New directory: `src/renderer/components/common/`
- No new IPC channels — tour state uses existing `settings:update`

### Migration Notes
- None — `completedTours` defaults to `[]`, existing settings files will be backfilled by the settings merge logic

---

## [2026-03-28] — Series Import feature (4 sessions)

### Summary

Added batch manuscript import with series grouping. Users can select multiple files at once, preview them as ordered volumes, edit titles, reorder, skip individual volumes, and either create a new series or add to an existing one. The feature composes the existing `IManuscriptImportService` (single-book import) and `ISeriesService` (series CRUD) through a new `SeriesImportService` in the application layer — no infrastructure changes needed.

### Added
- `src/domain/types.ts` — Added `SeriesImportVolume`, `SeriesImportPreview`, `SeriesImportCommitConfig`, `SeriesImportResult` types
- `src/domain/interfaces.ts` — Added `ISeriesImportService` interface (2 methods: `preview`, `commit`)
- `src/application/SeriesImportService.ts` — Orchestrates batch preview + sequential commit with series name detection (longest-common-prefix strategy)
- `src/renderer/stores/seriesImportStore.ts` — Zustand store managing wizard state, volume editing, reordering, skip toggles
- `src/renderer/components/Import/ImportSeriesWizard.tsx` — Full wizard modal with loading/preview/importing/success/error states
- `src/renderer/components/Import/VolumePreviewList.tsx` — Volume list with inline title editing, reorder arrows, skip toggles

### Changed
- `src/main/index.ts` — Instantiates `SeriesImportService`, passes to `registerIpcHandlers`
- `src/main/ipc/handlers.ts` — Added 3 handlers: `import:selectFiles` (multi-select dialog), `import:seriesPreview`, `import:seriesCommit`
- `src/preload/index.ts` — Added `seriesImport` namespace to preload bridge with `selectFiles`, `preview`, `commit`
- `src/renderer/components/Sidebar/BookSelector.tsx` — Added "Import Series" button and `ImportSeriesWizard` rendering

### Architecture Impact
- New service: `SeriesImportService` → `IManuscriptImportService` + `ISeriesService`
- New IPC channels: `import:selectFiles`, `import:seriesPreview`, `import:seriesCommit`
- New preload bridge namespace: `window.novelEngine.seriesImport`
- New Zustand store: `seriesImportStore`

### Migration Notes
- None — purely additive feature, no breaking changes

---

## [2026-03-28] — Series Bible feature (7 sessions)

### Summary

Added series support — group multiple books into ordered series with a shared story bible that persists across volumes and is automatically loaded into agent context. Series are file-based (JSON manifest + markdown bible), stored in `{userData}/series/{slug}/`. A reverse-lookup cache enables O(1) book→series resolution on every chat message. The ContextBuilder injects the series bible path into agent system prompts when a book belongs to a series. All 7 creative agents have `series-bible.md` added to their `readIfRelevant` guidance.

### Added
- `src/domain/types.ts` — Added `SeriesVolume`, `SeriesMeta`, `SeriesSummary` types
- `src/domain/interfaces.ts` — Added `ISeriesService` interface (12 methods: CRUD, volume management, bible I/O, reverse lookup, cache invalidation)
- `src/infrastructure/series/SeriesService.ts` — Full `ISeriesService` implementation with file-based storage and in-memory reverse-lookup cache
- `src/infrastructure/series/index.ts` — Barrel export
- `src/renderer/stores/seriesStore.ts` — Zustand store with full CRUD, volume management, bible editor state, and modal visibility
- `src/renderer/components/Sidebar/SeriesGroup.tsx` — Collapsible series group for sidebar book list
- `src/renderer/components/Series/SeriesModal.tsx` — Main series management modal (list/create/edit/bible modes)
- `src/renderer/components/Series/SeriesForm.tsx` — Create/edit series name and description form
- `src/renderer/components/Series/VolumeList.tsx` — Volume ordering with up/down arrows, add/remove books
- `src/renderer/components/Series/SeriesBibleEditor.tsx` — Markdown editor for shared series bible

### Changed
- `src/domain/constants.ts` — Added `seriesBible` to `FILE_MANIFEST_KEYS`; added `'series-bible.md'` to `readIfRelevant` for all 7 creative agents
- `src/application/ContextBuilder.ts` — Accepts `seriesBiblePath` param; replaces placeholder in guidance and adds series context block to system prompt
- `src/application/ChatService.ts` — Added `ISeriesService` dependency; resolves series bible path before context assembly
- `src/main/index.ts` — Instantiates `SeriesService`, passes to `ChatService` and `registerIpcHandlers`; invalidates series cache on books directory changes
- `src/main/bootstrap.ts` — Creates `series/` directory on first run
- `src/main/ipc/handlers.ts` — Added 11 `series:*` IPC handlers
- `src/preload/index.ts` — Added `series` namespace to preload bridge (11 methods)
- `src/renderer/components/Sidebar/BookSelector.tsx` — Groups books by series with collapsible headers; added "Manage Series" button; renders SeriesModal

### Architecture Impact
- New domain types: `SeriesVolume`, `SeriesMeta`, `SeriesSummary`
- New interface: `ISeriesService`
- New infrastructure module: `src/infrastructure/series/`
- New dependency: `ChatService` → `ISeriesService`
- New IPC channels: `series:list`, `series:get`, `series:create`, `series:update`, `series:delete`, `series:addVolume`, `series:removeVolume`, `series:reorderVolumes`, `series:getForBook`, `series:readBible`, `series:writeBible`
- New preload bridge namespace: `window.novelEngine.series`
- New Zustand store: `seriesStore`
- New components: `SeriesGroup`, `SeriesModal`, `SeriesForm`, `VolumeList`, `SeriesBibleEditor`

### Migration Notes
None — series data is opt-in. Existing books continue to work as standalone. No schema changes (file-based storage).

---

## [2026-03-28] — Full rebuild of GitHub Pages website (6 pages)

### Summary

Rebuilt the complete 6-page GitHub Pages site in `docs/`. Landing page (`index.html`) rebuilt with hero, 7 agent cards, 14-phase pipeline visualization, 10 feature cards, getting started guide, published books grid, and screenshot gallery. Architecture page (`architecture.html`) rebuilt with CSS-based 5-layer diagram, 14-row tech stack table, service dependency graph, 6 design decision cards, 7-table schema overview, annotated source tree, and contributing guide. Changelog page (`changelog.html`) built from scratch — parsed all 52 CHANGELOG.md entries into collapsible `<details>` elements with categorized sections, summary stats (52 entries, 136 source files), and a 6-item highlight reel. Press page (`press.html`) built from scratch — quotable pitch, 8 differentiator cards, published books grid with Amazon links, evaluation callout (7.0–9.4/10), 8 stats cards (7 agents, 14 phases, 80+ IPC channels, 136 files, ~31K LOC, 17 stores, 7 tables, 5 novels), 5 quotable lines, 5 asset links, and contact block. Contact page (`contact.html`) built from scratch — 3 contact cards, 5-step contribution flow, 6 architecture rules, 4 bug report fields, testers-wanted callout with platform badges, and AGPL-3.0 license block. Evaluation page (`evaluation.html`) left untouched — already has nav/footer from prior session. All pages share identical design tokens, sticky nav with hamburger mobile menu, 3-column footer, IntersectionObserver fade-up animations, and responsive breakpoints (1050px, 760px). No external CSS, no JS frameworks, no tracking.

### Added
- `docs/changelog.html` — Full formatted changelog with 52 collapsible entries, stats, and highlight reel
- `docs/press.html` — Press kit with pitch, differentiators, books, stats, quotes, assets, contact
- `docs/contact.html` — Contact cards, contribution guide, bug reporting, testers-wanted, license

### Changed
- `docs/index.html` — Rebuilt with updated feature cards (Manuscript Import added), corrected stats (17 stores, 136 files), updated screenshots
- `docs/architecture.html` — Rebuilt with current source tree, updated dependency graph, corrected file/store/table counts

### Architecture Impact
None — website assets only, no source code changes

### Migration Notes
None

---

## [2026-03-28] — README deep update from source code analysis

### Summary

Comprehensive rewrite of `README.md` based on a full audit of every source file across all five architecture layers. Every feature, type, service, pipeline phase, agent, and IPC channel was verified against actual code. New features added: Manuscript Import, Source Generation, CLI Activity Monitor, Modal Chat, File Version History, File Watchers, OS Notifications, Book Management (archive/unarchive/covers/catalog export), Multi-Model Provider Support, Chapter Validation. Source tree updated to reflect current 136-file codebase including `import/` subdirectories, `importStore.ts`, and all 17 Zustand stores. Store count corrected from 16 to 17. Application service list updated to include ManuscriptImportService and SourceGenerationService. Removed `VERITY-LEGACY.md` from the custom-agents listing (it's excluded from restoration).

### Changed
- `README.md` — Full rewrite. Verified all 7 agents against `constants.ts`. Verified all 14 pipeline phases against `PipelineService.ts`. Verified all npm scripts against `package.json`. Verified tech stack versions. Updated src/ tree to include `import/ChapterDetector.ts`, `ManuscriptImportService.ts`, `SourceGenerationService.ts`, `Import/` components, `importStore.ts`. Added 8 new Key Features sections (Manuscript Import, CLI Activity Monitor, Modal Chat, File Version History, File Watchers, OS Notifications, Book Management, Multi-Model Provider Support, Chapter Validation). Corrected store count to 17. Corrected application service listing. Preserved Dedication, Book list, and Testers Needed sections verbatim.

### Architecture Impact
None — no wiring changes.

### Migration Notes
None

---

## [2026-03-28] — CLI-based motif ledger schema normalization

### Summary

Replaced the hardcoded field-mapping normalizers in `MotifLedgerService` with a CLI-based normalization step. When `load()` detects a non-canonical JSON shape (agent-written fields like `associatedCharacters`, object-typed `firstAppearance`, `plant`/`payoff` foreshadow objects, etc.), it sends the raw JSON to a Sonnet CLI call with a structured prompt containing the full target schema and mapping rules. The normalized result is saved back to disk so normalization only fires once per malformed file. Falls back to a best-effort parse if the CLI call fails. A spinner in the Motif Ledger UI shows progress during normalization.

### Changed
- `src/application/MotifLedgerService.ts` — Added `IProviderRegistry` dependency. Replaced per-type normalizer functions with `isCanonicalShape()` shape detection + `normalizeViaCli()` CLI call. Added `parseLedgerFromCanonical()` as best-effort fallback. Added `setNormalizationCallback()` for progress events. `load()` now saves normalized data back to disk.
- `src/main/index.ts` — Passes `providerRegistry` to `MotifLedgerService` constructor. Registers normalization callback that broadcasts `motifLedger:normalizing` events to all renderer windows.
- `src/preload/index.ts` — Added `onNormalizing()` event listener to `motifLedger` namespace.
- `src/renderer/stores/motifLedgerStore.ts` — Added `isNormalizing` state and `setNormalizing()` action.
- `src/renderer/components/MotifLedger/MotifLedgerView.tsx` — Subscribes to `motifLedger:normalizing` push events. Shows animated spinner with "Normalizing ledger format via AI..." message during CLI normalization.

### Architecture Impact
- `MotifLedgerService` now depends on `IProviderRegistry` (was `IFileSystemService` only)
- New push event: `motifLedger:normalizing`
- New preload bridge method: `motifLedger.onNormalizing()`

### Migration Notes
None — backward compatible. Existing canonical ledger files are loaded without CLI calls. Non-canonical files are normalized on first load and saved back to disk.

---

## [2026-03-28] — Manuscript Import feature (6 sessions)

### Summary

Added the ability to import an existing manuscript (.md, .markdown, .txt, or .docx) into Novel Engine. The import wizard detects chapter boundaries via pattern matching, lets the user review/rename/merge chapters, then creates the full book directory structure with status set to `first-draft`. After import, the user can optionally trigger multi-agent source document generation (Spark for pitch, Verity for outline/bible/voice/motif) with per-step progress tracking.

### Added
- `src/domain/types.ts` — Added `ImportSourceFormat`, `DetectedChapter`, `ImportPreview`, `ImportCommitConfig`, `ImportResult`, `SourceGenerationStep`, `SourceGenerationEvent` types
- `src/domain/interfaces.ts` — Added `IManuscriptImportService` and `ISourceGenerationService` interfaces
- `src/application/import/ChapterDetector.ts` — Pure utility: detects chapter boundaries by heading patterns, "Chapter N" patterns, or fallback single-chapter. Includes ambiguity detection for uneven splits and short documents.
- `src/application/ManuscriptImportService.ts` — Implements `IManuscriptImportService`. Reads files, converts DOCX via Pandoc, runs chapter detection, commits by creating book structure.
- `src/application/SourceGenerationService.ts` — Implements `ISourceGenerationService`. Runs 4 sequential agent calls (Spark pitch, Verity outline+bible, Verity voice, Verity motif) with per-step progress events.
- `src/renderer/stores/importStore.ts` — Zustand store managing the multi-step import wizard state machine (idle → loading → preview → importing → success → generating → generated).
- `src/renderer/components/Import/ImportWizard.tsx` — Modal wizard with step-based rendering: file analysis, chapter preview with editing, import progress, success, source generation progress.
- `src/renderer/components/Import/ChapterPreviewList.tsx` — Scrollable chapter list with inline rename, merge, and remove controls.

### Changed
- `src/main/index.ts` — Instantiates `ManuscriptImportService` and `SourceGenerationService`, passes to `registerIpcHandlers`
- `src/main/ipc/handlers.ts` — Added `import:selectFile`, `import:preview`, `import:commit`, `import:generateSources` handlers
- `src/preload/index.ts` — Added `window.novelEngine.import` namespace with `selectFile`, `preview`, `commit`, `generateSources`, `onGenerationProgress`
- `src/renderer/components/Sidebar/BookSelector.tsx` — Replaced single "New Book" button with "New Book" + "Import" side-by-side. Renders `ImportWizard` modal.

### Architecture Impact
- New services: `ManuscriptImportService` → `IFileSystemService`, `SourceGenerationService` → `ISettingsService`, `IAgentService`, `IDatabaseService`, `IFileSystemService`, `IProviderRegistry`
- New IPC channels: `import:selectFile`, `import:preview`, `import:commit`, `import:generateSources`
- New push event: `import:generationProgress`
- New preload bridge namespace: `window.novelEngine.import`
- New Zustand store: `importStore`
- New components: `Import/ImportWizard.tsx`, `Import/ChapterPreviewList.tsx`

### Migration Notes
- None — no schema changes, no breaking API changes

---

## [2026-03-28] — Update GitHub Pages website with all latest features

### Summary

Rebuilt all 6 GitHub Pages HTML files to reflect the current state of the codebase. Added multi-model provider support, file version history, and catalog export to landing page feature cards. Updated architecture page with `providers/` infrastructure module, `file_versions` and `schema_version` tables (7 total), 130 source files, 16 stores, and complete service dependency graph including ProviderRegistry. Rebuilt changelog page with all 39 entries (up from 21) including the full multi-model provider series (7 sessions), version history series (6 sessions), and all bug fixes. Updated press page stats (130 files, 16 stores, 7 tables, 80+ IPC channels) and added multi-model differentiator card. Updated contact page architecture rules to match current conventions. Evaluation page unchanged — content is static.

### Changed
- `docs/index.html` — Added Key Features section (9 cards: Pitch Room, Voice Profile, Auto-Draft, Verity Audit, Motif Ledger, Revision Queue, Version History, Multi-Model, Build & Export). Updated subtitle to mention multi-model. Updated export description for catalog export.
- `docs/architecture.html` — Added `providers/` to infrastructure modules. Added `file_versions` and `schema_version` to schema table. Updated file count to 130, store count to 16. Added ProviderRegistry and VersionService to dependency graph. Added multi-model and version history to design decisions. Updated source tree with all current files.
- `docs/changelog.html` — Full rebuild with all 39 entries (was 21). Updated stats: entries 21→39. Added all 2026-03-28 entries (18 new). Expanded highlight reel with version history and multi-model features.
- `docs/press.html` — Updated stats: 130 files, 16 stores, 7 tables, 80+ IPC channels. Added "Multi-model support" differentiator card. Updated source file count in "Open source" card.
- `docs/contact.html` — Updated architecture rules to include barrel export requirement. Minor copy refinements.

### Architecture Impact
- None — website assets only, no source code changes

### Migration Notes
- None

---

## [2026-03-28] — Comprehensive README rewrite

### Summary

Rewrote `README.md` to accurately reflect the current state of the codebase. Updated file count from 121 to 130. Added documentation for three features missing from the previous README: File Version History (VersionService, VersionHistoryPanel, DiffViewer, versionStore), Multi-Model Provider Support (ProviderRegistry, OpenAiCompatibleProvider, ProviderSection, providerStore), and Catalog Export. Updated source tree to include `infrastructure/providers/`, `database/migrations.ts`, `VersionService.ts`, and all new renderer components/stores. Corrected database table count from 5 to 7 (added `file_versions` and `schema_version`). Updated store count from 14 to 16. Added `VERITY-LEGACY.md` to the agent listing. Updated tech stack to include the `diff` library. Refreshed architecture section with accurate service list and provider registry description.

### Changed
- `README.md` — Full rewrite per `prompts/meta/readme-deep-update.md` spec. All sections verified against source code.

### Architecture Impact
- None — no wiring changes. Documentation-only update.

### Migration Notes
- None

---

## [2026-03-28] — Multi-model providers: renderer UI (SESSION-07)

### Summary

Added provider management UI to Settings. New `providerStore` (Zustand) manages provider state. New `ProviderSection` component shows provider cards with status indicators, test connectivity, add/remove/toggle. Updated `ModelSelectionSection` to group models by provider with "Text only" badges for non-tool-use models. Selecting a model from a different provider auto-updates `activeProviderId`.

### Added
- `src/renderer/stores/providerStore.ts` — Zustand store for provider CRUD, status checking
- `src/renderer/components/Settings/ProviderSection.tsx` — Provider management: cards, status dots, add form, enable/disable/remove

### Changed
- `src/renderer/components/Settings/SettingsView.tsx` — Added `ProviderSection` between CLI status and model selection. Rewrote `ModelSelectionSection` to group models by provider, show "Text only" badge, and update `activeProviderId` on cross-provider model selection.

### Architecture Impact
- New Zustand store: `providerStore`
- New component: `ProviderSection`

### Migration Notes
- None

---

## [2026-03-28] — Multi-model providers: IPC channels & preload bridge (SESSION-06)

### Summary

Exposed provider management to the renderer through 7 new `providers:*` IPC channels and a `window.novelEngine.providers` preload namespace. Updated `settings:getAvailableModels` to return `ModelInfo[]` from the registry instead of the deprecated static `AVAILABLE_MODELS` array.

### Changed
- `src/main/ipc/handlers.ts` — Added 7 `providers:*` handlers (list, getConfig, add, update, remove, checkStatus, setDefault). Updated `settings:getAvailableModels` to use `providerRegistry.listAllModels()`. Added `providerRegistry` to services param.
- `src/preload/index.ts` — Added `providers` namespace with 7 bridge methods. Updated `models.getAvailable` return type to `ModelInfo[]`.
- `src/main/index.ts` — Added `providerRegistry` to `registerIpcHandlers` call.

### Architecture Impact
- New IPC channels: `providers:list`, `providers:getConfig`, `providers:add`, `providers:update`, `providers:remove`, `providers:checkStatus`, `providers:setDefault`
- New preload bridge namespace: `window.novelEngine.providers`
- `settings:getAvailableModels` now returns `ModelInfo[]` (breaking for renderer — compatible because `ModelInfo` is a superset)

### Migration Notes
- Renderer code using `models.getAvailable()` now receives `ModelInfo[]` instead of `{id, label, description}[]`. The fields are a superset, so existing destructuring continues to work.

---

## [2026-03-28] — Multi-model providers: service migration + composition root (SESSION-05)

### Summary

Migrated all 6 application services from `IClaudeClient` to `IProviderRegistry`. Rewired the composition root to instantiate `ProviderRegistry`, register the built-in Claude CLI provider, and initialize any user-configured OpenAI-compatible providers from settings. No behavioral changes — all services use the same `sendMessage`/`abortStream` interface.

### Changed
- `src/application/ChatService.ts` — `IClaudeClient` → `IProviderRegistry`, `this.claude` → `this.providers`, `isAvailable()` routes through `getDefaultProvider()`
- `src/application/HotTakeService.ts` — `IClaudeClient` → `IProviderRegistry`
- `src/application/PitchRoomService.ts` — `IClaudeClient` → `IProviderRegistry`
- `src/application/AdhocRevisionService.ts` — `IClaudeClient` → `IProviderRegistry`
- `src/application/AuditService.ts` — `IClaudeClient` → `IProviderRegistry`
- `src/application/RevisionQueueService.ts` — `IClaudeClient` → `IProviderRegistry`
- `src/main/index.ts` — Added ProviderRegistry + OpenAiCompatibleProvider setup between infra and service instantiation. Removed redundant `settings.load()` call.

### Architecture Impact
- All services now depend on `IProviderRegistry` (not `IClaudeClient`)
- Composition root wires `ProviderRegistry` → `ClaudeCodeClient` + user providers
- `IClaudeClient` is no longer imported by any application service

### Migration Notes
- None — behavioral parity maintained

---

## [2026-03-28] — Multi-model providers: OpenAI-compatible provider (SESSION-04)

### Summary

Created `OpenAiCompatibleProvider` — the universal BYOK/self-hosted provider. Implements `IModelProvider` using built-in `fetch` + SSE streaming. Works with any OpenAI Chat Completions-compatible endpoint. No tool-use — text completion + streaming only. Token counts estimated at 4 chars/token.

### Added
- `src/infrastructure/providers/OpenAiCompatibleProvider.ts` — SSE streaming, AbortController cancellation, runtime API key/URL update, `/v1/models` health check

### Changed
- `src/infrastructure/providers/index.ts` — Added `OpenAiCompatibleProvider` export

### Architecture Impact
- New provider class in `providers/` module

### Migration Notes
- None

---

## [2026-03-28] — Multi-model providers: ProviderRegistry infrastructure (SESSION-03)

### Summary

Created `ProviderRegistry` — the central hub that manages all model providers, routes model requests to the correct provider, and persists configurations. Implements `IProviderRegistry` from domain. Uses a reverse model index for O(1) model→provider lookups. Protects built-in providers from deletion and immutable config fields from mutation.

### Added
- `src/infrastructure/providers/ProviderRegistry.ts` — Implements `IProviderRegistry`. Model routing, provider CRUD, config persistence to settings.
- `src/infrastructure/providers/index.ts` — Barrel export

### Architecture Impact
- New infrastructure module: `providers/`
- `ProviderRegistry` depends on `ISettingsService` for config persistence

### Migration Notes
- None

---

## [2026-03-28] — Multi-model providers: ClaudeCodeClient implements IModelProvider (SESSION-02)

### Summary

Made `ClaudeCodeClient` implement `IModelProvider` in addition to `IClaudeClient`. Added `providerId` (`'claude-cli'`) and `capabilities` (`['text-completion', 'tool-use', 'thinking', 'streaming']`) readonly properties. No behavioral changes — purely additive interface conformance.

### Changed
- `src/infrastructure/claude-cli/ClaudeCodeClient.ts` — Now implements both `IClaudeClient` and `IModelProvider`. Added `providerId` and `capabilities` properties.

### Architecture Impact
- `ClaudeCodeClient` can now be used wherever `IModelProvider` is expected

### Migration Notes
- None

---

## [2026-03-28] — Multi-model providers: domain types, interfaces, constants (SESSION-01)

### Summary

Foundation for pluggable AI provider architecture. Added provider-related types (`ProviderId`, `ProviderType`, `ProviderCapability`, `ProviderConfig`, `ModelInfo`, `ProviderStatus`), new interfaces (`IModelProvider`, `IProviderRegistry`), and built-in provider constants. `AppSettings` extended with `providers` and `activeProviderId`. `IClaudeClient` and `AVAILABLE_MODELS` deprecated but retained for backward compatibility.

### Changed
- `src/domain/types.ts` — Added 6 provider types (`ProviderId`, `ProviderType`, `ProviderCapability`, `ProviderStatus`, `ProviderConfig`, `ModelInfo`). Extended `AppSettings` with `providers: ProviderConfig[]` and `activeProviderId: ProviderId`.
- `src/domain/interfaces.ts` — Added `IModelProvider` interface (same shape as `IClaudeClient` plus `providerId` and `capabilities`). Added `IProviderRegistry` interface (router + CRUD + convenience delegates). Deprecated `IClaudeClient` with JSDoc.
- `src/domain/constants.ts` — Added `CLAUDE_CLI_PROVIDER_ID`, `OPENCODE_CLI_PROVIDER_ID`, `BUILT_IN_PROVIDER_CONFIGS`. Deprecated `AVAILABLE_MODELS` with JSDoc. Updated `DEFAULT_SETTINGS` with provider fields. Reordered declarations to avoid forward-reference errors.

### Architecture Impact
- New interfaces: `IModelProvider`, `IProviderRegistry`
- `AppSettings` shape changed (backward-compatible additions)
- `IClaudeClient` deprecated (not removed)

### Migration Notes
- Existing `settings.json` files missing `providers`/`activeProviderId` will get defaults from `DEFAULT_SETTINGS` merge in `SettingsService.load()`.

---

## [2026-03-28] — Add catalog export (ZIP all books)

### Summary

Added the ability to export the entire book catalog as a single ZIP archive from the Settings view. A new `catalog:exportZip` IPC channel zips the full `books/` directory using `archiver` (already a dependency), and a new `CatalogExportSection` component in SettingsView provides the trigger button with success feedback.

### Changed
- `src/main/ipc/handlers.ts` — Added `catalog:exportZip` handler between build and usage sections. Zips `paths.booksDir` into a user-chosen location with default filename `novel-engine-catalog-YYYY-MM-DD.zip`.
- `src/preload/index.ts` — Added `catalog` namespace with `exportZip()` bridge method.
- `src/renderer/components/Settings/SettingsView.tsx` — Added `CatalogExportSection` component between UsageSection and AuthorProfileSection. Shows export button, disabled state during export, and clickable "Saved to:" path on success.

### Architecture Impact
- New IPC channel: `catalog:exportZip`
- New preload bridge namespace: `catalog`

### Migration Notes
- None

---

## [2026-03-28] — Integrate version history into all file views

### Summary

Integrated the `VersionHistoryPanel` into every place files are surfaced in the UI. FileEditor and FilesView reader mode now have a "History" toggle button that opens a split-panel with the version timeline on the right. SourcePanel, ChaptersPanel, and AgentOutputPanel show clock icon buttons on hover that navigate to the file's reader view for history access. This completes the content-version-control feature.

### Modified
- `src/renderer/components/Files/FileEditor.tsx` — History toggle button in toolbar, split-panel with VersionHistoryPanel, auto-reload on revert, close history on file change
- `src/renderer/components/Files/FilesView.tsx` — History toggle button in reader mode, split-panel layout, auto-reload on revert
- `src/renderer/components/Files/SourcePanel.tsx` — Clock icon history button on hover for each source file card
- `src/renderer/components/Files/ChaptersPanel.tsx` — Clock icon history buttons on hover for draft.md and notes.md in both editable and body chapter rows
- `src/renderer/components/Files/AgentOutputPanel.tsx` — Clock icon history button on hover for each agent output file card

### Architecture Impact
- No new files or interfaces — integration only
- All history access uses existing `VersionHistoryPanel` and `versionStore`

### Migration Notes
- None

---

## [2026-03-28] — Add VersionHistoryPanel component

### Summary

Created the `VersionHistoryPanel` — a slide-over panel that displays a file's version history as a timeline with source badges (user/agent/revert), relative timestamps, and byte sizes. Clicking a version computes and displays the diff. Each version entry has a "Revert to this version" button with inline confirmation. Supports paginated loading for files with many versions.

### Added
- `src/renderer/components/Files/VersionHistoryPanel.tsx` — Full version history UI: timeline with `VersionEntry` sub-component, integrated `DiffViewer`, revert with confirmation, pagination, error handling, empty states.

### Architecture Impact
- New component: `VersionHistoryPanel` (in Files/ directory)

### Migration Notes
- None

---

## [2026-03-28] — Add version store and DiffViewer component

### Summary

Created `versionStore` Zustand store with paginated history loading, version selection with auto-diff computation, revert, and error handling. Created `DiffViewer` component that renders `FileDiff` as color-coded unified diff with dual line numbers, hunk headers, and addition/deletion summary bar.

### Added
- `src/renderer/stores/versionStore.ts` — Zustand store with 6 actions: `loadHistory`, `loadMoreHistory`, `selectVersion`, `clearSelection`, `revertToVersion`, `reset`. Paginated at 30 items per page.
- `src/renderer/components/Files/DiffViewer.tsx` — Renders `FileDiff` with green (additions), red (deletions), neutral (context) line coloring. Sub-components: `HunkHeader`, `DiffLineRow`, `DiffSummary`.

### Architecture Impact
- New Zustand store: `versionStore`
- New component: `DiffViewer` (in Files/ directory)

### Migration Notes
- None

---

## [2026-03-28] — Wire VersionService into IPC, preload bridge, and composition root

### Summary

Connected `VersionService` to the Electron app. Instantiated in composition root, exposed through 6 new IPC channels (`versions:*`), and added to the preload bridge as `window.novelEngine.versions`. Auto-snapshot hooks added at 5 capture points: `files:write` (user edits), `chat:send` (pipeline agent writes), `hot-take:start`, `adhoc-revision:start`, and revision queue event forwarding (all agent writes). BookWatcher provides fallback snapshotting for active book. Startup pruning trims old versions on app launch.

### Changed
- `src/main/index.ts` — Import and instantiate `VersionService`. Add startup pruning loop. Add fallback snapshot to BookWatcher callback. Pass `version` to `registerIpcHandlers`.
- `src/main/ipc/handlers.ts` — Add `IVersionService` to services param. Add `snapshotChangedFiles` helper. Add 6 `versions:*` IPC handlers. Modify `files:write` to auto-snapshot. Add snapshot hooks to `chat:send`, `hot-take:start`, `adhoc-revision:start`, and revision queue event forwarding.
- `src/preload/index.ts` — Add `versions` namespace with 6 methods: `getHistory`, `getVersion`, `getDiff`, `revert`, `getCount`, `snapshot`. Add type imports for `FileDiff`, `FileVersion`, `FileVersionSource`, `FileVersionSummary`.

### Architecture Impact
- New IPC channels: `versions:getHistory`, `versions:getVersion`, `versions:getDiff`, `versions:revert`, `versions:getCount`, `versions:snapshot`
- New preload bridge namespace: `window.novelEngine.versions`
- New dependency in composition root: `VersionService(db, fs)`
- Auto-snapshot hooks at 5 capture points across all book-writing flows

### Migration Notes
- None

---

## [2026-03-28] — Add VersionService implementation with diff computation

### Summary

Created `VersionService` in the application layer, implementing all 8 methods of `IVersionService`. Installed `diff` npm package for structured diff computation using `structuredPatch()`. The service handles snapshot dedup via SHA-256 hashing, file extension filtering (`.md`/`.json` only), structured diff output with line numbers, and version pruning.

### Added
- `src/application/VersionService.ts` — Implements `IVersionService`. Depends on `IDatabaseService` and `IFileSystemService` via DI. Uses `node:crypto` for hashing and `diff` package for structured patches.

### Architecture Impact
- New service: `VersionService` — depends on `IDatabaseService` + `IFileSystemService` (interfaces only)
- New npm dependency: `diff` (runtime) + `@types/diff` (dev)

### Migration Notes
- None

---

## [2026-03-28] — Add database migration and version repository for content version control

### Summary

Added SQLite migration v2 creating the `file_versions` table with composite indexes, and extended `IDatabaseService` and `DatabaseService` with 7 new methods for version CRUD: insert, get, list, count, delete-beyond-limit, and get-versioned-paths. All queries use parameterized prepared statements with explicit snake_case→camelCase mapping.

### Changed
- `src/domain/interfaces.ts` — Extended `IDatabaseService` with 7 new methods in a `// File Versions` section: `insertFileVersion`, `getFileVersion`, `getLatestFileVersion`, `listFileVersions`, `countFileVersions`, `deleteFileVersionsBeyondLimit`, `getVersionedFilePaths`
- `src/infrastructure/database/migrations.ts` — Added migration v2: creates `file_versions` table with `idx_file_versions_lookup` and `idx_file_versions_hash` indexes
- `src/infrastructure/database/DatabaseService.ts` — Implemented all 7 new `IDatabaseService` methods. Added 6 prepared statements and 2 private row mappers (`mapFileVersion`, `mapFileVersionSummary`). Added `FileVersion`, `FileVersionSource`, `FileVersionSummary` type imports.

### Architecture Impact
- Schema change: New `file_versions` table (id, book_slug, file_path, content, content_hash, byte_size, source, created_at)
- New indexes: `idx_file_versions_lookup` (book_slug, file_path, id DESC), `idx_file_versions_hash` (book_slug, file_path, content_hash)
- Extended interface: `IDatabaseService` — 7 new methods

### Migration Notes
- Migration v2 runs automatically on next app startup. Creates `file_versions` table and indexes. Non-destructive — no changes to existing tables.

---

## [2026-03-28] — Add domain types and interface for content version control

### Summary

Added version control domain types (`FileVersion`, `FileVersionSummary`, `DiffHunk`, `DiffLine`, `FileDiff`, `FileVersionSource`, `DiffLineType`) and the `IVersionService` interface to `src/domain/`. This is the foundation for the content-version-control feature — snapshot-per-write model with SHA-256 dedup, structured diffs, and revert capability.

### Changed
- `src/domain/types.ts` — Added 7 version control types after the File System section: `FileVersionSource`, `FileVersion`, `FileVersionSummary`, `DiffLineType`, `DiffLine`, `DiffHunk`, `FileDiff`
- `src/domain/interfaces.ts` — Added `IVersionService` interface with 8 methods: `snapshotFile`, `snapshotContent`, `getHistory`, `getVersion`, `getDiff`, `revertToVersion`, `getVersionCount`, `pruneVersions`. Added 4 new type imports.

### Architecture Impact
- New interface: `IVersionService` — will be implemented by `VersionService` in `src/application/` (SESSION-03)
- New types used across future sessions for database, service, IPC, and UI layers

### Migration Notes
- None

---

## [2026-03-28] — Add intake meta-prompt for document-to-session decomposition

### Summary

Created `prompts/meta/intake.md` — a generic meta-prompt that takes any number of attached documents (feature specs, research, design docs, bug reports, RFCs, raw ideas), analyzes them against the current codebase, and decomposes the work into ordered session prompts under `prompts/feature/{feature-name}/`. Generates a complete build-out directory with numbered `SESSION-NN.md` prompts, a `MASTER.md` loop runner with crash recovery and handoff protocol, and a `STATE.md` tracker. Follows the same patterns established by `address-issues.md` and the `arch/r001/MASTER.md` loop, generalized for arbitrary feature work.

### Added
- `prompts/meta/intake.md` — Document intake and feature decomposition prompt. Parses attached documents, researches current codebase, decomposes into layered sessions, generates MASTER/STATE/SESSION files.

### Architecture Impact
- None — no code or wiring changes. Prompt-only addition.

### Migration Notes
- None

---

## [2026-03-28] — Fix MotifLedgerService data loss: remove auto-writeback, harden JSON repair

### Summary

The initial JSON repair implementation (2026-03-27) auto-wrote repaired data back to disk on load. The `repairJson()` regex matched `}{` patterns inside string values (not just between array elements), corrupting the parsed structure. The writeback then overwrote the 133KB original with an empty/corrupt version — total data loss. Fixed by: (1) removing the auto-writeback entirely (`load()` is now read-only), (2) rewriting `repairJson()` to operate line-by-line, only fixing lines that are purely structural (`}` or `]` alone on a line), never touching string content. Recovered the original `motif-ledger.json` (136KB, 6 systems, 52 entries, 35 flagged phrases, 21 audit records) from Claude CLI conversation logs.

### Fixed
- `src/application/MotifLedgerService.ts` — Removed auto-writeback of repaired JSON on load. Rewrote `repairJson()` from global regex to line-by-line structural repair (only matches lines that are purely `}` or `]`). Simplified `safeParse()` return type (removed `repaired` flag).

### Architecture Impact
- None — no wiring changes

### Migration Notes
- None — `load()` no longer writes to disk. The original file is preserved as-is.

---

## [2026-03-27] — Fix Motif Ledger Audit Log crash from agent-written data shape mismatch

### Summary

The Audit Log tab in the Motif Ledger crashed with a `TypeError` when clicking it. Root cause: the MOTIF-AUDIT agent writes audit log records with fields `{ chapter, date, findings }`, but the UI expects `{ id, chapterSlug, auditedAt, entriesAdded, entriesUpdated, notes }`. The sort on line 33 of `AuditLogTab.tsx` called `.localeCompare()` on `undefined`, killing the React render tree. Fixed by normalizing all agent-written data in `MotifLedgerService.load()` and adding a defensive fallback in the component sort.

### Fixed
- `src/application/MotifLedgerService.ts` — Added `normalizeAuditRecord()` to map agent field names (`chapter`→`chapterSlug`, `date`→`auditedAt`, `findings`→`notes`) and fill missing fields (`id`, `entriesAdded`, `entriesUpdated`). Also added `normalizeSystem()` (fills missing `components` array) and `normalizeEntry()` (fills missing `phrase` field). Added `safeArray()` helper to guard against non-array values.
- `src/renderer/components/MotifLedger/AuditLogTab.tsx` — Sort comparison now uses `(b.auditedAt ?? '').localeCompare(a.auditedAt ?? '')` as a defensive fallback.

### Architecture Impact
- None — no wiring changes

### Migration Notes
- None — normalization is transparent; existing JSON files are read correctly without modification

---

## [2026-03-27] — Fix Hot Take button not appearing after chapters are created mid-session

### Summary

`HotTakeButton` only re-checked for chapters when `activeSlug` changed, not when files were created on disk. After auto-drafting chapters, the button stayed hidden until app restart. Fixed by subscribing to `fileChangeStore.revision` — the same pattern `AdhocRevisionButton` already used.

### Fixed
- `src/renderer/components/Sidebar/HotTakeButton.tsx` — Added `fileRevision` from `useFileChangeStore` to the `useEffect` dependency array so the chapter existence check re-runs when files change on disk.

### Architecture Impact
- None — no wiring changes

### Migration Notes
- None

---

## [2026-03-27] — Update GitHub Pages website with latest changelog entries

### Summary

Updated `docs/changelog.html` with 3 new entries added since the last website build: r003 race condition/stream architecture fixes, MotifLedgerView crash fix, and BookSelector/SystemsTab crash fix. Updated stats (18 → 21 entries, added bug fix count), expanded the Quality & Stability highlight reel section. All other pages remain current — no new features since last build, only bug fixes that don't affect feature descriptions.

### Changed
- `docs/changelog.html` — Added 3 new entries at top (r003 fixes, MotifLedgerView crash, BookSelector/SystemsTab crash). Updated stats: entries 18→21, replaced "Architecture Changes" stat with "Bug Fixes: 20+". Added r003 and MotifLedger crash fixes to Quality & Stability highlights.

### Architecture Impact
- None — website assets only

### Migration Notes
- None

---

## [2026-03-27] — Fix nested button DOM warning and SystemsTab crash on undefined components

### Summary

Fixed three console errors: (1) React `validateDOMNesting` warning from a `<button>` nested inside a `<button>` in BookSelector — the outer dropdown trigger is now a `<div role="button">` with keyboard support; (2) `TypeError` crash in SystemsTab when `sys.components` is `undefined` from partially-populated ledger JSON on disk — added `?? []` fallbacks; (3) the 404 on `novel-asset://cover/` is a cosmetic log from the existing `onError` fallback, no code change needed.

### Fixed
- `src/renderer/components/Sidebar/BookSelector.tsx` — Changed outer dropdown trigger from `<button>` to `<div role="button">` with `tabIndex` and `onKeyDown`, eliminating the nested-button DOM warning.
- `src/renderer/components/MotifLedger/SystemsTab.tsx` — Guarded `sys.components` with `?? []` in `startEdit()` (line 42), render loop (line 165), and iteration (line 167) to prevent crash when ledger JSON has systems with missing `components` field.

### Architecture Impact
- None — no wiring changes.

### Migration Notes
- None

---

## [2026-03-27] — Fix crash on startup: MotifLedgerView tab count reads undefined array

### Summary

Fixed a `TypeError: Cannot read properties of undefined (reading 'length')` crash on production app startup. The `MotifLedgerView` tab-count computation assumed all ledger array keys exist when the ledger object is truthy, but partial/empty ledger JSON files leave some keys undefined. Since all views are rendered simultaneously (hidden with CSS), this crashes immediately on app load.

### Fixed
- `src/renderer/components/MotifLedger/MotifLedgerView.tsx` — Tab count computation now guards against undefined ledger arrays with optional chaining (`arr?.length ?? 0`) instead of casting to `unknown[]` and accessing `.length` directly.

### Architecture Impact
- None — no wiring changes.

### Migration Notes
- None

---

## [2026-03-27] — Issue fixes r003: Race conditions, error handling, stream architecture

### Summary

Executed 8 fix prompts from the r003 evaluation. Fixed critical race conditions in concurrent stream management (book switching kills background streams, singleton diagnostics/changedFiles overwritten by concurrent calls), improved error handling in auto-draft audit failures, added proper stream listener lifecycle to pitchRoomStore, enhanced EPIPE diagnostic logging, introduced type-safe `StreamEventSource` discriminator for event routing, and batched stream event DB persistence for reduced I/O pressure.

### Changed
- `src/renderer/stores/chatStore.ts` — Added `_streamOrigin` discriminator (`'self'|'external'|null`). `switchBook()` only aborts `'self'` streams, preserving background auto-draft/hot-take/revision streams.
- `src/renderer/stores/autoDraftStore.ts` — Added `skippedAudits: string[]` to `AutoDraftSession`. Audit/fix catch block now pauses the loop instead of silently continuing. Logs skipped audits on session completion.
- `src/application/ChatService.ts` — Replaced `lastDiagnostics` singleton with `diagnosticsMap: Map<string, ContextDiagnostics>` keyed by conversationId (max 20 entries). `getLastDiagnostics()` accepts optional conversationId. `sendMessage()` now returns `{ changedFiles: string[] }`. Removed `resetChangedFiles()` call and `getLastChangedFiles()` method.
- `src/application/StreamManager.ts` — Removed `lastChangedFiles` singleton, `resetChangedFiles()`, and `getLastChangedFiles()`. Each stream tracks its own `changedFiles` via closure. `startStream()` returns `getChangedFiles()` getter.
- `src/domain/interfaces.ts` — Updated `IChatService.sendMessage` return type to `Promise<{ changedFiles: string[] }>`. Updated `getLastDiagnostics` to accept optional `conversationId`. Removed `getLastChangedFiles()`. Added `persistStreamEventBatch()` to `IDatabaseService`.
- `src/domain/types.ts` — Added `StreamEventSource` type union for event origin discrimination.
- `src/main/ipc/handlers.ts` — `chat:send` reads changedFiles from `sendMessage()` return. `adhoc-revision:start` captures changedFiles from stream events. All broadcast sites inject `source: StreamEventSource`. `context:getLastDiagnostics` passes conversationId. Verity `broadcastVerityEvent` now accepts source parameter.
- `src/preload/index.ts` — `context.getLastDiagnostics` accepts optional conversationId.
- `src/renderer/stores/cliActivityStore.ts` — `loadDiagnostics()` passes conversationId to `getLastDiagnostics()`.
- `src/renderer/stores/streamHandler.ts` — Enriched event type includes `source?: StreamEventSource`. Revision filter uses `source === 'revision'` as primary guard with `callId.startsWith('rev:')` fallback.
- `src/renderer/stores/pitchRoomStore.ts` — Added `initStreamListener()`, `destroyStreamListener()`, `_cleanupListener` field.
- `src/renderer/components/PitchRoom/PitchRoomView.tsx` — Removed inline `useEffect` stream listener registration.
- `src/renderer/components/Layout/AppLayout.tsx` — `StreamManager` component now also initializes pitchRoomStore's stream listener.
- `src/infrastructure/claude-cli/ClaudeCodeClient.ts` — EPIPE handler logs `stdinBytes`, `writableFinished`, `writableEnded`. Replaced per-event DB persistence with batching (100ms flush interval, max 20, critical events flush immediately). `flushBatch()` called on process close.
- `src/infrastructure/database/DatabaseService.ts` — Added `persistStreamEventBatch()` using a transaction-wrapped loop.

### Architecture Impact
- `IChatService.sendMessage` return type changed from `Promise<void>` to `Promise<{ changedFiles: string[] }>`
- `IChatService.getLastChangedFiles()` removed from interface
- `IChatService.getLastDiagnostics()` signature changed to accept optional `conversationId`
- `IDatabaseService.persistStreamEventBatch()` added
- New domain type: `StreamEventSource`
- Stream event enrichment now includes `source` field alongside `callId` and `conversationId`
- pitchRoomStore stream listener moved from component-level to app-level (AppLayout StreamManager)

### Migration Notes
- `IChatService.sendMessage` callers must handle the new `{ changedFiles }` return value (or ignore it)
- `IChatService.getLastChangedFiles()` no longer exists — callers use the return value from `sendMessage()` instead
- `StreamEventSource` is optional on enriched events for backwards compatibility

---

## [2026-03-27] — Build multi-page GitHub Pages website

### Summary

Built a full 6-page GitHub Pages website in `docs/`. Migrated the existing 10-book evaluation from `docs/index.html` to `docs/evaluation.html` (content preserved verbatim) and replaced `docs/index.html` with a new landing page. Created 4 additional pages: architecture (technical docs for developers), changelog (formatted project history), press kit (differentiators, published books, quotable facts), and contact (contributing guide, bug reports, tester callout). All pages share a consistent dark-theme design system with sticky nav, responsive breakpoints, agent color coding, and shared footer. No external JS, no tracking, no analytics.

### Added
- `docs/index.html` — Landing page: hero, 7 agent cards, 14-phase pipeline visualization, getting started guide, screenshots, published books grid
- `docs/evaluation.html` — 10-book dual AI evaluation (migrated from old index.html with nav/footer added)
- `docs/architecture.html` — Technical architecture: 5-layer diagram, tech stack, service dependency graph, design decisions, database schema, source tree, contributing guide
- `docs/changelog.html` — Formatted changelog with summary stats, highlight reel, collapsible entries for all 18 changelog entries
- `docs/press.html` — Press kit: quotable pitch, 7 differentiator cards, published works, by-the-numbers stats, quotable lines, asset links
- `docs/contact.html` — Contact info, contribution guide with architecture rules, bug reporting template, testers-wanted callout with platform badges

### Changed
- `docs/index.html` — Replaced single-page evaluation site with full landing page (evaluation content moved to evaluation.html)

### Architecture Impact
- None — no source code changes, website assets only

### Migration Notes
- The old `docs/index.html` (10-book evaluation) is now at `docs/evaluation.html`. Any external links to the old page will land on the new landing page instead, which links to the evaluation.

---

## [2026-03-27] — README deep update: comprehensive rewrite from codebase analysis

### Summary

Rewrote `README.md` from a full analysis of every source file. Updated file count (102 → 121), corrected agent thinking budgets (Spark 4K not 8K), added Verity Audit Pipeline and Motif Ledger as documented features, updated source tree to reflect `streamHandler.ts` (renamed from `streamRouter.ts`), `migrations.ts`, `statusMessages.ts`, `MotifLedger/` component group, new application services (AuditService, PitchRoomService, HotTakeService, AdhocRevisionService, StreamManager, MotifLedgerService), new hooks (useResizeHandle, useVerticalResize), PitchHistory sidebar component, and expanded custom-agents listing (23 agent files including Verity sub-prompts and utility agents). Preserved dedication and books sections verbatim. Every feature, agent, pipeline phase, and file path verified against actual source code.

### Changed
- `README.md` — Full rewrite. Updated source tree, file count, feature descriptions, agent registry, custom-agents directory listing. Added Verity Audit Pipeline, Motif Ledger, and phase-aware Verity prompt sections. Corrected Spark thinking budget from 8K to 4K. Updated store count to 14. Added all missing component groups and application services.

### Architecture Impact
- None — no wiring changes

### Migration Notes
- None

---

## [2026-03-27] — Issue fixes r002: 9 bug fixes from repo evaluation

### Summary

Executed all 9 fix prompts from `prompts/arch/r002/` addressing findings from the repo evaluation. Fixed error path cleanup (stale `_activeCallId` + orphan temp messages), revision event forwarding missing `conversationId`, missing `callStart` events for Verity audit/fix calls, duplicate polling intervals in cliActivityStore recovery, silent error swallowing in ClaudeCodeClient, extracted shared stream handler to deduplicate logic across three stores, added abort-on-switchBook, modal close-on-stream-end UX, and system prompt size guard.

### Added
- `src/renderer/stores/streamHandler.ts` — Shared `createStreamHandler()` factory encapsulating guard logic and event dispatch for chatStore, modalChatStore, pitchRoomStore

### Changed
- `src/renderer/stores/chatStore.ts` — Error catch clears `_activeCallId` and filters temp message; `_handleStreamEvent` delegates to shared handler; `switchBook()` aborts active stream before clearing state
- `src/renderer/stores/modalChatStore.ts` — Error catch clears `_activeCallId` and filters temp message; `_handleStreamEvent` delegates to shared handler; added `_closeRequested` flag for close-on-stream-end UX
- `src/renderer/stores/pitchRoomStore.ts` — Error catch clears `_activeCallId` and filters temp message; `_handleStreamEvent` delegates to shared handler
- `src/renderer/stores/cliActivityStore.ts` — Recovery polling uses module-level timer refs to prevent duplicate intervals
- `src/domain/types.ts` — `RevisionQueueEvent` `session:streamEvent` variant now includes optional `conversationId`
- `src/application/RevisionQueueService.ts` — Includes `conversationId` when emitting `session:streamEvent`
- `src/main/ipc/handlers.ts` — Forwards `conversationId` in revision event bridge; added `emitVerityCallStart()` helper + 4 call sites for Verity audit/fix/motif-audit
- `src/infrastructure/claude-cli/ClaudeCodeClient.ts` — EPIPE logged with `console.warn`; DB persistence errors logged on first failure per session; 500KB system prompt size guard before spawn

### Architecture Impact
- New utility: `src/renderer/stores/streamHandler.ts` — imported by chatStore, modalChatStore, pitchRoomStore
- New IPC behavior: Verity pipeline handlers emit synthetic `callStart` events
- `RevisionQueueEvent.session:streamEvent` now carries optional `conversationId`

### Migration Notes
- None — all changes are backward-compatible

---

## [2026-03-27] — Repo evaluation: comprehensive audit of chat bleed, activity monitor, and code quality

### Summary

Executed `prompts/standard/repo-eval.md` — a full audit of stream event isolation, CLI activity monitor coverage, and latent bugs. Traced event flows end-to-end across all 10+ surfaces that spawn CLI calls. Found no critical chat bleed issues; the callId-per-send pattern is robust. Identified 12 findings across medium/low severity: missing `_activeCallId` cleanup in error paths (3 stores), revision event forwarding missing `conversationId`, duplicate polling intervals in cliActivityStore recovery, silent EPIPE/DB-error swallowing, and `--add-dir` exposing all books instead of just the active one.

### Added
- `issues.md` — Full repo evaluation report with 12 findings, coverage matrix, and positive observations

### Architecture Impact
- None — no source code changes, audit output only

### Migration Notes
- None

---

## [2026-03-27] — Add update-website standard prompt (multi-page)

### Summary

Created `prompts/standard/update-website.md` — a meta-prompt that reads the changelog, architecture docs, README, and existing GitHub Pages site assets, then builds a full multi-page GitHub Pages website in `docs/`. Produces 6 HTML pages: landing (index), 10-book evaluation (migrated from old index.html), architecture, changelog, press kit, and contact. Targets three audiences: writers, developers, and press. Shared dark-theme design system with per-agent color coding.

### Added
- `prompts/standard/update-website.md` — 8-step prompt: collect source material → define site map (6 pages) → spec each page → design system tokens → content tone rules → screenshot strategy → build all pages → verify 16-point checklist

### Architecture Impact
- None — no source code changes, prompt tooling only

### Migration Notes
- None

---

## [2026-03-27] — Add address-issues standard prompt

### Summary

Created `prompts/standard/address-issues.md` — a meta-prompt that reads `issues.md` (output of `repo-eval.md`), decomposes findings into numbered `FIX-NN.md` prompts in the next available `prompts/arch/r###/` revision, and generates `MASTER.md` + `STATE.md` for loop execution.

### Added
- `prompts/standard/address-issues.md` — 7-step prompt: parse issues → group by affinity → order by severity → generate fix prompts → generate STATE.md → generate MASTER.md → summary report

### Architecture Impact
- None — no source code changes, prompt tooling only

### Migration Notes
- None

---

## [2026-03-27] — ARCH-12: Audit and fix silent error swallowing

### Summary

Audited all 115 bare `catch {}` blocks across the codebase. Added explanatory comments to 12 uncommented catches in priority files (SettingsService, FileSystemService, MotifLedgerService, RevisionQueueService, bootstrap, handlers). Found that 82 catches already had comments, and the remaining 33 are clearly ENOENT-expected patterns or already log with `console.warn`. No behavioral changes — visibility only.

### Changed
- `src/infrastructure/settings/SettingsService.ts` — Added comments to 2 catches (settings load, CLI detection)
- `src/infrastructure/filesystem/FileSystemService.ts` — Added comments to 2 catches (books dir, active book)
- `src/application/MotifLedgerService.ts` — Added comments to 2 catches (load, getUnauditedChapters)
- `src/application/RevisionQueueService.ts` — Added comments to 2 catches (readCache, readState)
- `src/main/bootstrap.ts` — Added comment to 1 catch (needsBootstrap)
- `src/main/ipc/handlers.ts` — Added comment to 1 catch (author profile load)

### Architecture Impact
- None — comments only

---

## [2026-03-27] — ARCH-09: Slim ChatService to router

### Summary

Final cleanup of ChatService after all extractions. Removed unused `IAuditService` and `IUsageService` dependencies (StreamManager handles usage recording). ChatService is now a clean router at 403 lines (down from 1,218 — 67% reduction).

### Changed
- `src/application/ChatService.ts` — Removed `audit: IAuditService` and `usage: IUsageService` constructor params (no longer directly needed). Final line count: 403.
- `src/main/index.ts` — Updated ChatService constructor call.

### Architecture Impact
- ChatService decomposition complete: from god object (1,218 lines) to clean router (403 lines)
- Extracted services: StreamManager (232), AuditService (350), PitchRoomService (109), HotTakeService (98), AdhocRevisionService (105)

---

## [2026-03-27] — ARCH-07 & ARCH-08: Extract HotTakeService and AdhocRevisionService

### Summary

Extracted `handleHotTake()` into HotTakeService and `handleAdhocRevision()` into AdhocRevisionService. Both implement domain interfaces. ChatService now delegates all three special-purpose conversation flows (pitch-room, hot-take, adhoc-revision) to their own services.

### Added
- `src/application/HotTakeService.ts` — `HotTakeService` implementing `IHotTakeService` (98 lines)
- `src/application/AdhocRevisionService.ts` — `AdhocRevisionService` implementing `IAdhocRevisionService` (105 lines)
- `src/domain/interfaces.ts` — `IHotTakeService`, `IAdhocRevisionService` interfaces

### Changed
- `src/application/ChatService.ts` — Removed `handleHotTake()` and `handleAdhocRevision()`. Added `hotTake: IHotTakeService` and `adhocRevision: IAdhocRevisionService` constructor params. ChatService: 559→407 lines.
- `src/main/index.ts` — Instantiate HotTakeService and AdhocRevisionService, inject into ChatService.

### Architecture Impact
- New interfaces: `IHotTakeService`, `IAdhocRevisionService` in domain layer
- New services: `HotTakeService`, `AdhocRevisionService` in application layer
- ChatService reduced from 1,218→407 lines (67% reduction)

### Migration Notes
- None — internal refactor only

---

## [2026-03-27] — ARCH-06: Extract PitchRoomService from ChatService

### Summary

Extracted `handlePitchRoomMessage()` from ChatService into a new `PitchRoomService` behind an `IPitchRoomService` interface. StreamManager is now instantiated externally in main/index.ts and shared between ChatService and PitchRoomService (required for correct active-stream tracking).

### Added
- `src/application/PitchRoomService.ts` — `PitchRoomService` class implementing `IPitchRoomService` (109 lines)
- `src/domain/interfaces.ts` — `IPitchRoomService` interface (handleMessage)

### Changed
- `src/application/ChatService.ts` — Removed `handlePitchRoomMessage()`. Added `pitchRoom: IPitchRoomService` and `streamManager: StreamManager` constructor params. StreamManager no longer created internally. ChatService: 637→559 lines.
- `src/main/index.ts` — StreamManager created externally and injected into both ChatService and PitchRoomService. PitchRoomService instantiated and passed to ChatService.

### Architecture Impact
- New interface: `IPitchRoomService` in domain layer
- New service: `PitchRoomService` in application layer
- StreamManager now externally owned (shared across services)

### Migration Notes
- None — internal refactor only

---

## [2026-03-27] — ARCH-05: Extract AuditService from ChatService

### Summary

Extracted `auditChapter()`, `fixChapter()`, and `runMotifAudit()` from ChatService into a new `AuditService` behind an `IAuditService` interface. These three methods form a cohesive audit-and-fix subsystem. ChatService's `handleAdhocRevision` now delegates to `this.audit.runMotifAudit()`. IPC handlers route audit channels directly to the audit service.

### Added
- `src/application/AuditService.ts` — `AuditService` class implementing `IAuditService` (350 lines)
- `src/domain/interfaces.ts` — `IAuditService` interface (auditChapter, fixChapter, runMotifAudit)

### Changed
- `src/application/ChatService.ts` — Removed 3 method implementations (~320 lines). Added `audit: IAuditService` constructor param. ChatService reduced from 1,121→637 lines.
- `src/domain/interfaces.ts` — Moved audit methods from `IChatService` to new `IAuditService`
- `src/main/ipc/handlers.ts` — Added `audit: IAuditService` to services param. Routed verity:auditChapter, verity:fixChapter, verity:fixChapterWithAudit, verity:runMotifAudit to `services.audit`
- `src/main/index.ts` — Instantiate `AuditService`, inject into ChatService and registerIpcHandlers

### Architecture Impact
- New interface: `IAuditService` in domain layer
- New service: `AuditService` in application layer
- ChatService no longer owns audit/fix logic

### Migration Notes
- None — internal refactor only

---

## [2026-03-27] — ARCH-04: Extract StreamManager from ChatService

### Summary

Extracted `StreamManager` and `resolveThinkingBudget()` from ChatService. StreamManager owns the active-streams map and the repetitive register → accumulate → save → record usage → cleanup lifecycle. All four manual stream patterns in ChatService (`sendMessage`, `handleHotTake`, `handleAdhocRevision`, `handlePitchRoomMessage`) now delegate to `StreamManager.startStream()`.

### Added
- `src/application/StreamManager.ts` — `StreamManager` class: `startStream()`, `resetChangedFiles()`, `getActiveStream()`, `getActiveStreamForBook()`, `getLastChangedFiles()`, `cleanupAbortedStream()`, `cleanupErroredStream()`
- `src/application/thinkingBudget.ts` — `resolveThinkingBudget()` pure function (per-message override → global override → per-agent default → undefined)

### Changed
- `src/application/ChatService.ts` — Removed `private activeStreams` and `private lastChangedFiles` fields. Added `private streamManager: StreamManager`. All four stream handler methods now use `streamManager.startStream()` instead of manual buffer/cleanup patterns. Replaced inline `resolveThinkingBudget` with import from `./thinkingBudget`.

### Architecture Impact
- New classes: `StreamManager` (application layer), `resolveThinkingBudget` (application layer)
- ChatService stream code reduced by ~250 lines of duplicated buffer/cleanup logic
- `handlePitchRoomMessage` dead `streamSucceeded` flag eliminated

### Migration Notes
- None — internal refactor only

---

## [2026-03-27] — ARCH-03: Add IChatService and IUsageService interfaces

### Summary

Added `IChatService` (14 methods) and `IUsageService` (3 methods) interfaces to the domain layer. The IPC handlers now depend on these abstractions instead of concrete application classes. ChatService's constructor now takes `IUsageService` instead of `UsageService`. Both concrete classes have `implements` clauses.

### Added
- `src/domain/interfaces.ts` — `IChatService` interface (sendMessage, createConversation, getConversations, getMessages, abortStream, getActiveStream, getActiveStreamForBook, getLastDiagnostics, getLastChangedFiles, isCliIdle, recoverOrphanedSessions, getRecoveredOrphans, auditChapter, fixChapter, runMotifAudit)
- `src/domain/interfaces.ts` — `IUsageService` interface (recordUsage, getSummary, getByConversation)

### Changed
- `src/domain/interfaces.ts` — Added imports: `ActiveStreamInfo`, `AuditResult`, `ContextDiagnostics`, `ConversationPurpose`
- `src/application/ChatService.ts` — `implements IChatService`. Constructor param `usage: UsageService` → `usage: IUsageService`. Removed concrete `UsageService` import.
- `src/application/UsageService.ts` — `implements IUsageService`
- `src/main/ipc/handlers.ts` — Replaced `import type { ChatService }` and `import type { UsageService }` with `IChatService` and `IUsageService` from `@domain/interfaces`. Updated `registerIpcHandlers` signature.

### Architecture Impact
- New interfaces: `IChatService`, `IUsageService` in domain layer
- IPC handlers no longer import from `@app/` — fully interface-dependent
- ChatService constructor dependency: `UsageService` → `IUsageService`

### Migration Notes
- None — purely additive interface extraction

---

## [2026-03-27] — ARCH-13: Add database migration system

### Summary

Added a forward-only SQLite migration system. Migrations are defined as sequential versioned entries in `migrations.ts`, each running in its own transaction. The system tracks applied versions in a `schema_version` table. Converted the existing ad hoc ALTER TABLE check (conversations.purpose column) into a proper v1 migration.

### Added
- `src/infrastructure/database/migrations.ts` — `Migration` type, `MIGRATIONS` array (v0 baseline + v1 purpose column), `runMigrations()` function

### Changed
- `src/infrastructure/database/schema.ts` — Replaced ad hoc ALTER TABLE check with `runMigrations(db)` call. Added import of `runMigrations`.

### Architecture Impact
- New table: `schema_version` (version INTEGER, applied_at TEXT, description TEXT)
- Future schema changes go in `MIGRATIONS` array instead of ad hoc ALTER TABLE checks

### Migration Notes
- Existing databases get the `schema_version` table created automatically and v0+v1 recorded on next startup. No data loss.

---

## [2026-03-27] — ARCH-14: Standardize agent filenames

### Summary

Standardized all agent prompt filenames to `UPPER-CASE.md` convention. Renamed `FORGE.MD` → `FORGE.md` (extension casing) and `Quill.md` → `QUILL.md` (name casing). Added a rename migration in `bootstrap.ts` so existing user installations get their files renamed automatically on next startup.

### Changed
- `agents/FORGE.MD` → `agents/FORGE.md` — Extension casing standardized
- `agents/Quill.md` → `agents/QUILL.md` — Name casing standardized
- `src/domain/constants.ts` — `AGENT_REGISTRY.Forge.filename`: `'FORGE.MD'` → `'FORGE.md'`, `.Quill.filename`: `'Quill.md'` → `'QUILL.md'`
- `src/main/bootstrap.ts` — Added agent rename migration step in `ensureAgents()` (runs before file copy)
- `docs/architecture/DOMAIN.md` — Agent registry table updated with correct filenames

### Architecture Impact
- None — cosmetic filename change + migration

### Migration Notes
- Users with existing `custom-agents/` directories: `FORGE.MD` is renamed to `FORGE.md` and `Quill.md` is renamed to `QUILL.md` automatically via the bootstrap migration on next startup

---

## [2026-03-27] — ARCH-11: Clean up Wrangler vestige

### Summary

Updated the Wrangler agent's role from 'Context Planner' to 'Revision Plan Parser' to accurately reflect its actual usage. The Wrangler is only used by `RevisionQueueService` for parsing Forge's revision plan output — the two-call context planning pattern was never implemented.

### Changed
- `src/domain/constants.ts` — `AGENT_REGISTRY.Wrangler.role`: `'Context Planner'` → `'Revision Plan Parser'`
- `docs/architecture/DOMAIN.md` — Updated Wrangler role in Agent Registry table

### Architecture Impact
- None — cosmetic label change only

### Migration Notes
- None

---

## [2026-03-27] — ARCH-10: Document renderer value imports exception

### Summary

Documented the formal exception that allows the renderer layer to import pure data constants and pure functions from `@domain/constants` and `@domain/statusMessages`. These are statically defined values with zero Node.js dependencies — routing them through the IPC bridge would add complexity for no safety benefit.

### Changed
- `src/domain/constants.ts` — Added header comment noting the renderer value import exception
- `docs/architecture/ARCHITECTURE.md` — Added "Renderer Value Import Exception" section with criteria, allowed imports list, and exclusions
- `docs/architecture/RENDERER.md` — Added callout noting the exception with link to ARCHITECTURE.md

### Architecture Impact
- Formalized existing practice as a documented exception to the "import type only" rule for renderer↔domain

### Migration Notes
- None — no code changes, documentation only

---

## [2026-03-27] — ARCH-02: Extract status messages from constants.ts

### Summary

Moved ~190 lines of status message arrays and helper functions from `src/domain/constants.ts` into a new `src/domain/statusMessages.ts` file. The new file has zero imports — pure functions over static data. constants.ts is now 273 lines (from 466 after ARCH-01, originally 755).

### Added
- `src/domain/statusMessages.ts` — STATUS_PREPARING, STATUS_WAITING, STATUS_RESPONDING, PITCH_ROOM_FLAVOR arrays and their public accessor functions

### Changed
- `src/domain/constants.ts` — Removed all status message arrays and functions (~190 lines)
- `src/domain/index.ts` — Added `export * from './statusMessages'` to barrel export
- `src/application/ChatService.ts` — Import `randomPreparingStatus`, `randomWaitingStatus` from `@domain/statusMessages`
- `src/renderer/hooks/useRotatingStatus.ts` — Import `randomRespondingStatus` from `@domain/statusMessages`
- `src/renderer/stores/chatStore.ts` — Import `randomRespondingStatus` from `@domain/statusMessages`
- `src/renderer/stores/modalChatStore.ts` — Import `randomRespondingStatus` from `@domain/statusMessages`
- `src/renderer/stores/pitchRoomStore.ts` — Split import: `PITCH_ROOM_SLUG` from constants, `randomRespondingStatus` from statusMessages
- `src/renderer/components/PitchRoom/PitchRoomView.tsx` — Split import: `AGENT_REGISTRY` from constants, `randomPitchRoomFlavor` from statusMessages

### Architecture Impact
- New domain file: `src/domain/statusMessages.ts` (zero imports, pure functions)
- No wiring, IPC, or DI changes

### Migration Notes
- None

---

## [2026-03-27] — ARCH-01: Extract prompt templates from constants.ts

### Summary

Moved 9 long-form prompt template strings out of `src/domain/constants.ts` into standalone `.md` files in the `agents/` directory. These are now loaded at runtime via `AgentService.loadRaw()`. Reduces constants.ts from 755 lines to 466 lines. The domain layer no longer contains natural language prompt text — only pure configuration data.

### Added
- `agents/VOICE-SETUP.md` — Voice profile setup instructions (was `VOICE_SETUP_INSTRUCTIONS`)
- `agents/AUTHOR-PROFILE.md` — Author profile setup instructions (was `AUTHOR_PROFILE_INSTRUCTIONS`)
- `agents/PITCH-ROOM.md` — Pitch room brainstorming instructions with `{{BOOKS_PATH}}` placeholder (was `buildPitchRoomInstructions()`)
- `agents/HOT-TAKE.md` — Hot take assessment instructions (was `HOT_TAKE_INSTRUCTIONS`)
- `agents/MOTIF-AUDIT.md` — Scoped phrase & motif audit instructions (was `MOTIF_AUDIT_INSTRUCTIONS`)
- `agents/ADHOC-REVISION.md` — Direct feedback mode instructions (was `ADHOC_REVISION_INSTRUCTIONS`)
- `agents/REVISION-VERIFICATION.md` — Post-revision verification prompt (was `REVISION_VERIFICATION_PROMPT`)
- `agents/VERITY-FIX.md` — Audit fix mode instructions (was `VERITY_FIX_INSTRUCTIONS`)
- `agents/WRANGLER-PARSE.md` — Revision plan JSON parsing prompt (was `WRANGLER_SESSION_PARSE_PROMPT`)

### Changed
- `src/domain/constants.ts` — Removed 9 exported prompt constants/functions (~289 lines). Updated MOTIF_AUDIT_CADENCE comment to reference agent file instead of deleted constant.
- `src/application/ChatService.ts` — Replaced all 8 prompt constant references with `await this.agents.loadRaw()` calls. `buildPitchRoomInstructions()` replaced with template load + `{{BOOKS_PATH}}` regex replace.
- `src/application/RevisionQueueService.ts` — Replaced `WRANGLER_SESSION_PARSE_PROMPT` with `await this.agents.loadRaw('WRANGLER-PARSE.md')`.

### Architecture Impact
- No new IPC channels, stores, or DI wiring changes
- 9 prompt constants moved from compile-time domain constants to runtime-loaded agent files
- `AgentService.loadRaw()` now used for 9 additional files beyond its original audit-agent use case

### Migration Notes
- Users with existing `custom-agents/` directories will get the new files automatically on next startup via `ensureAgents()` (COPYFILE_EXCL — won't overwrite existing files)

---

## [2026-03-27] — Architecture refactor prompt suite

### Summary

Created a complete set of 14 encapsulated refactoring prompts to address the architectural issues documented in `issues.md`. Includes a state tracker for cross-context handoffs, a dependency graph, and a master loop prompt that drives execution through all prompts in order. No production code changes — this is the planning and orchestration layer for the refactor.

### Added
- `prompts/arch/STATE.md` — State tracker with prompt status, dependency graph, and handoff notes
- `prompts/arch/MASTER.md` — Master loop prompt that reads state, picks next prompt, executes, and loops
- `prompts/arch/ARCH-01.md` — Extract prompt templates from constants.ts to agent .md files
- `prompts/arch/ARCH-02.md` — Extract status messages from constants.ts to statusMessages.ts
- `prompts/arch/ARCH-03.md` — Add IChatService and IUsageService interfaces
- `prompts/arch/ARCH-04.md` — Extract StreamManager from ChatService
- `prompts/arch/ARCH-05.md` — Extract AuditService from ChatService
- `prompts/arch/ARCH-06.md` — Extract PitchRoomService from ChatService
- `prompts/arch/ARCH-07.md` — Extract HotTakeService from ChatService
- `prompts/arch/ARCH-08.md` — Extract AdhocRevisionService from ChatService
- `prompts/arch/ARCH-09.md` — Slim ChatService to router (capstone)
- `prompts/arch/ARCH-10.md` — Document renderer value imports exception
- `prompts/arch/ARCH-11.md` — Clean up Wrangler vestige
- `prompts/arch/ARCH-12.md` — Audit and fix silent error swallowing
- `prompts/arch/ARCH-13.md` — Add database migration system
- `prompts/arch/ARCH-14.md` — Standardize agent filenames

### Architecture Impact
- None — no production code changed. This is a planning artifact.

### Migration Notes
- None

---

## [2026-03-27] — Remove phrase ledger, consolidate into motif ledger

### Summary

Eliminated the standalone phrase ledger (`source/phrase-ledger.md`) as a separate artifact. All phrase/repetition tracking now lives exclusively in the `flaggedPhrases` section of `source/motif-ledger.json`. The motif ledger already had this section — the phrase ledger was a legacy Markdown format that duplicated its function. Lumen's Lens 8 audit now writes directly to the motif ledger's `flaggedPhrases` array instead of producing a separate file. The audit violation type `phrase-ledger-hit` was renamed to `flagged-phrase` across all types, agent prompts, and UI code.

### Changed
- `src/domain/types.ts` — Renamed `AuditViolationType` variant `'phrase-ledger-hit'` → `'flagged-phrase'`
- `src/domain/constants.ts` — Removed `source/phrase-ledger.md` from `AGENT_READ_GUIDANCE` (Verity, Lumen). Removed `phraseLedger` from `FILE_MANIFEST_KEYS`. Renamed `PHRASE_AUDIT_INSTRUCTIONS` → `MOTIF_AUDIT_INSTRUCTIONS` (now writes to motif-ledger.json). Renamed `PHRASE_AUDIT_CADENCE` → `MOTIF_AUDIT_CADENCE`. Updated `VERITY_FIX_INSTRUCTIONS` to use `flagged-phrase` violation type.
- `src/application/ChatService.ts` — Renamed `runPhraseAudit()` → `runMotifAudit()`. Audit chapter now loads `flaggedPhrases` from motif-ledger.json instead of reading phrase-ledger.md. Updated ad hoc revision pre-step.
- `src/main/ipc/handlers.ts` — Renamed IPC channel `verity:runPhraseAudit` → `verity:runMotifAudit`
- `src/preload/index.ts` — Renamed bridge method `runPhraseAudit` → `runMotifAudit`
- `src/renderer/stores/autoDraftStore.ts` — Renamed `PHRASE_AUDIT_CADENCE` → `MOTIF_AUDIT_CADENCE`, updated periodic audit labels and method calls
- `agents/LUMEN.md` — Lens 8 now writes flaggedPhrases to motif-ledger.json instead of phrase-ledger.md. Updated file ownership table.
- `agents/VERITY-AUDIT.md` — Renamed violation type, updated input description and flagging rules
- `agents/VERITY-DRAFT.md` — Removed phrase-ledger.md fallback, references motif ledger only
- `agents/VERITY-REVISION.md` — Removed phrase-ledger.md fallback, references motif ledger categories
- `agents/VERITY-LEDGER.md` — Removed migration instruction from phrase-ledger.md, updated flaggedPhrases description
- `agents/VERITY-LEGACY.md` — Replaced entire Phrase Ledger Format section with Motif Ledger integration. Updated pre-write, post-write, cross-check, and enforcement rules.
- `agents/VERITY-SCAFFOLD.md` — Updated "do not load" instruction

### Removed
- `source/phrase-ledger.md` concept — no longer produced or consumed by any agent or service
- `phraseLedger` key from `FILE_MANIFEST_KEYS`

### Architecture Impact
- Renamed IPC channel: `verity:runPhraseAudit` → `verity:runMotifAudit`
- Renamed bridge method: `verity.runPhraseAudit` → `verity.runMotifAudit`
- Renamed service method: `ChatService.runPhraseAudit()` → `ChatService.runMotifAudit()`
- `FILE_MANIFEST_KEYS` reduced from 14 to 13 entries

### Migration Notes
- Existing books with a `source/phrase-ledger.md` file: the file will be ignored. Its data should be manually migrated to the motif ledger's `flaggedPhrases` section if desired, but the system no longer reads or writes it.
- The IPC channel rename (`verity:runPhraseAudit` → `verity:runMotifAudit`) is a breaking change for any code calling the old channel name.

---

## [2026-03-27] — Create full architecture documentation from scratch

### Summary

Created all six architecture documentation files by reading every source file in the codebase and documenting the actual state. Covers all 5 layers: domain types/interfaces/constants, infrastructure modules and database schema, application services and orchestration logic, IPC channels and preload bridge shape, and renderer stores/components/views. Every file path, method signature, and IPC channel documented matches the actual code.

### Added
- `docs/architecture/ARCHITECTURE.md` — Master overview: layer diagram, source tree, service dependency graph, conventions, tech stack
- `docs/architecture/DOMAIN.md` — All types (60+ types cataloged), all interfaces (11 interfaces with full method tables), all constants
- `docs/architecture/INFRASTRUCTURE.md` — 6 infrastructure modules, 5 database tables with column details, CLI integration protocol, file watcher docs
- `docs/architecture/APPLICATION.md` — 8 application services with method tables, context assembly strategy, conversation compaction rules
- `docs/architecture/IPC.md` — 80+ IPC channels across 17 namespaces, 7 push events, full `window.novelEngine` preload bridge type shape
- `docs/architecture/RENDERER.md` — 13 Zustand stores, 8 views, 12 component groups (50+ components), 5 hooks

### Architecture Impact
- None — no wiring changes. Documentation only.

### Migration Notes
- None

---

## [2026-03-27] — Move architecture docs to docs/architecture/ subfolder

### Summary

Relocated all architecture documentation references from `docs/` to `docs/architecture/`. The `docs/` root already contained a landing page (`index.html`, `og-image.png`), so architecture docs now live in their own subfolder to avoid mixing concerns. Created the `docs/architecture/` directory and updated every reference in `AGENTS.md`.

### Added
- `docs/architecture/` — New directory for all architecture documentation files

### Changed
- `AGENTS.md` — Updated all 20+ references from `docs/*.md` to `docs/architecture/*.md` (Rule section, section headers, Workflow mappings, Edge Cases)

### Architecture Impact
- Documentation path convention changed: `docs/architecture/` is now the canonical location for ARCHITECTURE.md, DOMAIN.md, INFRASTRUCTURE.md, APPLICATION.md, IPC.md, RENDERER.md

### Migration Notes
- Any existing `docs/*.md` architecture files (if created manually) should be moved to `docs/architecture/`

---

## [2026-03-27] — Motif Ledger: full-stack feature from domain to UI

### Summary

Added the Motif Ledger — a structured JSON-backed system for tracking motif systems, character entries, structural devices, foreshadow threads, minor characters, flagged phrases, and audit logs per book. The domain types and application service were already built in a prior session; this session completed the IPC wiring, preload bridge, Zustand store, view routing, sidebar navigation, and all 7 CRUD tab panels.

### Added
- `src/main/ipc/handlers.ts` — Added `motifLedger:load`, `motifLedger:save`, `motifLedger:getUnauditedChapters` IPC handlers
- `src/preload/index.ts` — Added `motifLedger` namespace to the contextBridge API
- `src/renderer/stores/motifLedgerStore.ts` — Zustand store with full CRUD for all 7 ledger sections, dirty tracking, save/load
- `src/renderer/components/MotifLedger/MotifLedgerView.tsx` — Main view with 7-tab navigation, save button, Cmd+S shortcut
- `src/renderer/components/MotifLedger/SystemsTab.tsx` — Motif systems CRUD
- `src/renderer/components/MotifLedger/EntriesTab.tsx` — Character motif entries CRUD with filtering
- `src/renderer/components/MotifLedger/StructuralTab.tsx` — Structural devices CRUD
- `src/renderer/components/MotifLedger/ForeshadowTab.tsx` — Foreshadow registry with status grouping
- `src/renderer/components/MotifLedger/MinorCharactersTab.tsx` — Minor character catch-all CRUD
- `src/renderer/components/MotifLedger/FlaggedPhrasesTab.tsx` — Flagged phrases CRUD with category-specific fields
- `src/renderer/components/MotifLedger/AuditLogTab.tsx` — Audit log with unaudited chapter warnings

### Changed
- `src/main/ipc/handlers.ts` — Added `IMotifLedgerService` to services type, `MotifLedger` to type imports
- `src/preload/index.ts` — Added `MotifLedger` type import
- `src/renderer/stores/viewStore.ts` — Added `'motif-ledger'` to `ViewId`
- `src/renderer/components/Layout/AppLayout.tsx` — Added `MotifLedgerView` to `ViewContent`
- `src/renderer/components/Layout/Sidebar.tsx` — Added motif-ledger nav item

### Architecture Impact
- New IPC channels: `motifLedger:load`, `motifLedger:save`, `motifLedger:getUnauditedChapters`
- New preload bridge namespace: `window.novelEngine.motifLedger`
- New Zustand store: `motifLedgerStore`
- New view: `motif-ledger` in `ViewId`

### Migration Notes
None

---

## [2026-03-29] — Small queue intake: 13-session program for 14 feature requests

### Summary

Processed the full small feature request backlog into a structured 13-session build program at `prompts/feature-requests/intake/small-queue/`. Each session is a discrete, ordered engineering spec. The program covers UI bugs, sidebar/nav restructure, new views (reading mode, chapter deep dive), and smaller feature additions (saved prompts, about.json rich display, query letter mode). No source code was changed this session — only the program structure and prompt files were created.

### Added
- `FORGE-CONFIG.md` — First-run program configuration for Novel Engine. Captures stack, module registry, conventions, verification commands, and custom architecture rules. Used by all future Forge runs.
- `prompts/feature-requests/intake/small-queue/MASTER.md` — Master loop prompt. Instructs the executing agent to iterate through sessions until all are done.
- `prompts/feature-requests/intake/small-queue/STATE.md` — Session state tracker. All 13 sessions start as pending.
- `prompts/feature-requests/intake/small-queue/SESSION-01.md` — Bug cluster: revision queue select overflow, sidebar compression, CLI panel scrollbars.
- `prompts/feature-requests/intake/small-queue/SESSION-02.md` — Done confirm box (first-draft = celebration modal) + onboarding guide pipeline selector fix.
- `prompts/feature-requests/intake/small-queue/SESSION-03.md` — Book dropdown redesign: simplify to books + New Book + Library panel. Hide archived series groups.
- `prompts/feature-requests/intake/small-queue/SESSION-04.md` — Sidebar chat expandable: hot take and adhoc revision nested under Chat. Help button relocated to nav bottom.
- `prompts/feature-requests/intake/small-queue/SESSION-05.md` — Motif Ledger moved from standalone nav item to a tab inside FilesView.
- `prompts/feature-requests/intake/small-queue/SESSION-06.md` — Archive series: single-action UI button in SeriesModal to archive all books in a series.
- `prompts/feature-requests/intake/small-queue/SESSION-07.md` — Settings reorganization: four tabs (Writing, Providers, Appearance, Profile).
- `prompts/feature-requests/intake/small-queue/SESSION-08.md` — Saved prompt library: SavedPrompt domain type, AppSettings field, Saved tab in Quick Actions.
- `prompts/feature-requests/intake/small-queue/SESSION-09.md` — About.json rich display: dynamic key/value card in FilesView when about.json is selected.
- `prompts/feature-requests/intake/small-queue/SESSION-10.md` — Query letter / traditional publishing Quick Actions for Quill + HELPER.md improvements + user_guide meta prompt.
- `prompts/feature-requests/intake/small-queue/SESSION-11.md` — Chapter deep dive backend: IChatService.deepDive, ChatService implementation, IPC handler, preload bridge.
- `prompts/feature-requests/intake/small-queue/SESSION-12.md` — Chapter deep dive UI: Deep Dive button in FilesView chapter toolbar.
- `prompts/feature-requests/intake/small-queue/SESSION-13.md` — Reading mode: ManuscriptAssembly type, IFileSystemService.assembleManuscript, IPC, ReadingModeView component, Build view entry point.

### Architecture Impact
- SESSION-08 (when executed): New type `SavedPrompt` in `src/domain/types.ts`; new field `savedPrompts` in `AppSettings`; updated `DEFAULT_SETTINGS` in `src/domain/constants.ts`
- SESSION-11 (when executed): New method on `IChatService`; new IPC channel `chat:deepDive`; new bridge method `window.novelEngine.chat.deepDive`
- SESSION-13 (when executed): New type `ManuscriptAssembly` in `src/domain/types.ts`; new method on `IFileSystemService`; new IPC channel `books:assembleManuscript`; new view `'reading'` in `ViewId`; new component `src/renderer/components/Reading/ReadingModeView.tsx`
- SESSION-05 (when executed): Removes `'motif-ledger'` from `ViewId`; zustand persist migration needed (version bump)

### Migration Notes
- SESSION-05 removes `'motif-ledger'` from `ViewId`. Requires `version: 2` + `migrate` in viewStore persist config to handle users who have `'motif-ledger'` as their persisted currentView.

---

## [2026-07-02] — Add Codex CLI detection surface

### Summary

Added Codex CLI detection beside the existing Claude and Ollama checks. The settings service now probes `codex --version` non-interactively, persists `hasCodexCli`, and exposes the result through IPC, preload, and the settings Zustand store for future provider switching UI work.

### Changed
- `src/domain/interfaces.ts` — Added `ISettingsService.detectCodexCli()`.
- `src/infrastructure/settings/SettingsService.ts` — Added `detectCodexCli()` using non-interactive `codex --version` with a 10s timeout.
- `src/main/ipc/handlers.ts` — Added `settings:detectCodexCli` IPC handler.
- `src/preload/index.ts` — Added `window.novelEngine.settings.detectCodexCli()` bridge method.
- `src/renderer/stores/settingsStore.ts` — Added `detectCodexCli()` action that refreshes settings after probing.
- `docs/architecture/DOMAIN.md` — Documented the new settings contract and current Codex/Ollama provider/settings shapes.
- `docs/architecture/INFRASTRUCTURE.md` — Documented Codex and Ollama CLI detection behavior in `SettingsService`.
- `docs/architecture/IPC.md` — Documented the new Codex detection channel and preload method.
- `docs/architecture/RENDERER.md` — Documented the new settings store detection action.

### Architecture Impact
- New IPC channel: `settings:detectCodexCli`
- New preload bridge method: `window.novelEngine.settings.detectCodexCli()`
- Extended settings service contract: `ISettingsService.detectCodexCli()`

### Migration Notes
- None

---

## [2026-07-02] — Add Codex CLI provider client

### Summary

Added the infrastructure provider for Codex CLI. `CodexCliClient` implements `IModelProvider`, invokes `codex exec --json` through a non-interactive stdin prompt, streams JSONL assistant output into Novel Engine stream events, persists stream events in SQLite batches, and supports active-process idle checks and abort cleanup.

### Added
- `src/infrastructure/codex-cli/CodexCliClient.ts` — Implements the built-in Codex CLI provider with availability checks, prompt construction, JSONL/text streaming, usage handling, event persistence, and SIGTERM/SIGKILL abort support.
- `src/infrastructure/codex-cli/index.ts` — Barrel export for the Codex CLI provider.

### Changed
- `docs/architecture/ARCHITECTURE.md` — Added `src/infrastructure/codex-cli/` to the source tree and Codex CLI to the technology stack.
- `docs/architecture/INFRASTRUCTURE.md` — Added the `codex-cli/` module inventory and documented the chosen `codex exec --json` invocation.

### Architecture Impact
- New infrastructure module: `src/infrastructure/codex-cli/`
- New provider implementation: `CodexCliClient` implements `IModelProvider`
- New runtime dependency path: Codex CLI provider → local `codex exec --json`

### Migration Notes
- None

---

## [2026-07-02] — Register Codex provider at startup

### Summary

Registered Codex CLI as a built-in provider during app startup. The composition root now instantiates `CodexCliClient`, enables it when `codex --version` succeeds, persists `hasCodexCli`, discovers models from `~/.codex/models_cache.json` when available, and falls back to a built-in `gpt-5.3-codex` model.

### Changed
- `src/main/index.ts` — Imports and registers `CodexCliClient`, adds Codex model discovery, persists Codex CLI availability, and skips Codex in the user-provider loop.
- `src/domain/constants.ts` — Adds fallback Codex model `gpt-5.3-codex` and default model metadata to the built-in Codex provider config.
- `docs/architecture/ARCHITECTURE.md` — Updates the service dependency graph for Codex, Ollama, llama-server, and provider registry startup wiring.
- `docs/architecture/DOMAIN.md` — Documents the current built-in provider IDs and four built-in provider configs.
- `docs/architecture/INFRASTRUCTURE.md` — Documents Codex startup registration and model discovery fallback behavior.

### Architecture Impact
- New composition root wiring: `src/main/index.ts` instantiates `CodexCliClient(booksDir, db)`.
- New startup model discovery path: `~/.codex/models_cache.json` → built-in `gpt-5.3-codex` fallback.
- Settings persistence: startup updates `hasCodexCli` based on `CodexCliClient.isAvailable()`.

### Migration Notes
- None

---

## [2026-07-02] — Polish provider switching UI

### Summary

Updated Settings and onboarding copy so Codex CLI is presented as a first-class built-in backend alongside Claude CLI, Ollama, and llama-server. Provider cards now show clear labels, active-provider state, active switching, and local CLI checks for Claude/Codex without exposing endpoint fields for Codex.

### Changed
- `src/renderer/components/Settings/ProviderSection.tsx` — Added Codex/Ollama type labels, active badges, active-provider switching, provider-neutral copy, and kept endpoint editing scoped to Ollama/llama-server.
- `src/renderer/components/Settings/SettingsView.tsx` — Replaced Claude-only status copy with Claude/Codex built-in CLI checks and clarified model selection switches the active provider.
- `src/renderer/components/Onboarding/OnboardingWizard.tsx` — Updated onboarding setup and ready summary to accept Claude CLI or Codex CLI as local built-in backends.
- `src/renderer/stores/providerStore.ts` — Reloads settings after `setDefault()` so active provider state refreshes cleanly.
- `docs/architecture/RENDERER.md` — Documented provider switching UI, provider store refresh behavior, and Codex-aware onboarding.

### Architecture Impact
- Renderer state flow: `providerStore.setDefault()` now reloads `settingsStore` after `providers:setDefault`.
- No new IPC channels — existing `providers:setDefault`, `settings:detectClaudeCli`, and `settings:detectCodexCli` are reused.

### Migration Notes
- None

---

## [2026-07-02] — Unify Settings model pickers

### Summary

Primary and Secondary Model selection now render from the same available-provider model list exposed by `models.getAvailable()`. Secondary model selection is provider-neutral, persists only `secondaryModel`, and chapter audits now resolve that secondary model through the provider registry before falling back to the primary model.

### Changed
- `src/renderer/components/Settings/SettingsView.tsx` — Removed Claude-only secondary filtering, reused grouped available-provider model buttons for both pickers, added empty-list guidance, and clarified secondary model copy.
- `src/application/AuditService.ts` — Resolves `AppSettings.secondaryModel` through `IProviderRegistry` for chapter audits before falling back to the primary model.
- `docs/architecture/RENDERER.md` — Documented that both Settings model pickers use the same available-provider groups and only primary changes switch the active provider.
- `docs/architecture/APPLICATION.md` — Documented provider-registry secondary model resolution for `AuditService.auditChapter()`.

### Architecture Impact
- Application behavior change: `AuditService.auditChapter()` can route `secondaryModel` to any registered available provider through `IProviderRegistry`.
- Renderer behavior change: `SettingsView.tsx` uses one grouped model list for primary and secondary pickers.
- No new IPC channels or preload bridge methods.

### Migration Notes
- None

---

## [2026-07-02] — Codex add-dir compatibility session program

### Summary

Created a Forge session program for fixing the Codex provider runtime failure where `codex exec` rejects `--add-dir`. The program captures the screenshot bug report, scopes the fix to `CodexCliClient`, and requires infrastructure documentation plus changelog updates during implementation.

### Added
- `prompts/session-program/program-006/input-files/bug-report.md` — Captures the screenshot symptoms, initial code pointers, and expected outcome.
- `prompts/session-program/program-006/SESSION-01.md` — Defines the implementation session for conditional Codex CLI `--add-dir` support.
- `prompts/session-program/program-006/STATE.md` — Tracks session status, scope, design decisions, and handoff notes.
- `prompts/session-program/program-006/MASTER.md` — Defines the execution protocol, recovery steps, and final report requirements.

### Architecture Impact
None — prompt program only, no source wiring changes.

### Migration Notes
None

---

## [2026-07-02] — Codex add-dir compatibility fix

### Summary

`src/infrastructure/codex-cli/CodexCliClient.ts` now detects whether the installed Codex CLI supports `--add-dir` before spawning `codex exec`. Compatible installs keep the broader books-directory workspace, while older installs fall back to `--cd`-scoped access with a main-process warning instead of failing immediately.

### Changed
- `src/infrastructure/codex-cli/CodexCliClient.ts` — Added cached `codex exec --help` detection for `--add-dir`, conditional argument construction, and cache invalidation.
- `docs/architecture/INFRASTRUCTURE.md` — Documented conditional Codex CLI `--add-dir` support and fallback behavior.

### Fixed
- `src/infrastructure/codex-cli/CodexCliClient.ts` — Prevents chat requests from hard-failing on Codex CLI installations that reject `--add-dir`.

### Architecture Impact
- CLI invocation behavior: `CodexCliClient` now branches on local `codex exec --help` output before adding `--add-dir <booksDir>`.
- No domain contracts, IPC channels, renderer stores, or schema changes.

### Migration Notes
None

---

## [2026-07-02] — Harden Codex CLI workspace fallback

### Summary

`./src/infrastructure/codex-cli/CodexCliClient.ts` now validates the Codex CLI working directory before launch and reports the non-`--add-dir` fallback as a stream status event instead of only writing a console warning.

### Changed
- `./src/infrastructure/codex-cli/CodexCliClient.ts` — Added explicit workspace planning for Codex CLI launches, active-book fallback mode, and spawn logging that includes the selected workspace mode.
- `./docs/architecture/INFRASTRUCTURE.md` — Documented Codex CLI workspace planning, early directory validation, and fallback status diagnostics.

### Fixed
- `./src/infrastructure/codex-cli/CodexCliClient.ts` — Emits a clear error before spawn when the planned working directory is missing and emits an observable status event when older Codex CLI installs run with active-book-only workspace access.

### Architecture Impact
- None — no new dependencies, IPC channels, stores, or schema changes.

### Migration Notes
- None

---
## [2026-07-02] — Ollama CLI runner

### Summary

`./src/infrastructure/ollama-cli/OllamaCliRunner.ts` adds a focused wrapper around the local `ollama` command so later sessions can make local Ollama detection, model discovery, service startup, and smoke tests CLI-first without adding command parsing to the chat client.

### Added
- `./src/infrastructure/ollama-cli/OllamaCliRunner.ts` — Wraps `ollama --version`, `ollama list`, `ollama show`, `ollama serve`, and `ollama run` smoke tests with timeout-safe boolean/empty-list fallbacks.

### Changed
- `./src/infrastructure/ollama-cli/index.ts` — Exports `OllamaCliRunner` and `OllamaCliModel`.
- `./docs/architecture/INFRASTRUCTURE.md` — Documents the Ollama CLI/API hybrid module and runner behavior.
- `./docs/architecture/ARCHITECTURE.md` — Lists `ollama-cli`, `llama-server`, and provider infrastructure files in the source tree and technology stack.

### Architecture Impact
- New infrastructure utility: `OllamaCliRunner` centralizes local `ollama` command invocation for future Ollama provider routing.
- No new domain contracts, IPC channels, renderer stores, database schema changes, or composition-root wiring.

### Migration Notes
None

---
## [2026-07-02] — CLI-first Ollama provider routing

### Summary

`./src/infrastructure/ollama-cli/OllamaCodeClient.ts` now treats local Ollama as a CLI-first provider for availability while preserving `/api/chat` for structured streaming and tool-use. Startup model discovery in `./src/main/index.ts` uses `OllamaCliRunner` for local models and context windows, with HTTP discovery retained for remote Ollama endpoints.

### Changed
- `./src/infrastructure/ollama-cli/OllamaCodeClient.ts` — Injects `OllamaCliRunner`, checks local CLI availability before API reachability, attempts `ollama serve`, and verifies the local API before chat streaming.
- `./src/main/index.ts` — Instantiates one `OllamaCliRunner`, passes it into `OllamaCodeClient`, uses CLI-backed model discovery for local Ollama, and keeps HTTP discovery for remote hosts.
- `./docs/architecture/INFRASTRUCTURE.md` — Documents local CLI-first availability, local API readiness before chat, and remote HTTP behavior.
- `./docs/architecture/ARCHITECTURE.md` — Updates the composition root dependency graph for `OllamaCliRunner` injection.

### Architecture Impact
- New dependency wiring: `OllamaCodeClient` receives `OllamaCliRunner` from `./src/main/index.ts`.
- Provider behavior change: local Ollama availability is based on CLI detection and model listing before API-only failure; remote Ollama remains HTTP-based.
- No new IPC channels, renderer stores, database schema changes, or domain contracts.

### Migration Notes
None

---
## [2026-07-02] — CLI-first Ollama settings copy

### Summary

Settings now presents Ollama as a local CLI-first provider. The Providers tab shows Ollama CLI status alongside Claude and Codex, explains that local models come from `ollama pull model-name` and `ollama list`, and keeps the endpoint field as an advanced override for remote Ollama hosts.

### Changed
- `./src/renderer/components/Settings/SettingsView.tsx` — Added Ollama CLI to built-in CLI status, updated provider guidance, and clarified empty-model copy for local Ollama pulls.
- `./src/renderer/components/Settings/ProviderSection.tsx` — Renamed Ollama endpoint copy to an advanced override, added CLI discovery help, and labeled the provider badge as Ollama CLI.
- `./docs/architecture/RENDERER.md` — Documented Settings and ProviderSection CLI-first Ollama behavior.

### Architecture Impact
- Renderer behavior change: Settings now calls the existing `settings:detectOllamaCli` bridge from the built-in CLI status section.
- No new IPC channels, preload methods, stores, database schema changes, or domain contracts.

### Migration Notes
None

---

## [2026-07-08] — Codex silent-exit fix session program

### Summary

Created a Forge session program for the Codex CLI bug where Novel Engine starts Codex, the process exits in under ten seconds, and the UI shows no useful error. The program scopes the fix to `./src/infrastructure/codex-cli/CodexCliClient.ts`: treat no-output Codex exits as errors, preserve synthetic completion only when assistant text exists, and add bounded exit diagnostics.

### Added
- `./prompts/session-program/program-015/input-files/bug-report.md` — Captures the user report, source observations, local Codex version check, likely failure mode, and expected outcome.
- `./prompts/session-program/program-015/SESSION-01.md` — Defines the implementation session for Codex silent-exit diagnostics and no-output error handling.
- `./prompts/session-program/program-015/STATE.md` — Tracks session status, scope, design decisions, and handoff notes.
- `./prompts/session-program/program-015/MASTER.md` — Defines the execution protocol, recovery steps, stopping conditions, and final report requirements.

### Architecture Impact
- None — prompt program only, no source wiring changes.

### Migration Notes
None

---

## [2026-07-08] — Surface silent Codex CLI exits as errors

### Summary

`./src/infrastructure/codex-cli/CodexCliClient.ts` now treats Codex runs that close without assistant text or usage as failures instead of successful empty responses. The provider keeps synthetic completion only for text-without-usage runs, captures bounded stdout/stderr diagnostics, and forwards native Codex error JSON as stream errors so the renderer receives a visible failure event.

### Changed
- `./src/infrastructure/codex-cli/CodexCliClient.ts` — Added bounded process diagnostics, parse metadata, native Codex error extraction, and diagnostic close handling for no-output and non-zero exits.
- `./docs/architecture/INFRASTRUCTURE.md` — Documented Codex no-output exit errors, bounded diagnostics, and text-without-usage synthetic completion behavior.
- `./prompts/session-program/program-015/STATE.md` — Marked SESSION-01 complete with verification and handoff notes.

### Fixed
- `./src/infrastructure/codex-cli/CodexCliClient.ts` — Prevents a quick Codex exit with no assistant output from being saved as a successful empty assistant message.

### Architecture Impact
- None — no new dependencies, IPC channels, renderer stores, or schema changes.

### Migration Notes
None

---

## [2026-07-08] — Codex final-output fallback and diagnostics

### Summary

`./src/infrastructure/codex-cli/CodexCliClient.ts` now passes `--output-last-message` to `codex exec` and reads the temporary final-message file when JSON stdout closes cleanly without assistant text. Clean no-output failures now include a bounded parsed event tail, making Codex clean exits easier to diagnose when fallback output is unavailable.

### Changed
- `./src/infrastructure/codex-cli/CodexCliClient.ts` — Added temp final-message file lifecycle, fallback text emission before clean-exit error handling, and parsed Codex event-tail diagnostics.
- `./docs/architecture/INFRASTRUCTURE.md` — Documented Codex `--output-last-message` usage, fallback cleanup, and event-tail diagnostics.
- `./prompts/session-program/program-016/STATE.md` — Marked SESSION-01 complete with verification notes.

### Fixed
- `./src/infrastructure/codex-cli/CodexCliClient.ts` — Recovers assistant text from Codex's final-message file when JSON events omit streamed assistant text.

### Architecture Impact
- CLI invocation behavior: `./src/infrastructure/codex-cli/CodexCliClient.ts` now adds `--output-last-message <tempFile>` to `codex exec` calls.
- No new IPC channels, renderer stores, database schema changes, or domain contracts.

### Migration Notes
None

---

## [2026-07-08] — Codex tool and file event tracking

### Summary

`./src/infrastructure/codex-cli/CodexCliClient.ts` now converts completed Codex tool/file JSON items into Novel Engine stream activity. Codex `file_change` events update `done.filesTouched`, emit tool/progress events, and send one terminal `filesChanged` event so pipeline chats do not fall back to response extraction after Codex already wrote files.

### Changed
- `./src/infrastructure/codex-cli/CodexCliClient.ts` — Added defensive Codex tool/file item extraction, file-change path normalization, tracker file touches, progress inference, zero-duration tool duration events, and terminal `filesChanged` emission.
- `./docs/architecture/INFRASTRUCTURE.md` — Documented Codex tool/file tracking and emitted stream events.
- `./docs/architecture/APPLICATION.md` — Documented `ChatService` reliance on `done.filesTouched` for pipeline post-stream extraction.
- `./prompts/session-program/program-016/STATE.md` — Marked SESSION-02 complete with observed Codex `file_change` event shape.

### Fixed
- `./src/infrastructure/codex-cli/CodexCliClient.ts` — Prevents Codex-written files from being treated as no-file pipeline runs when Codex reports writes through `file_change` JSON items.

### Architecture Impact
- Codex provider stream behavior now emits `toolUse`, `toolDuration`, `progressStage`, `done.filesTouched`, and terminal `filesChanged` for completed file/tool items.
- No new IPC channels, renderer stores, database schema changes, or domain contracts.

### Migration Notes
None

---

## [2026-07-08] — Provider model resolution guardrails

### Summary

Stale model settings now resolve to an available provider model before chat streaming. The provider registry exposes deterministic model resolution, startup repairs stale `settings.json` model/provider pairs, ChatService records and routes streams with the effective model, and Settings shows a warning when the saved primary model is unavailable.

### Changed
- `./src/domain/types.ts` — Added `ResolvedModelSelection` for requested/effective model fallback results.
- `./src/domain/interfaces.ts` — Added `IProviderRegistry.resolveModelSelection()` to the provider registry contract.
- `./src/infrastructure/providers/ProviderRegistry.ts` — Added deterministic model fallback and warning emission before dispatching fallback model streams.
- `./src/main/index.ts` — Reconciles stale startup `model` and `activeProviderId` settings after provider registration.
- `./src/application/ChatService.ts` — Uses the effective model for provider routing, logs, stream metadata, and provider calls.
- `./src/renderer/components/Settings/SettingsView.tsx` — Shows stale primary-model warning and falls back visually to the first available model.
- `./docs/architecture/DOMAIN.md` — Documents the new model-resolution type and provider registry method.
- `./docs/architecture/INFRASTRUCTURE.md` — Documents ProviderRegistry model-resolution behavior.
- `./docs/architecture/APPLICATION.md` — Documents ChatService effective-model routing and usage recording.
- `./docs/architecture/RENDERER.md` — Documents Settings stale-model display handling.
- `./prompts/session-program/program-016/STATE.md` — Marked SESSION-03 complete with verification notes.

### Fixed
- `./src/infrastructure/providers/ProviderRegistry.ts` — Prevents stale model IDs from being forwarded unchanged to fallback providers.
- `./src/application/ChatService.ts` — Prevents routing logs and stream session metadata from recording unavailable stale model IDs.

### Architecture Impact
- New domain type: `./src/domain/types.ts` exports `ResolvedModelSelection`.
- New provider contract method: `./src/domain/interfaces.ts` adds `IProviderRegistry.resolveModelSelection()`.
- Startup behavior change: `./src/main/index.ts` persists repaired `model` and `activeProviderId` settings when stale values are detected.
- Renderer behavior change: `./src/renderer/components/Settings/SettingsView.tsx` displays a fallback model instead of selecting an unavailable saved model.
- No new IPC channels, preload methods, stores, or database schema changes.

### Migration Notes
- Existing stale `settings.json` model/provider pairs are repaired on startup to the resolved effective model and provider.

---

## [2026-07-08] — Created Codex file-only completion program

### Summary

Created a Forge session program for the Codex CLI auto-draft failure where `codex exec --json` exits with code `0`, writes no final agent message, and Novel Engine reports an error even though the manuscript pane appears to show file output. The program scopes implementation to Codex file-only completion detection, workspace snapshot fallback, and useful diagnostics for unknown Codex JSON event shapes.

### Added
- `./prompts/session-program/program-017/input-files/bug-report.md` — Captures the screenshot error, current code context, likely root cause, and desired fix.
- `./prompts/session-program/program-017/MASTER.md` — Defines the execution protocol for the Codex file-only completion fix.
- `./prompts/session-program/program-017/STATE.md` — Tracks the two-session plan, dependencies, scope, and design decisions.
- `./prompts/session-program/program-017/SESSION-01.md` — Specifies Codex file-only success detection via bounded workspace snapshot diff.
- `./prompts/session-program/program-017/SESSION-02.md` — Specifies improved Codex unknown-event summaries and bounded raw diagnostics.

### Architecture Impact

- None — no source, runtime wiring, IPC, schema, or domain contracts changed by this session-program creation.

### Migration Notes

- None

---

## [2026-07-08] — Codex file-only success detection

### Summary

`./src/infrastructure/codex-cli/CodexCliClient.ts` now treats clean Codex exits that update files but emit no assistant text or usage as successful file-only completions. It captures a bounded workspace metadata snapshot before spawn, diffs it when parsed Codex events do not report touched files, and emits a concise updated-files summary with synthetic `done.filesTouched` instead of surfacing a false no-output error.

### Changed
- `./src/infrastructure/codex-cli/CodexCliClient.ts` — Added bounded metadata-only workspace snapshot/diff helpers and clean-close fallback file-touch detection before no-output error classification.
- `./docs/architecture/INFRASTRUCTURE.md` — Documented Codex file-only success classification and snapshot fallback behavior.
- `./docs/architecture/APPLICATION.md` — Documented that provider `done.filesTouched` can come from native events or provider-level fallback detection.
- `./prompts/session-program/program-017/STATE.md` — Marked SESSION-01 complete with verification and handoff notes.

### Fixed
- `./src/infrastructure/codex-cli/CodexCliClient.ts` — Prevents successful Codex file writes from being reported as `Codex CLI exited without assistant output or usage` when Codex omits assistant text and usage.

### Architecture Impact
- Codex provider behavior now emits synthetic success for clean file-only exits using snapshot-derived `done.filesTouched`.
- No new dependencies, IPC channels, renderer stores, database schema changes, or domain contracts.

### Migration Notes
None

---

## [2026-07-08] — Codex unknown-event diagnostics

### Summary

`./src/infrastructure/codex-cli/CodexCliClient.ts` now makes Codex JSON parser misses actionable. Event summaries inspect nested `msg`, `event`, and `data` records, unknown events include compact key-shape summaries instead of bare `unknown`, and exit diagnostics include a bounded `unknownJsonTail` with the last raw unknown JSON snippets.

### Changed
- `./src/infrastructure/codex-cli/CodexCliClient.ts` — Added nested event summary detection, compact unknown shape summaries, bounded raw unknown JSON snippets, and `unknownJsonTail` in Codex exit diagnostics.
- `./docs/architecture/INFRASTRUCTURE.md` — Documented Codex `eventTail` shape summaries and bounded `unknownJsonTail` diagnostics.
- `./prompts/session-program/program-017/STATE.md` — Marked SESSION-02 complete with verification and parser smoke notes.

### Architecture Impact
- Codex provider diagnostics now include `unknownJsonTail=` in close/error messages when unknown JSON event shapes are encountered.
- No new dependencies, IPC channels, renderer stores, database schema changes, or domain contracts.

### Migration Notes
None

---

## [2026-07-09] — Codex 0.27.0 envelope unwrapping

### Summary

`./src/infrastructure/codex-cli/CodexCliClient.ts` now parses the Codex 0.27.0 `{"id":"0","msg":{...}}` event envelope. Assistant text (`agent_message` / `*_delta`), status, and usage (`token_count` / `task_complete`) are extracted from nested envelope candidates instead of top-level keys only, so 0.27.0 assistant text streams incrementally instead of surviving only via the `--output-last-message` fallback file. Mid-task `token_count` usage is recorded without ending the UI turn early, and the CLI's config/prompt echo lines are labeled `config-echo` / `prompt-echo` in diagnostics.

### Changed
- `./src/infrastructure/codex-cli/CodexCliClient.ts` — Added `unwrapCodexEvent()` candidate iteration; rewrote `extractText()` (with delta/full-message duplicate guard), `extractStatus()`, and `extractUsage()` (terminal vs non-terminal usage contract) to be envelope-aware; threaded a per-call `CodexParseState` through `processOutputLine()`; preferred recorded `token_count` usage over character estimates in the close-handler `done` fallback; labeled config/prompt echo lines in event summaries.
- `./prompts/session-program/program-018/STATE.md` — Marked SESSION-01 complete with verification and handoff notes.

### Architecture Impact
- None — all changes are internal to M11 with file-local types; no new dependencies, IPC channels, renderer stores, database schema changes, or domain contracts.

### Migration Notes
None

---

## [2026-07-09] — Codex real error surfacing

### Summary

`./src/infrastructure/codex-cli/CodexCliClient.ts` now distinguishes Codex transient `stream_error` events (the CLI retries internally) from terminal `error` events, both envelope-aware. Transient errors surface as `status` events and are recorded; terminal errors set `terminalErrorMessage` so failures report `Codex CLI reported an error: <real reason>` instead of the generic no-output diagnostic dump. Empty-output and nonzero-exit failures now prefer `Codex CLI stream failed after retries: <reason>` when a stream error was the last known cause, and exit diagnostics include a `streamError=` line.

### Changed
- `./src/infrastructure/codex-cli/CodexCliClient.ts` — Added `extractStreamError()`; rewrote `extractError()` to iterate envelope candidates (skipping `stream_error`); routed transient stream errors as `status` events with `lastStreamErrorMessage` tracking; added `streamError=` to `buildCodexExitMessage()` diagnostics and improved failure summaries.
- `./prompts/session-program/program-018/STATE.md` — Marked SESSION-02 complete with verification and handoff notes.

### Architecture Impact
- None — internal to M11; error strings ride the existing `StreamEvent` union (`status` / `error`), no domain changes.

### Migration Notes
None

---

## [2026-07-09] — Codex bounded stream-failure retry

### Summary

`./src/infrastructure/codex-cli/CodexCliClient.ts` now automatically retries fully-empty transient Codex stream failures. `sendMessage()` is restructured into a retry loop around a new `runCodexAttempt()`: when an attempt streams no text, touches no files, and fails with a recorded stream error (or a clean-but-empty exit that parsed JSON events), the provider re-spawns `codex exec` up to 2 times with linear 2s/4s backoff. Exactly one terminal `error` StreamEvent is emitted when the run finally gives up, and a Stop during retry backoff cancels the pending re-spawn.

### Added
- `./src/domain/constants.ts` — `CODEX_STREAM_RETRY_MAX` (2) and `CODEX_STREAM_RETRY_DELAY_MS` (2000) with JSDoc, next to the `MULTI_CALL_*` retry constants.

### Changed
- `./src/infrastructure/codex-cli/CodexCliClient.ts` — Extracted per-attempt spawn/parse/close logic into `runCodexAttempt()` returning `CodexAttemptOutcome`; retry loop with status events and linear backoff in `sendMessage()`; attempt-level `error` StreamEvents withheld until give-up; `abortedStreams` set so user Stop never triggers a re-spawn (including during backoff).
- `./docs/architecture/INFRASTRUCTURE.md` — Documented envelope unwrapping, stream_error classification, bounded retry, and abort-during-backoff behavior for the Codex provider.
- `./prompts/session-program/program-018/STATE.md` — Marked SESSION-03 complete; program done.

### Architecture Impact
- Two additive M01 constants; retry logic lives entirely in M11 (provider concern) — `ChatService`/`PipelineService` untouched, dependency flow `DOMAIN <- INFRASTRUCTURE` preserved.
- No new dependencies, IPC channels, renderer stores, database schema changes, or domain type changes.

### Migration Notes
None
