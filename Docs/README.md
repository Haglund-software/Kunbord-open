# Kunbord — setup

To run Kunbord, you only need Docker and a PostgreSQL database: see [docker-compose.md](./docker-compose.md). The rest of
this page is for working on the code.

## Prerequisites

- [.NET 11 SDK](https://dotnet.microsoft.com/download)
- [Bun](https://bun.sh/) (frontend package manager; matches CI)
- PostgreSQL 17 or newer (local install or [Neon](https://neon.tech/) cloud database). Compose doesn't include one
- [Docker](https://www.docker.com/) and Docker Compose (for the Compose path)
- Redis is optional, natively and in Compose: without `REDIS_URL` the backend caches in memory

## Choose a setup path

| Path | Best for | Guide |
|------|----------|-------|
| **Docker Compose** | First run, full stack with one command | [docker-compose.md](./docker-compose.md) |
| **Native** | Faster iteration on backend or frontend alone | [backend.md](./backend.md) + [frontend.md](./frontend.md) |

### Port reference

| Mode | Backend | Frontend | API URL in frontend |
|------|---------|----------|---------------------|
| Compose + Caddy | `:4475`, this machine only | `:80` and `:3001`, via Caddy | None: the address the page was opened on |
| Native `dotnet run` | `:5282` | `:3000` dev server | `http://localhost:5282` in `frontend/.env` |

## Repository layout

```
backend/          ASP.NET Core API
frontend/         React app (TanStack Start + Vite)
jobs/             Data retention jobs, run on a cron schedule (see jobs/README.md)
docker-compose.yml          The stack, on the published images
docker-compose.override.yml Builds those images from the code in a checkout
caddy/            Reverse proxy in front of both (port 80)
Docs/             Documentation (you are here)
```

## Additional guides

- [Railway](https://www.kunbord.com/en/docs/self-hosting/railway) — deploying on Railway
- [Jobs](../jobs/README.md) — data retention jobs and the `kunbord_jobs` database role
- [`.env.example`](./.env.example) — environment template for Docker Compose


