# Docker Compose setup

Run the full stack (backend, frontend, Caddy) with one command. The PostgreSQL database is the one part you bring
yourself; this guide uses [Neon](https://neon.tech/) as the example.

## 1. Get the files

**To run Kunbord**, you don't need the code. In an empty folder, download the Compose file and the example settings from
the newest [release](https://github.com/Haglund-software/Kunbord-open/releases):

```bash
curl -fL -o docker-compose.yml https://github.com/Haglund-software/Kunbord-open/releases/latest/download/docker-compose.yml
curl -fL -o .env https://github.com/Haglund-software/Kunbord-open/releases/latest/download/env.example
```

In Windows PowerShell, write `curl.exe` instead of `curl`. Compose then pulls the images from
[Docker Hub](https://hub.docker.com/r/vegdak/kunbord). They are for x64 (amd64) machines.
The same images are on GitHub Container Registry. To pull them from there, replace `vegdak/kunbord` with
`ghcr.io/haglund-software/kunbord` in `docker-compose.yml`, and again each time you download a new one.

**To build it from the code**, clone the repository and run this in its root. `docker-compose.override.yml`, which
Compose reads on its own, makes it build the images instead of pulling them:

```bash
cp Docs/.env.example .env
```

Either way, edit `.env` and fill in:

- **Database** — `DATABASE_URL`, the address of a PostgreSQL database, version 17 or newer. See
  [Database](#database) below
- **AI suggestions** (optional) — `NEON_AI_GATEWAY_BASE_URL`, `NEON_AI_GATEWAY_TOKEN` and `NEON_AI_MODEL` for the Neon AI
  Gateway. Without them everything else works, and asking for a suggestion returns an error. New accounts can't use AI
  until the Owner or an admin turns it on for them in Settings > Users and permissions. Settings > AI has a switch that
  turns AI off for everyone. Accounts from before these settings existed can still use AI
- **Address** — `PUBLIC_URL`, the address people open Kunbord on (default `http://localhost`). Links in emails
  point there, so it must start with `http://` or `https://`. Kunbord answers on every address that reaches the
  machine, such as `http://localhost` and `http://192.168.1.50`. With an `https://` address, signing in needs HTTPS
  everywhere except on `localhost`.
  `ALLOWED_ORIGINS` defaults to `PUBLIC_URL` and only needs setting for a frontend that runs on another address than the
  API.
- **Environment** — leave `ASPNETCORE_ENVIRONMENT` on `Production`. `Development` is for working on Kunbord itself: it
  writes password reset links and database values to the log.
- **Sign-up** (optional) — `AUTH_REGISTRATION`, who can create an account: `InviteOnly` (default) needs a workspace
  invite link, `Open` lets in anyone who can reach Kunbord, and `Closed` lets in no one new, not even with an invite
  link. People who already have an account can still use invite links to join workspaces. The first account can always
  be created, and becomes the Owner.
- **Email** (optional) — `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM` and `SMTP_SECURITY`.
  Or `RESEND_API_KEY` and `EMAIL_FROM` to send through [Resend](https://resend.com). Without either, accounts work
  unconfirmed and nobody can reset a forgotten password. With one of them, people can also turn on emails about unread
  notifications, in Settings > Preferences. Those are at most one an hour per person, and count towards your provider's
  sending limit together with the password resets.
- **Usage statistics** (optional) — `VITE_UMAMI_URL` and `VITE_UMAMI_WEBSITE_ID` for Umami, self-hosted or Umami
  Cloud. Off unless both are set. Also set `UMAMI_CSP_ORIGINS`, the origins Caddy allows in the CSP, or the browser
  blocks the tracker.
  See [frontend.md](./frontend.md#usage-statistics-umami)
- **Version** (optional) — `KUNBORD_VERSION`, such as `0.0.2`, to stay on one release. Without it you get the newest
  one each time you update.
- **Data retention** (optional) — `RETENTION_*`, how long notifications, invite links and AI usage totals are kept.
  See [Data retention](#data-retention).
- **Encryption secrets** — generate them once:

```bash
docker run --rm alpine sh -c 'for k in ENCRYPTION_MASTER_KEY_1 ENCRYPTION_BLIND_INDEX_KEY; do echo $k=$(head -c 32 /dev/urandom | base64); done'
```

Copy the two printed lines, `ENCRYPTION_MASTER_KEY_1` and `ENCRYPTION_BLIND_INDEX_KEY`, into `.env`, and keep a copy
somewhere safe: without them the data can't be read. Never replace them in an installation that already has data.

After changing `.env` later, run `docker compose up -d` again to apply it.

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
docker compose up -d
```

In a checkout of the repository, add `--build`, so that changes to the code are included.

The `migrate` container creates the tables and exits, then the backend starts. When everything is up, open:

- **http://localhost** — the app, or `http://<this machine's IP>` from another device on your network
- **http://localhost:3001** — the same app on a second port
- **http://localhost:4475/api/health** — backend health check, only from the machine itself

## 3. Update

1. **Back up the database.** An update can change or remove data, and going back to an older version doesn't undo that.
   On Neon, create a branch; elsewhere, use `pg_dump`.
2. Get the new version and restart. With the published images, download the new Compose file too, because a version can
   need new settings:

```bash
curl -fL -o docker-compose.yml https://github.com/Haglund-software/Kunbord-open/releases/latest/download/docker-compose.yml
docker compose pull
docker compose up -d
```

   If `KUNBORD_VERSION` is set in `.env`, change it first. The download replaces the file, so keep your own changes in
   [another one](#change-a-port).

   In a checkout of the repository:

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

`caddy/Caddyfile` also:

- Rate limits each client IP: 300 requests a minute to `/api/*`, 300 to pages and 120 to `/hubs/*`. Hashed files
  under `/assets/*` are not limited.
- Sends a Content-Security-Policy that allows only Kunbord's own origin, plus the origins in `UMAMI_CSP_ORIGINS` when
  it is set, and the other security headers.
- Marks the board, the other app pages and the account pages `no-store`.
- Ignores `X-Forwarded-For` unless it comes from a proxy in `TRUSTED_PROXIES`, so nobody can fake an address to get
  around the rate limits. See [Behind another proxy](#behind-another-proxy).
- Serves plain HTTP. When Kunbord is reachable from other machines, put it behind a proxy or tunnel that terminates TLS.

Kunbord's Caddy image (`caddy/Dockerfile`) has that file and the `caddy-ratelimit` plugin it needs built in.

The backend caches in its own memory. See [Redis](#redis-optional) for a shared cache.

The `migrate` container uses the backend image to apply new database migrations (`dotnet backend.dll migrate`). It also
encrypts the emails of accounts from version 0.0.3 and earlier, and recomputes the username and email hashes if
`ENCRYPTION_BLIND_INDEX_KEY` has changed, so it needs the same encryption keys as the backend. It runs on every
`docker compose up`, does nothing when the database is up to date, and retries a few times if it can't reach it. Only
Compose runs it for you: if you start the backend image another way, run that command first, and never two at once, or
set `MIGRATE_ON_START=true` on a single backend.

## Data retention

Once a day, the backend deletes data that is past its retention period. The first time is right after it starts. The
periods can be changed in `.env`:

| Setting | Default | Allowed | What is deleted |
| --- | --- | --- | --- |
| `RETENTION_NOTIFICATION_DAYS` | 90 | 1–3650 | Notifications this many days after they were created, read or not |
| `RETENTION_DISMISSED_NOTIFICATION_DAYS` | 7 | 0–3650 | Notifications this many days after they were dismissed |
| `RETENTION_INVITE_DAYS` | 7 | 0–3650 | Invite links this many days after they expired, used or not |
| `RETENTION_AI_USAGE_MONTHS` | 1 | 0–120 | AI usage totals older than this many months before the current one. The current month is always kept |

- People can choose a notification email every 30 days. With `RETENTION_NOTIFICATION_DAYS` below 31, some notifications
  are deleted before that email is sent.
- The activity log has no setting here. Each workspace chooses how long to keep its own in the workspace settings, and
  the same daily run deletes older entries.
- Data can stay up to a day past its period, until the next daily run. A run that fails is logged and tried again a day
  later, so each failed run adds a day. Count on that if you promise anyone a maximum, for example under the GDPR.
- Deleted data can only come back from a backup. To keep data longer than the defaults, set the periods before you
  start a version that deletes it.
- A changed period applies from the next daily run, up to 24 hours after the last one. Restarting doesn't bring it forward.
- A value outside the allowed range stops `docker compose up` before the database changes; `docker compose logs migrate`
  names the setting.
- Each run logs how many rows it deleted: `docker compose logs backend`, "Retention purge deleted".
- Up to version 0.1.0, a separate app in `jobs/` did this, and only if you scheduled it. Remove that schedule: the
  database functions it called are gone, so it fails. If you created the `kunbord_jobs` role for it, remove that too,
  after the update, with `DROP ROLE kunbord_jobs;`.

## Redis (optional)

Kunbord doesn't need Redis. It is a cache that several backends can share, and this Compose file runs one. To use it
anyway, add both lines to `.env` and run `docker compose up -d`:

```bash
COMPOSE_PROFILES=redis
REDIS_URL=redis:6379
```

- For a Redis of your own, set only `REDIS_URL` (`host:port`), and `REDIS_USERNAME` and `REDIS_PASSWORD` if it needs
  them.
- If Redis stops, Kunbord keeps running on memory and the database, and uses Redis again when it is back.
- Redis alone isn't enough to run several backends: live updates still only reach the people connected to the same one.
- To stop using it, remove both lines, then run `docker compose up -d` and `docker rm -f kunbord-redis`. Do the last
  command too after updating from a version that always started Redis. The cache holds nothing that needs a backup.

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

## Change a port

Put your changes in a `docker-compose.override.yml` next to `docker-compose.yml`. Compose reads both, and an update
doesn't touch yours. For example, to open Kunbord on port 8080 only:

```yaml
services:
  caddy:
    ports: !override
      - "8080:80"
```

Without `!override`, Compose adds the port to the ones it already has. In a checkout of the repository that file already
exists, so add it to the `caddy` service there.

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
- **`No ENCRYPTION_MASTER_KEY_{n} is configured` or `ENCRYPTION_BLIND_INDEX_KEY is not configured` from `migrate`** — if both
  are set in `.env`, your `docker-compose.yml` is from version 0.0.3 or earlier, which didn't pass them to `migrate`.
  [Download the new one](#3-update) and run `docker compose up -d` again. Nothing in the database has changed yet.
- **`An account can't be decrypted` from `migrate`** — the master key the message names is missing or is not the one the
  data was encrypted with. Put the right one back in `.env`; nothing in the database has changed yet. If you added `ENCRYPTION_MASTER_KEY_2` to the `backend`
  service in a Compose file of your own, add it to `migrate` too.
- **`set DATABASE_URL in .env`** — `DATABASE_URL` replaced the `DOTNET_DEV_DB_*` variables in `.env`.
- **Unprivileged port 80** — if Caddy fails to bind, either run with elevated privileges or [change the port](#change-a-port).

## See also

- [README.md](./README.md) — overview and native dev path
- [backend.md](./backend.md) — running the API with `dotnet run` instead of Compose
