# Running the headless server

Novel Engine Spur can serve its interface to a web browser instead of opening a desktop window. The same books, agents and exports are behind it. The desktop app is unchanged.

**Status.** Run directly, the server is meant for a browser on the same machine. For other devices on your home network, use the container ([CONTAINER.md](CONTAINER.md)): it adds HTTPS. The server refuses to start with a plain-HTTP address that isn't `localhost`.

**In a container.** [CONTAINER.md](CONTAINER.md) runs this server with Docker, with HTTPS and a restricted network. The rest of this page is for running it directly.

## What you need

- Node 22 and a checkout of this repository.
- The Claude CLI installed and signed in for the user that runs the server.
- Two folders the server may write to. They must not contain each other. Agents can write to the data folder, so the folder with the login files stays outside it.

## Start it

```
npm ci
npm run build:server
NOVEL_ENGINE_DATA_DIR=/path/to/data SPUR_STATE_DIR=/path/to/state npm run serve
```

On the first start the server prints an **access token** once. Open `http://localhost:8420`, paste the token, and sign in. Only a hash of the token is stored. If you lose it, start once with `--reset-token` (`npm run serve -- --reset-token`): that makes a new token and signs every browser out.

Only one process can use a data folder. If the desktop app or another server has it open, the server says so and stops.

## Settings

All settings are environment variables.

| Variable | Default | Meaning |
|----------|---------|---------|
| `NOVEL_ENGINE_DATA_DIR` | required | Books, database, agent prompts and settings. An absolute path |
| `SPUR_STATE_DIR` | required | The access-token hash, login sessions, uploads and downloads. An absolute path, not inside the data folder |
| `SPUR_BIND` | `127.0.0.1` | Address to listen on |
| `SPUR_PORT` | `8420` | Port |
| `SPUR_ALLOWED_ORIGINS` | `http://localhost:<port>`, `http://127.0.0.1:<port>` | Comma-separated origins the page may be served from. Scheme, host and port must all match. `http:` is allowed only for loopback addresses, with `SPUR_BIND` on loopback |
| `SPUR_ALLOW_WEB_FETCH` | `false` | Whether agents may open web pages. Fixed by the server; the Settings checkbox is read-only |
| `SPUR_IMPORT_DIR` | none | A folder the browser may import a Novel Engine data folder from. Without it, data-folder import is off |
| `SPUR_MAX_UPLOAD_MB` | `100` | Largest upload |
| `SPUR_CLAUDE_ONLY` | `false` | Offer the Claude CLI as the only provider. The container image turns it on |
| `SPUR_SOURCE_URL` | the project at the build's commit | Where the "Source" link goes (AGPL section 13). Set it to your own copy if you changed the code. Without it the server links to `https://github.com/Foozinator/novel-engine/tree/<commit>`, the commit read from `SPUR_REVISION` or the `REVISION` file in the app folder (written by the image build), or to the project page when neither exists |
| `SPUR_TRUST_PROXY` | `false` | Take the client address from the last `X-Forwarded-For` entry, for the sign-in throttle. Set it only when every request comes through a proxy you run (the container's Caddy does, and `compose.yaml` turns it on). Behind such a proxy without it, all devices share one address and so one throttle; with it on and no proxy, a client could name its own address |
| `SPUR_APP_ROOT` | current folder | The checkout that holds `agents/`, `resources/`, `docs/` and `.vite/web/` |

## What is different in a browser

- **Files.** Import and cover pickers become uploads. Book and catalog exports become downloads. Folders can't be opened on the server, so "Open folder" buttons are hidden.
- **Data folder.** It can't be changed from Settings. It is the one the server was started with.
- **Claude CLI updates.** The Settings controls and the update banner are off. Update the CLI on the server.
- **Auto Draft** runs in the page and stops when the page does, so it is off in the browser. The First Draft phase has **Draft next chapter** instead. One click drafts one chapter with Verity, audits it, fixes it when the audit is moderate or heavy, and runs the motif audit on every third story chapter. It runs on the server, so it finishes if you close the page, and a page you open later shows its progress or result. Stop takes two clicks. A book runs one job at a time, and a job won't start while an agent is already working on the book. If Verity answers instead of writing (for example, she needs a voice profile), the progress row shows what she said and the chat has the full reply. Stop doesn't cancel the motif audit that runs on every third chapter; it takes effect when that audit ends. If your connection drops while a job runs, the page catches up by itself when it reconnects. Restarting the server ends a running job. Writing the whole book in one go is planned (#103).
- **Server paths.** Calls that return a path on the server are refused. Covers load from the page's own address, and nothing in the browser needs a server path.
- **Window controls.** The title bar has no minimize, maximize or close.
- **Notifications.** Desktop browsers use Web Notifications once you allow them. Chrome on Android doesn't allow the constructor, so a notice appears inside the page.
- **Signing in again.** The session cookie is `SameSite=Strict`, so opening Spur from a link on another site (an email, a chat) shows the login page once. Reload the address and you're in.
- **One author.** The active book is per data folder, so two tabs share it. Don't work on two books in different tabs.

## When the connection drops

An agent call keeps running on the server if the browser closes or loses its connection. The page reconnects by itself and asks for the result. A "Reconnecting…" banner shows meanwhile. Progress messages sent while the page was away aren't replayed. The chat view catches up from the server's current state.

## Security notes

- Without a login the server shows only the sign-in page.
- The session cookie is `HttpOnly` and `SameSite=Strict`. Under HTTPS it is also `Secure` and has the `__Host-` prefix. On plain `http://localhost` browsers refuse that prefix, so a plain cookie name is used there, and only there.
- The server checks the `Host` and `Origin` of every request and of the WebSocket upgrade.
- Repeated wrong tokens are slowed down, per client address. Behind the container's Caddy that is the address Caddy forwards (`SPUR_TRUST_PROXY`), so one device's mistakes don't lock out the others.
- Signing out, or a session expiring after 30 days, also closes the page's open connection.
- If the server hits an unexpected error it shuts down and exits non-zero. Run it under something that restarts it (a container's restart policy does).
- Browser calls can't reach files by path. Imports use files the browser uploaded, or a folder under `SPUR_IMPORT_DIR`.
