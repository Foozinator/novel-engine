# Running Spur in a container

This runs the browser version of Novel Engine Spur (see [SERVER.md](SERVER.md)) in Docker on a Linux machine.

**What this version does not do yet.** It answers only on the machine it runs on, at `https://localhost:8443`, with a certificate your browser doesn't trust by default. Opening it from another computer or a tablet is planned in [#94](https://github.com/Foozinator/novel-engine/issues/94).

## What you need

- An x64 Linux machine. Other processors are not built.
- Docker Engine **28 or later** with the Compose plugin, and Git. Nothing else is needed on the machine.
- A Claude account with a plan that allows Claude Code (Pro or higher).
- About 3 GB of free disk for the images, plus your books.

## What runs

| Container | What it is | What it can reach |
|-----------|------------|-------------------|
| `spur` | The server, the Claude CLI and Pandoc | Only the two containers below. No route to the host, your network or the internet |
| `egress` | A small outbound proxy | `api.anthropic.com` over HTTPS. Public HTTPS sites too, if you turn page fetching on |
| `caddy` | HTTPS in front of the server | Publishes one port, on this machine only |

All three run with a read-only root filesystem, no Linux capabilities (Caddy keeps the one that lets it use port 443) and restart when the machine boots. `spur` runs as an ordinary user. Your home folder, Claude settings, SSH keys and the Docker socket are not mounted.

Anyone who can run `docker` on this machine can read everything in these containers, including your books and the Claude token. The containers protect the machine from the agents, not your books from the machine's users.

## Install

Every command below is run in the checkout.

### 1. Get the code

```
git clone https://github.com/Foozinator/novel-engine.git spur
cd spur
git tag --list 'v*'
git checkout <the release you want>
```

The release must be one that has a `compose.yaml`.

### 2. Make a Claude token for the container

The container gets its own credential. Never copy your own `~/.claude` folder into it, and never share one token between people.

Run this on a machine that has Claude Code, or from the image itself:

```
docker compose build
docker run --rm -it --entrypoint claude spur-app:local setup-token
```

It prints a sign-in address. **Before you approve, check which Claude account the browser is signed in to**: the token acts for that account. Paste the code back, and the command prints a token. It can only make model requests, and it lasts one year.

Store it in a file, not in your shell history:

```
mkdir -m 700 secrets
cat > secrets/claude-token        # paste the token, press Enter, then Ctrl-D
chmod 444 secrets/claude-token
```

The `secrets` folder keeps other users of the machine out. The file itself must stay readable, because the container runs as a different user.

### 3. Choose settings (optional)

```
cp .env.example .env
```

Every line in it is optional. Git ignores `.env`.

### 4. Start

```
docker compose up -d --build
docker compose logs spur
```

The log shows the **access token** once. Open `https://localhost:8443`, accept the certificate warning, and paste it.

To get rid of the warning, save the certificate authority Caddy made and add it to your browser's trusted authorities:

```
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./spur-root.crt
```

A trusted authority can vouch for any website, so prefer a browser profile you use only for Spur. Never copy the `.key` file beside it.

Lost the access token? Stop the server and start it once with `--reset-token`, note the new token, press Ctrl-C, and start again. This signs every browser out.

```
docker compose stop spur
docker compose run --rm spur node .vite/server/main.cjs --reset-token
docker compose up -d
```

## Claude login

- **It stops working after a year**, or when revoked. Agent calls then fail with an authentication error.
- **Replace it:** remove `secrets/claude-token`, write the new one as in step 2, then run `docker compose up -d --force-recreate spur`. The running container keeps the old file until it is recreated.
- **Revoke it** if it may have leaked. Anthropic's documentation doesn't describe how. Reports from users point to claude.ai → **Settings → Claude Code**, in the list of authorization tokens. Don't assume it worked: try an agent call with the old token and make sure it fails.

## Page fetching

Agents can always search the web. Opening the pages they find is off by default.

Set `SPUR_ALLOW_WEB_FETCH=true` in `.env` and run `docker compose up -d`. The proxy then also allows any public HTTPS site. It still refuses this machine, your home network and other private addresses, checked after the name is looked up. IPv6 is never used.

