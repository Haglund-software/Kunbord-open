# Frontend (native development)

Run the React app locally with Bun for fast iteration.

For Docker Compose instead, see [docker-compose.md](./docker-compose.md).

## Prerequisites

- [Bun](https://bun.sh/) installed
- Backend running at `http://localhost:5282` (see [backend.md](./backend.md))

## Setup

```bash
cd frontend
bun install
```

## Environment variables

Create `frontend/.env`:

```dotenv
# Backend API (native dev: the backend runs on port 5282). Without it, the app calls the address it was opened on, which
# only works behind a proxy that serves both, as in Docker Compose.
VITE_API_URL=http://localhost:5282

# The address people open Kunbord on, for the image in link previews (optional)
# VITE_SITE_ORIGIN=https://kunbord.example.com

# Usage statistics with Umami, self-hosted or Umami Cloud (optional, see "Usage statistics (Umami)" below)
# VITE_UMAMI_URL=https://umami.example.com
# VITE_UMAMI_WEBSITE_ID=
```

## Usage statistics (Umami)

Kunbord collects no usage statistics unless whoever runs the instance points it at an [Umami](https://umami.is)
website: on their own Umami server or on Umami Cloud. Two optional variables turn it on:

| Variable | Value |
| --- | --- |
| `VITE_UMAMI_URL` | Either the Umami server's address, e.g. `https://umami.example.com`, or the script URL from Umami's tracking code, e.g. `https://cloud.umami.is/script.js`. |
| `VITE_UMAMI_WEBSITE_ID` | The website's ID, from Umami → Settings → Websites (the `data-website-id` in the tracking code). |

- **Off (default):** when either is empty or the URL isn't an `http(s)` URL. There is no consent banner, no
  privacy card in Settings, no tracker, and no request to any analytics host.
- **On:** signed-in visitors see a privacy banner. The tracker loads only after they turn usage statistics on: a URL
  ending in `.js` as it is, otherwise `<VITE_UMAMI_URL>/script.js`. They can change the choice later in Settings →
  Preferences → Privacy, or with a link ending in `#privacy-settings`. The choice is kept in this browser for 12
  months.
- **Self-hosted:** the tracker sends to the server it was loaded from, so a path (`https://example.com/umami`) or a
  renamed script (`TRACKER_SCRIPT_NAME`, e.g. `https://umami.example.com/stats.js`) works. Use `https` in
  production: a page served over https can't load an `http` script.
- **Umami Cloud:** `https://cloud.umami.is` or `https://cloud.umami.is/script.js`. Its tracker sends to another host,
  `https://api-gateway.umami.dev`, so the CSP needs both (below).
- **Build time:** Vite inlines both values into the bundle. In Compose, set them in the root `.env`
  and rerun with `--build`.
- **CSP:** in Compose, also set `UMAMI_CSP_ORIGINS` in the root `.env`. Caddy adds its value as it is to `script-src`
  and `connect-src`; without it the browser blocks the tracker and names the blocked host in the console. List
  origins only (scheme, host and any port, no path), separated by spaces:
  - Self-hosted: `UMAMI_CSP_ORIGINS=https://umami.example.com`
  - Umami Cloud: `UMAMI_CSP_ORIGINS=https://cloud.umami.is https://api-gateway.umami.dev`

  Caddy reads it when it starts, so changing only this one needs `docker compose up -d caddy`, not a rebuild. Behind
  another proxy with its own CSP, allow the same origins there. The dev server sends no CSP, so it isn't needed there.
- **Code:** `src/lib/analytics/umami.ts` and `src/components/ui/legal/PrivacyConsent.tsx`.

A new `VITE_` variable also needs an `ARG` and `ENV` line in `frontend/Dockerfile`, a build arg in
`docker-compose.yml` and a type in `src/vite-env.d.ts`. Without the `ARG`, the Docker build doesn't receive it.

## Run

```bash
bun run dev
```

Open http://localhost:3000.

## Other scripts

```bash
bun run build    # production build
bun run test     # Vitest
bun run check    # Biome lint, format and import checks, as in CI
bun run check:fix  # apply Biome's fixes
```

## Docker Compose

When using Compose, the frontend is built with env vars from the root `.env` file. You do not need a separate `frontend/.env`. See [`.env.example`](./.env.example).
