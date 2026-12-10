# Cabaret Web

The web player and its companion browser extension. The plan, and the decisions behind it, are in [`docs/web-app-build-prompt.md`](../docs/web-app-build-prompt.md).

| Package | What it is |
|---|---|
| `app/` | The site: Vite, React 19, TypeScript, React Router, TanStack Query, Zustand, Tailwind CSS v4 |
| `extension/` | Manifest V3 extension for Chromium and Firefox, built with WXT |
| `shared/` | The page ↔ extension bridge contract and client, used by both |
| `docs/` | `apple-music-dom.md` (the design measurements), `kira-notes.md` (how the reference YouTube web client plays), `youtube-playback.md`, `youtube-signin.md`, `queue-and-player.md`, `lyrics.md`, `spotify-and-discord.md` |
| `fixtures/` | Real captured responses for parser tests (see its README) |
| `scripts/` | `capture-fixtures.mjs` |

To create mood-based playlists from an assistant, open **Settings → Playlist MCP**. See the [Cabaret MCP guide](../mcp/README.md) for hosting and local development.

## Share music

Open a song’s **⋯ → Share**, or use **Share** on an album, YouTube Music playlist, artist, or browse page. Choose **YouTube Music** for the original catalogue link or **Cabaret** for a link to this web app. The browser opens its share sheet when supported; otherwise it copies the link. If copying is blocked, the link stays available to select and copy manually. Shared songs open on their own page and play when the recipient presses Play.

## Request songs in Listen Together

On Cabaret Web, when the host enables **Only I control the music**, guests can open a song’s **⋯**
menu and choose **Request Song**. The host can approve or dismiss requests in
**Up Next → Listen Together** or **Settings → Listen Together → Song Requests**.
Approved songs join the shared queue. Guests can see their request status in Up Next.

## Watch Together

Open **Watch Together** in the sidebar. Enter a display name, create a room, and paste a YouTube
video link. Share the link from **Invite**, or send the six-character room code. The host controls
shared playback. Guests can use **Enable playback** if the browser blocks the initial start or
**Sync to room** to catch up. The room uses the official YouTube embed and is available to guests in
desktop and mobile browsers without the Cabaret extension.

Watch Together uses the same `VITE_PARTY_SERVER_URL` and `JAM_ALLOWED_ORIGINS` configuration as
Listen Together. Update the party server before deploying the new web build.

## Setup

Node 22 or newer. pnpm comes through corepack, so nothing needs a global install:

```bash
corepack pnpm --dir web install
```

## Run the site

```bash
corepack pnpm --dir web/app dev
```

Open `http://localhost:8011`, or `https://music.beel.my.id` if your HTTPS proxy forwards that hostname to port 8011. If you already installed an unpacked extension, rebuild it and reload it in your browser so it recognizes the address you use.

### Use the local Listen Together server

Add `http://localhost:8011` to `JAM_ALLOWED_ORIGINS` in `backend/.env`. Keep any other origins in the comma-separated list. From the repository root, start the backend:

```bash
docker compose -f backend/compose.yaml up -d --build --wait
```

Set `VITE_PARTY_SERVER_URL=http://127.0.0.1:8010` in `web/app/.env.local` and restart the web dev server. In Cabaret, open **Settings → Listen Together**.

For the HTTPS site, add `https://music.beel.my.id` to `JAM_ALLOWED_ORIGINS` on the backend and set `VITE_PARTY_SERVER_URL` to the backend's public HTTPS address.

## Run the extension

Build both targets:

```bash
corepack pnpm --dir web/extension build
```

- **Chrome, Edge, Brave:** `chrome://extensions` → Developer mode → *Load unpacked* → `web/extension/.output/chrome-mv3`. The id is always `pkddffeebcmhhanjcigilehaeonkkfih`, pinned by the manifest `key` (`extension/dev-key/`), so the site finds it without configuration.
- **Firefox:** `about:debugging#/runtime/this-firefox` → *Load Temporary Add-on* → `web/extension/.output/firefox-mv3/manifest.json`.

To offer the extension as a download from the site's Extension page, package it:

```bash
corepack pnpm --dir web/extension package
```

This builds both targets and writes the downloads to `app/public/downloads/` (git-ignored).

- A versioned ZIP and a fallback ZIP for each browser, such as `bitchord-extension-firefox (0.4.4).zip` and `bitchord-extension-firefox.zip`. Both hold the same single folder (`bitchord-extension-firefox (0.4.4)/`).
- `extension.json`, with the version. The site compares it with the installed extension's version and shows **Update** in the sidebar and an update row on the Extension page when the zip is newer. Bump `version` in `extension/package.json` to publish an update.

