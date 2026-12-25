<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand-assets/logo-white.svg">
  <img src="brand-assets/logo-black.svg" alt="Kunbord" width="360">
</picture>

**Encrypted, self-hosted kanban boards for you and your team.**

[![Latest release](https://img.shields.io/github/v/release/Haglund-software/Kunbord-open?label=release)](https://github.com/Haglund-software/Kunbord-open/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/Haglund-software/Kunbord-open/ci.yml?branch=main&label=CI)](https://github.com/Haglund-software/Kunbord-open/actions/workflows/ci.yml)
[![Docker pulls](https://img.shields.io/docker/pulls/vegdak/kunbord)](https://hub.docker.com/r/vegdak/kunbord)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](LICENSE)

[Quick start](#quick-start) · [Setup guide](Docs/docker-compose.md) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand-assets/kunbord-marketing-dark-10.09.26.png">
  <img src="brand-assets/kunbord-marketing-10.09.26.png" alt="A shared Kunbord board with the columns Backlog, In Progress, Review and Completed" width="900">
</picture>

</div>

## Features

- **Encrypted at rest:** workspace content, usernames and email addresses are encrypted before they reach the database.
  See [what that protects, and what it doesn't](SECURITY.md#what-kunbord-protects-and-what-it-doesnt).
- **Shared workspaces:** invite people with single-use links and choose what each of them can do.
- **Live updates:** changes show up for everyone right away.
- **Organised work:** drag and drop, priorities, categories, assignees and an archive.
- **Activity log:** admins can see who changed what, for as long as the owner chooses to keep it.
- **Optional AI suggestions:** for names, descriptions and categories. Off until you set them up.
- **Made to fit:** light and dark mode, in English and Norwegian.

## Quick start

You need [Docker](https://www.docker.com/) on an x64 machine and a PostgreSQL database, version 17 or newer. In an empty
folder, download the Compose file and the example settings:

```bash
curl -fL -o docker-compose.yml https://github.com/Haglund-software/Kunbord-open/releases/latest/download/docker-compose.yml
curl -fL -o .env https://github.com/Haglund-software/Kunbord-open/releases/latest/download/env.example
```

In Windows PowerShell, write `curl.exe` instead of `curl`. Set `DATABASE_URL` and the two encryption keys in `.env` (the
file shows how to generate them), then start it:

```bash
docker compose up -d
```

Open http://localhost and create the first account, which becomes the owner. The
[setup guide](Docs/docker-compose.md) covers the database, email, HTTPS and updates.

## Deploy on Railway

[![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/deploy/kunbord)

The template sets up Kunbord and its database. See the
[Railway guide](https://www.kunbord.com/en/docs/self-hosting/railway) for the details.

## Development

The backend is ASP.NET Core with PostgreSQL, the frontend is React with TanStack Start. [Docs/README.md](Docs/README.md)
explains how to run them from the code, and [CONTRIBUTING.md](CONTRIBUTING.md) how to send a change.

## License

Copyright (C) 2026 Vegard Haglund (Haglund Software)

Kunbord is licensed under the GNU Affero General Public License v3.0 or later. See [LICENSE](LICENSE) for the full text.