- The rule covers everything in the app container, not just the page-fetch tool.
- **Leave it off unless you need it.** A page an agent reads can carry instructions. An agent can read every book in your library, not just the open one, and it can put what it reads into the address of a later fetch to any public site. The proxy can't stop that, because that traffic is exactly what it now allows. Only turn this on if you trust the pages your agents will open, and don't keep books here that you couldn't stand to leak.
- The proxy can't tell what your home's **public** address is. Put it in `SPUR_EGRESS_BLOCK` so agents can't reach your router from outside.

In Spur, **Settings → Writing → Web Access** shows the current state and can't be changed there.

## Differences from the desktop app

Everything in [SERVER.md](SERVER.md) applies. In the container, the Claude CLI is also the only provider: Ollama, llama-server and OpenAI-compatible servers can't be reached and are not shown.

## Your data

| Volume | Holds |
|--------|-------|
| `spur_data` | Books, database, agent prompts, settings |
| `spur_claude-state` | The Claude CLI's session files |
| `spur_state` | The hash of your access token, and sign-ins |
| `spur_caddy-data`, `spur_caddy-config` | Certificates and the local certificate authority |

They survive `docker compose up --build`, recreating containers and reboots. **`docker compose down -v` deletes them all.**

Keep these volumes on a local disk. Spur watches files for changes, and that is unreliable on network shares.

## Back up and restore

Stop the server first, so the database is not copied while it changes.

```
docker compose stop spur
docker compose run --rm --no-deps -T --entrypoint tar spur -C / -czf - data claude-state state > spur-backup-$(date +%F).tgz
docker compose up -d
```

The file holds your books and agent session transcripts. Keep it somewhere private and on another disk. Keep a copy of `.env` too. The Claude token is not in the backup: make a new one if you lose it.

To restore into a new installation (`down -v` removes what is there now):

```
docker compose down -v
docker compose run --rm --no-deps -T --entrypoint tar spur -C / -xzpf - < spur-backup-DATE.tgz
docker compose up -d
```

## Upgrade

1. Read the release notes in `CHANGELOG.md` for the new release.
2. Back up.
3. Run:

```
git fetch --tags
git checkout <the new release>
docker compose up -d --build
```

The database is also copied to `backups/` in the data volume before any change to its layout.

## Moving books from the desktop app

1. Close the desktop app.
2. Copy its whole data folder into a folder of its own, for example `/home/you/spur-import/laptop/`. **Settings → Profile → Data Folder** in the desktop app shows where it is. The files must be readable by every user (`chmod -R a+rX /home/you/spur-import`).
3. Set `SPUR_IMPORT_PATH=/home/you/spur-import` in `.env` and run `docker compose up -d`. The container can only read it.
4. In Spur, open the **Library**, click **Import**, choose **From another Novel Engine folder…** and pick the copy.

Chosen books arrive with their chats and history. Agent prompts and settings are not copied. After you have checked the books, stop using the desktop copy, so there is only one live version of each book.

## Problems

| Symptom | Likely cause |
|---------|--------------|
| `gateway_mode_ipv4` or `isolated` is rejected | Docker is older than 28 |
| `bind source path does not exist` | No `secrets/claude-token` yet (step 2) |
| Agent calls fail with `401` or "authenticate" | The token is wrong, expired or revoked. Replace it |
| `port is already allocated` | Set `SPUR_HTTPS_PORT` in `.env` |
| `Forbidden` in the browser | Open exactly `https://localhost:<port>`, not `127.0.0.1` or the machine's name |

`docker compose logs egress` lists every connection the proxy refused.

## For developers

`docker/smoke.sh` builds the images and checks them with a fake token: the network rules with page fetching off and on, the hardening, login, DOCX and EPUB builds, and data surviving a recreate. It calls no model. CI runs it on pull requests.

Everything from outside is pinned: npm packages by the lockfile, base images by digest, Pandoc and the Claude CLI by version and checksum. Agent containment depends on how the CLI treats its flags, so check a new CLI version before using it on real books.