`VITE_EXTENSION_CHROME_URL`, `VITE_EXTENSION_FIREFOX_URL` and `VITE_EXTENSION_MANIFEST_URL` override those links, for example to point at store listings.

The toolbar icons (`extension/public/icon/`) are rendered from `app/public/favicon.svg` by `corepack pnpm --dir web/extension icons`.

Then open `http://localhost:8011/extension`. It shows "Installed", with the version and the transport: **Direct** on Chromium (`externally_connectable`), **Page relay** on Firefox (content script).

## Configuration

| Variable | Where | Default |
|---|---|---|
| `BITCHORD_SITE_ORIGINS` | extension build | Comma-separated list replacing the defaults. The defaults include `https://bitchord.in` and `https://bitchord-8bw.pages.dev`, plus `http://localhost:8011` and `https://music.beel.my.id` for non-store builds. |
| `BITCHORD_STORE_BUILD=1` | extension build | Leaves out the dev `key` for a Chrome Web Store upload |
| `VITE_EXTENSION_ID_CHROMIUM` | app (`app/.env.local`) | The pinned dev id. Set it for a store-built extension |
| `VITE_ANDROID_APP_URL` | app | The upstream BitChord Android releases page |
| `VITE_PARTY_SERVER_URL` | app (`app/.env.local`, Pages env) | None. The Listen Together server; `vite build` fails without it |
| `VITE_MCP_URL` | app and Compose build | `/mcp` with Docker Compose, otherwise unset. Use an absolute HTTPS URL if the MCP server is hosted separately. |
| `VITE_SOURCE_CODE_URL` | app and Compose build | The Cabaret GitHub repository. Set a public URL for the source of each deployed build. |

## Make the release source available

**Settings → About Cabaret** links to BitChord and to the source for the build.
For public deployments, set `VITE_SOURCE_CODE_URL` to a publicly accessible
archive of the exact source, including the extension, backend and build files.
The default GitHub link requires access to the private repository.

To serve the archive alongside the app, run this from the repository root
before building the same commit for deployment:

```bash
mkdir -p web/app/public/downloads
git archive --format=tar.gz --prefix=cabaret/ HEAD > web/app/public/downloads/cabaret-source.tar.gz
```

Set `VITE_SOURCE_CODE_URL=/downloads/cabaret-source.tar.gz` in
`web/app/.env.local` for the Docker Compose build, or in the build
environment for a static deployment. The archive includes tracked source
and license files. Build from that commit with a clean checkout.

## Deploy with Docker Compose

Set `VITE_PARTY_SERVER_URL` in `web/app/.env.local` to the Listen Together URL that browsers can reach. Stop the Vite dev server if it is using port 8011, then run this from the repository root:

```bash
docker compose --env-file web/app/.env.local -f web/compose.yaml up -d --build --wait
```

Open `http://localhost:8011`. For `https://music.beel.my.id`, point your HTTPS proxy on the same host to `http://127.0.0.1:8011`. Keep the web origin in the backend's `JAM_ALLOWED_ORIGINS`.

The web image proxies `/mcp` to the companion MCP service. Users get the connection URL in **Settings → Playlist MCP**. Set `BITCHORD_WEB_ORIGIN` in the Compose environment if your public web address differs from `https://music.beel.my.id`. It determines where the generated import links lead. To generate links for a local-only deployment, set `BITCHORD_WEB_ORIGIN=http://localhost:8011`.

An existing Cloudflare Tunnel for the web hostname also carries `/mcp`. For a separate MCP hostname, use the [tunnel setup](../mcp/README.md#cloudflare-tunnel-dengan-hostname-mcp-terpisah).

The image builds the web app and both extension downloads. Run the same command after updating the code or changing `VITE_PARTY_SERVER_URL`, which is compiled into the app. Set `WEB_HOST_PORT` or `WEB_BIND_IP` to change the published address.

## Deploy (Cloudflare Pages)

| Setting | Value |
| --- | --- |
| Root directory | `web` |
| Build command | `pnpm build:site` |
| Output directory | `app/dist` |
| Environment | `NODE_VERSION=22`, `VITE_PARTY_SERVER_URL` |

`build:site` packages the extension first, so each deploy publishes the zips and `downloads/extension.json` with the version from `web/extension/package.json`. The Extension page polls that file and offers the update when it's newer than the installed one. Bump that version to make an update show.

For a Cloudflare Pages deployment, host the [MCP HTTP service](../mcp/README.md#host-mcp-for-all-users) separately and set `VITE_MCP_URL` to its public HTTPS endpoint before rebuilding the web app.

## Checks

```bash
corepack pnpm --dir web -r typecheck
corepack pnpm --dir web/app build
```
