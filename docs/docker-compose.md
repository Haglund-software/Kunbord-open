# Docker Compose setup

Run the full stack (Redis, backend, frontend, Caddy) with one command. The PostgreSQL database is the one part you bring
yourself; this guide uses [Neon](https://neon.tech/) as the example.

## 1. Create environment file

From the repository root:

```bash
cp Docs/.env.example .env
```

Edit `.env` and fill in:

- **Database** — `DATABASE_URL`, the address of a PostgreSQL database, version 17 or newer. See
  [Database](#database) below
- **AI suggestions** (optional) — `NEON_AI_GATEWAY_BASE_URL`, `NEON_AI_GATEWAY_TOKEN` and `NEON_AI_MODEL` for the Neon AI
  Gateway. Without them everything else works, and asking for a suggestion returns an error
- **Address** — `PUBLIC_URL`, the address people open Kunbord on (default `http://localhost`). Links in account emails
  point there. Kunbord answers on every address that reaches the machine, such as `http://localhost` and
  `http://192.168.1.50`. With an `https://` address, signing in needs HTTPS everywhere except on `localhost`.
  `ALLOWED_ORIGINS` defaults to `PUBLIC_URL` and only needs setting for a frontend that runs on another address than the
  API.
- **Environment** — leave `ASPNETCORE_ENVIRONMENT` on `Production`. `Development` is for working on Kunbord itself: it
  writes password reset links and database values to the log.
- **Email** (optional) — `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM` and `SMTP_SECURITY`.
  Without them, accounts work unconfirmed and nobody can reset a forgotten password.
- **Usage statistics** (optional) — `VITE_UMAMI_URL` and `VITE_UMAMI_WEBSITE_ID` for Umami, self-hosted or Umami
  Cloud. Off unless both are set. They are built into the frontend, so rerun with `--build` after changing them. Also
  set `UMAMI_CSP_ORIGINS`, the origins Caddy allows in the CSP, or the browser blocks the tracker.
  See [frontend.md](./frontend.md#usage-statistics-umami)
- **Encryption secrets** — generate from the repo root:

```bash
dotnet run GetMasterEncryptionKey.cs
```

Copy the printed `ENCRYPTION_MASTER_KEY_1` and `ENCRYPTION_BLIND_INDEX_KEY` into `.env`.

### Database

With **Neon**, create a project and copy its connection string into `DATABASE_URL`, with two changes:

- Use the direct address, without `-pooler` in the host name (turn connection pooling off where you copy it). Neon
  recommends it for migrations, and the backend keeps its own pool.
- Change `sslmode=require` to `sslmode=verify-full`. `require` encrypts the connection but doesn't check the server's
  certificate.

```bash
DATABASE_URL='postgresql://user:password@ep-example-123456.eu-central-1.aws.neon.tech/kunbord?sslmode=verify-full&channel_binding=require'
```

Any other PostgreSQL server works the same way. For one on the machine that runs Docker:

```bash
DATABASE_URL='postgresql://user:password@host.docker.internal:5432/kunbord?sslmode=disable'
```

- Keep the single quotes. Without them, Compose replaces a `$` in the password.
- Percent-encode `@ : / ? #` and `%` in the password, e.g. `p%40ss` for `p@ss`.
- `sslmode` and `channel_binding` are the only options Kunbord accepts after the `?`.
- The user must be allowed to create tables. Kunbord creates and updates them itself.

## 2. Start the stack

```bash
docker compose up --build
```

The `migrate` container creates the tables and exits, then the backend starts. When everything is up, open:

- **http://localhost** — the app, or `http://<this machine's IP>` from another device on your network
- **http://localhost:3001** — the same app on a second port
- **http://localhost:4475/api/health** — backend health check, only from the machine itself

## 3. Update

1. **Back up the database.** An update can change or remove data, and going back to an older version doesn't undo that.
   On Neon, create a branch; elsewhere, use `pg_dump`.
2. Get the new version and restart:

```bash
git pull
docker compose up --build -d
```

Kunbord is down while the `migrate` container updates the database. If that fails, the command ends with an error and the
backend stays stopped; see [Troubleshooting](#troubleshooting).

## 4. Stop

```bash
docker compose down
```

## How it works

Caddy listens on port 80 (also published as `:3001`) and routes:

- `/api/*`, `/hubs/*`, `/scalar*`, `/openapi*` → backend (`:4475`)
- Everything else → frontend (`:3000`, only reachable inside Compose)

The app calls the API on the address the page was opened on, so it works on any address that reaches Caddy.

The `Caddyfile` also:

- Rate limits each client IP: 300 requests a minute to `/api/*`, 300 to pages and 120 to `/hubs/*`. Hashed files
  under `/assets/*` are not limited.
- Sends a Content-Security-Policy that allows only Kunbord's own origin, plus the origins in `UMAMI_CSP_ORIGINS` when
  it is set, and the other security headers.
- Marks the board, the other app pages and the account pages `no-store`.
- Ignores `X-Forwarded-For` unless it comes from a proxy in `TRUSTED_PROXIES`, so nobody can fake an address to get
  around the rate limits. See [Behind another proxy](#behind-another-proxy).
- Serves plain HTTP. When Kunbord is reachable from other machines, put it behind a proxy or tunnel that terminates TLS.

Compose builds Caddy with the `caddy-ratelimit` plugin it needs.

Redis runs inside Compose; the backend connects to `redis:6379` automatically.

The `migrate` container uses the backend image to apply new database migrations (`dotnet backend.dll migrate`). It runs on
every `docker compose up`, does nothing when the database is up to date, and retries a few times if it can't reach it. Only
Compose runs it for you: if you start the backend image another way, run that command first, and never two at once.

## Behind another proxy

Behind another proxy or tunnel, Caddy sees every visitor as that proxy, so they all share one rate limit. Tell Caddy to
trust the address the proxy reports, in `.env`:

```bash
TRUSTED_PROXIES=172.16.0.0/12
```

- The value is what the proxy connects from, as Caddy sees it: one or more CIDR ranges, separated by spaces. For a proxy
  on the same machine or in Docker that is usually an address in `172.16.0.0/12`; `private_ranges` covers every private
  address.
- Everyone who connects from those addresses can fake theirs, so make sure visitors can only reach Kunbord through the
  proxy. If it runs on the same machine, change Caddy's ports to `127.0.0.1:80:80` and `127.0.0.1:3001:80`.
- If the proxy uses another header than `X-Forwarded-For`, set `CLIENT_IP_HEADER`, e.g. `CF-Connecting-IP`.
- Run `docker compose up -d caddy` after changing them.

## Troubleshooting

- **Frontend can't reach API** — open Kunbord through Caddy (`http://localhost`). `http://localhost:3000` is not part of
  Compose: it is the dev server from `bun run dev`, which calls the API in `frontend/.env` (`VITE_API_URL`). Its
  default, `http://localhost:5282`, only answers while the backend also runs natively; use `http://localhost:4475` for
  the backend in Compose. The browser reports an API that isn't running as a CORS error with status `(null)`.
- **No usage statistics in Umami** — if the browser console says the Content Security Policy blocked a script or a
  request, add the host it names to `UMAMI_CSP_ORIGINS` in `.env` and run `docker compose up -d caddy`.
- **`service "migrate" didn't complete successfully`** — run `docker compose logs migrate` to see why. If it can't connect,
  check `DATABASE_URL` and its `sslmode`. If a migration failed, the ones before it are kept and the failed one is undone,
  so after fixing the cause, run `docker compose up -d` again, or restore your backup to go back.
- **`set DATABASE_URL in .env`** — `DATABASE_URL` replaced the `DOTNET_DEV_DB_*` variables in `.env`.
- **Unprivileged port 80** — if Caddy fails to bind, either run with elevated privileges or change the Caddy port mapping in `docker-compose.yml`.

## See also

- [README.md](./README.md) — overview and native dev path
- [backend.md](./backend.md) — running the API with `dotnet run` instead of Compose
