# Running Spur in a container

This runs the browser version of Novel Engine Spur (see [SERVER.md](SERVER.md)) in Docker on a Linux machine.

**Two ways to use it.** Out of the box it answers only on the machine it runs on, at `https://localhost:8443`. To open it from a laptop or an Android tablet on your home network, follow [Reaching Spur from other devices](#reaching-spur-from-other-devices). It is never reachable from outside your network, and this guide doesn't set that up.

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
| `caddy` | HTTPS in front of the server | Publishes one HTTPS port, on one IPv4 address: this machine's by default, or your home-network address |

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

The log shows the **access token** once. Open `https://localhost:8443`, accept the certificate warning, and paste it. (For other devices, do the next section first.)

To get rid of the warning on this machine, save the certificate authority Caddy made and add it to your browser's trusted authorities:

```
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./spur-root.crt
```

A trusted authority can vouch for any website, so prefer a browser profile you use only for Spur. Never copy the `.key` file beside it.

Only the token's hash is stored, but the token itself stays in the server's log until the container is recreated (`docker compose up -d --force-recreate`, or after an upgrade). Anyone who can read `docker compose logs` or Docker's log files on this machine can read it, so copy it somewhere private and keep that machine's Docker access to yourself. A new token (below) replaces the old one and signs every browser out.

Lost the access token? Stop the server and start it once with `--reset-token`, note the new token, press Ctrl-C, and start again. This signs every browser out.

```
docker compose stop spur
docker compose run --rm spur node .vite/server/main.cjs --reset-token
docker compose up -d
```

## Reaching Spur from other devices

Browsers only run Spur over HTTPS, and the login shouldn't cross your network in clear text. So other devices need a certificate they trust, for a name that points at this machine. There are three ways to get one. Set `SPUR_TLS` in `.env` to choose:

| `SPUR_TLS` | Certificate | On each device |
|------------|-------------|----------------|
| `duckdns` | A public one from Let's Encrypt for a free DuckDNS name. **Recommended** | Nothing to install |
| `files` | One you bring: your own domain, with a certificate from any source | Nothing to install |
| `internal` (default) | Made by Caddy's own authority | Install and trust that authority on every device. A trusted authority can vouch for any website, so use a browser profile you use only for Spur where the browser allows one. Chrome on Android can only trust it system-wide |

With `duckdns`, Let's Encrypt checks a DNS record that Caddy sets through DuckDNS, so no port is opened to the internet. The name points at this machine's **private** address, so it works only inside your network. Anyone can see the name in public certificate logs, so choose a random one. That keeps your name and your books out of the log, but doesn't make the name secret: the login is the protection.

### Before you start

1. **Give this machine a fixed address.** In your router, reserve one private IPv4 address for it (a DHCP reservation, for example `192.168.1.50`). Spur listens on that address only.
2. **Pick the port.** Use 443 so addresses need no port number, and make sure nothing else on this machine uses 443 on that address: `ss -ltn 'sport = :443'`.

### With DuckDNS

1. **Make the account.** Go to <https://www.duckdns.org> and sign in with one of the providers it lists. There is nothing to pay and no card to give.
2. **Add a name.** Type a random name, such as the output of `tr -dc a-z0-9 </dev/urandom | head -c 12`, with no words that relate to you or your books. Click **add domain**.
3. **Point it at this machine, not at your home.** DuckDNS fills in the public address of the connection you used. In the row for your name, replace it with the reserved private address and click **update ip**. Never install a DuckDNS updater, and never leave the address blank: either would publish your home's public address.
4. **Copy your token.** It is the long code near the top of the DuckDNS page. It controls all your DuckDNS names, so treat it like a password.
5. **Check that the name resolves to the private address**:

   ```
   dig +short <name>.duckdns.org
   ```

   It should print your private address. If it prints nothing, your router or DNS filter is probably blocking private answers for public names ("DNS rebinding protection"). Add `duckdns.org` or your name to its exceptions, then check again. Android's Private DNS setting may need the same.
6. **Store the token in a file**, like the Claude token, without a trailing newline:

   ```
   printf '%s' 'PASTE-THE-TOKEN' > secrets/duckdns-token
   chmod 444 secrets/duckdns-token
   ```

7. **Set `.env`** (copy `.env.example` first if you haven't):

   ```
   SPUR_TLS=duckdns
   SPUR_HOSTNAME=<name>.duckdns.org
   SPUR_LAN_ADDRESS=<the reserved private address>
   SPUR_HTTPS_PORT=443
   SPUR_DUCKDNS_TOKEN_PATH=./secrets/duckdns-token
   SPUR_ACME_CA=https://acme-staging-v02.api.letsencrypt.org/directory
   ```

   The last line uses Let's Encrypt's test service. A mistake then can't lock you out of the real one, which allows only a few failures per hour and a few certificates per week. Its certificates aren't trusted, so this run only shows that issuing works.
8. **Start and read the log:**

   ```
   docker compose up -d --build
   docker compose logs -f caddy
   ```

   Look for `certificate obtained successfully`. The first time can take a minute or two. Press Ctrl-C to stop following.
9. **Switch to the real certificate.** Delete the `SPUR_ACME_CA` line from `.env` and run `docker compose up -d`. Read the log again for the same line.
10. **Open `https://<name>.duckdns.org`** from a laptop and from the tablet. There should be no certificate warning. Paste the access token from `docker compose logs spur`.

    The server prints the token **once**, the first time it starts. If you have recreated the containers since (the `up` in step 9 does that), the log no longer shows it. Make a new one with the `--reset-token` commands in [Install](#4-start). Better, run `docker compose logs spur | grep -A2 'Access token'` right after step 8 and keep the token somewhere private.

Caddy renews the certificate by itself. It stores the certificate in the `caddy-data` volume, so recreating the containers doesn't ask Let's Encrypt for a new one.

### With your own certificate

Put `fullchain.pem` and `privkey.pem` in a folder inside `secrets/` (for example `secrets/certs`) and make both readable (`chmod 644`). Set:

```
SPUR_TLS=files
SPUR_HOSTNAME=<your name>
SPUR_LAN_ADDRESS=<the reserved private address>
SPUR_HTTPS_PORT=443
SPUR_CERT_DIR=./secrets/certs
```

Run `docker compose up -d --build`. Caddy reads the files at start, so after you renew them, run `docker compose restart caddy`. A name with no public DNS record needs a record in your own DNS or in each device's hosts file.

### With Caddy's own authority

Set `SPUR_TLS=internal`, `SPUR_HOSTNAME`, `SPUR_LAN_ADDRESS` and `SPUR_HTTPS_PORT` as above, with a name your devices can resolve (a record on your router, or a hosts-file line on each device). Save the authority's certificate with the `docker compose cp` command in [Install](#4-start) and install it on each device. Never copy the `.key` file beside it. The authority lives in the `caddy-data` volume. If you delete that volume, you get a new authority and every device must trust it again.

### Check it

Run these from this machine, then from another device on your network.

- `ss -ltn 'sport = :443'` lists **only** your private address. If it shows `0.0.0.0` or `[::]`, something is published wider than it should be: check `SPUR_LAN_ADDRESS` in `.env`.
- `docker compose ps` shows a published port only for `caddy`. The app's own port 8420 is never published.
- From a device on your network, `https://<name>` opens the login page, and `http://<this machine's address>:8420` doesn't open.
- From outside your network (for example a phone on mobile data, with Wi-Fi off), `https://<name>` does not connect. If it does, your router forwards the port to this machine: remove that rule.
- Reboot this machine once and check that Spur comes back. Spur binds to the reserved address, and the bind fails if the address isn't up when Docker starts. If it didn't come back, run `docker compose up -d` and make the reservation more reliable.

Two things about this machine's own firewall:

- **Docker bypasses `ufw` and similar host firewalls** for published ports. Binding to one private address is the protection, not the firewall.
- **IPv6.** Spur publishes no IPv6 port, but other services on this machine may be reachable from the internet over IPv6 if your router allows it. That is outside Spur, but worth a look.

### Optional, unsupported: reaching it from away

Spur does not set up access from outside your network, and this has not been tested. If you add a private gateway yourself, a few suggestions:

- Prefer a private overlay such as Tailscale (use **Serve**, which stays inside your tailnet, never **Funnel**, which publishes to the internet) or another VPN, over opening a port on your router. Port forwarding puts your login page on the internet, and this setup is made for a home network.
- The gateway's name is a different host from `SPUR_HOSTNAME`. The server refuses requests for names it doesn't know, so add the gateway's origin (for example `https://spur.tailnet-name.ts.net`) to `SPUR_EXTRA_ORIGINS` in `.env`. The gateway must also reach Caddy under `SPUR_HOSTNAME`, because Caddy answers only for that name.
- Anyone who reaches the login page can try to guess the access token, so keep it private.

### The version

**Settings → Appearance → About** shows the version the image was built from. Build from a release (`git checkout v1.0.0`) and it shows that release, `1.0.0`. Built from any other commit it shows `0.2.0+` and the first seven characters of the commit: that is not a release number, so go by the commit. A source archive has no `.git` folder and shows plain `0.2.0`.

If the number is wrong (for example, for a tag you made yourself), set `SPUR_VERSION` in `.env` to `1.2.3` or `1.2.3-rc1` and run `docker compose up -d --build`. A value that isn't a version stops the build.

### The source link

Spur is licensed under the AGPL. When other people use a modified copy over a network, they must be able to get its source. The sign-in page and the app's title bar link to the source of the version you run: the project at the commit the image was built from. That works when you installed with `git clone` and build with `docker compose up -d --build`. A source archive has no commit, so the link goes to the project page.

If you changed the code, set `SPUR_SOURCE_URL` in `.env` to where you publish your changed copy, then run `docker compose up -d`.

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
| `spur_caddy-data`, `spur_caddy-config` | Certificates, and the local certificate authority if you use `internal` |

They survive `docker compose up --build`, recreating containers and reboots. **`docker compose down -v` deletes them all.**

Keep these volumes on a local disk. Spur watches files for changes, and that is unreliable on network shares.

## Back up and restore

Stop the server first, so the database is not copied while it changes.

```
docker compose stop spur
docker compose run --rm --no-deps -T --entrypoint tar spur -C / -czf - data claude-state state > spur-backup-$(date +%F).tgz
docker compose up -d
```

The file holds your books and agent session transcripts. Keep it somewhere private and on another disk. Keep a copy of `.env` too. The Claude token and the DuckDNS token are not in the backup: make a new Claude token if you lose it, and copy the DuckDNS one from the DuckDNS page. The Caddy volumes aren't in it either. With `duckdns` or `files`, Caddy gets a certificate again. With `internal`, a restored installation has a new authority that devices must trust again.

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

Reload the page. **Settings → Appearance → About** shows the version now running (see [The version](#the-version)).

The database is also copied to `backups/` in the data volume before any change to its layout.

## Moving books from the desktop app

1. Close the desktop app.
2. Copy its whole data folder into a folder of its own, for example `/home/you/spur-import/laptop/`. **Settings → Profile → Data Folder** in the desktop app shows where it is. The files must be readable by every user (`chmod -R a+rX /home/you/spur-import`).
3. Set `SPUR_IMPORT_PATH=/home/you/spur-import` in `.env` and run `docker compose up -d`. The container can only read it.
4. In Spur, open the **Library**, click **Import**, choose **From another Novel Engine folder…** and pick the copy.

Chosen books arrive with their chats and history. Agent prompts and settings are not copied. Spur does not import symbolic links or other special files: a book (or series) that has one is skipped with a message naming it. Remove the link from the copy and import again. After you have checked the books, stop using the desktop copy, so there is only one live version of each book.

## Problems

| Symptom | Likely cause |
|---------|--------------|
| `gateway_mode_ipv4` or `isolated` is rejected | Docker is older than 28 |
| `bind source path does not exist` | No `secrets/claude-token` yet (step 2) |
| Agent calls fail with `401` or "authenticate" | The token is wrong, expired or revoked. Replace it |
| `port is already allocated` | Set `SPUR_HTTPS_PORT` in `.env` |
| `Forbidden` in the browser | Open exactly `https://<SPUR_HOSTNAME>:<port>` (no port when it is 443), not the machine's address or another name |
| `address already in use` or `cannot assign requested address` for caddy | Something else uses that address and port, or `SPUR_LAN_ADDRESS` isn't an address of this machine, or isn't up yet |
| No `certificate obtained` in the Caddy log, errors from DuckDNS or Let's Encrypt | Wrong or unreadable DuckDNS token (`chmod 444`), a name that isn't `.duckdns.org`, or a router that blocks the lookups |
| The browser says the certificate is not trusted | `SPUR_ACME_CA` is still set to the test service, or with `internal` the device hasn't trusted the authority |
| The name doesn't resolve on a device, or resolves to your public address | DNS rebinding protection (see above), or the DuckDNS address was not changed to the private one |

`docker compose logs egress` lists every connection the proxy refused.

## For developers

`docker/smoke.sh` builds the images and checks them with a fake token: the network rules with page fetching off and on, the hardening, login, DOCX and EPUB builds, and data surviving a recreate. It calls no model. CI runs it on pull requests.

Everything from outside is pinned: npm packages by the lockfile, base images by digest, Pandoc and the Claude CLI by version and checksum. Agent containment depends on how the CLI treats its flags, so check a new CLI version before using it on real books.
