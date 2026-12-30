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

[Website](https://www.kunbord.com) · [Documentation](https://www.kunbord.com/en/docs) · [Quick start](#quick-start) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand-assets/kunbord-marketing-dark-10.09.26.png">
  <img src="brand-assets/kunbord-marketing-10.09.26.png" alt="A shared Kunbord board with the columns Backlog, In Progress, Review and Completed" width="900">
</picture>

</div>

Kunbord is an open-source, self-hosted kanban board for teams and individuals. Keep a workspace private, or share it and
invite your team. Your content is encrypted before it reaches the database. If you want AI, connect a model through Neon
AI Gateway and draft several items at once.

## Features

- **Encrypted at rest:** workspace content, usernames and email addresses are encrypted before they reach the database.
  See [what that protects, and what it doesn't](SECURITY.md#what-kunbord-protects-and-what-it-doesnt).
- **Shared workspaces:** invite people with single-use links and choose what each of them can do.
- **Live updates:** changes show up for everyone right away, and you're notified when an item is assigned to you.
- **Organised work:** drag and drop, priorities, categories, assignees and an archive.
- **Activity log:** admins can see who changed what, for as long as the owner chooses to keep it.
- **Optional AI:** suggests names, descriptions and categories, and drafts several items at once. Off until you
  [connect a model](https://www.kunbord.com/en/docs/self-hosting/quick-start#connect-an-ai-model). Prompts are then sent
  to Neon and the model's provider, outside Kunbord's encryption.
- **Made to fit:** light and dark mode, in English and Norwegian.

## Quick start

You need [Docker](https://www.docker.com/) on an x64 machine and a PostgreSQL database, version 17 or newer. If you don't
have a database, you can [set up a free one on Neon](https://www.kunbord.com/en/docs/self-hosting/neon-database).

1. In an empty folder, download the Compose file and the example settings. In Windows PowerShell, write `curl.exe`
   instead of `curl`.

   ```bash
   curl -fL -o docker-compose.yml https://github.com/Haglund-software/Kunbord-open/releases/latest/download/docker-compose.yml
   curl -fL -o .env https://github.com/Haglund-software/Kunbord-open/releases/latest/download/env.example
   ```

2. Generate the two encryption keys:

   ```bash
   docker run --rm alpine sh -c 'for k in ENCRYPTION_MASTER_KEY_1 ENCRYPTION_BLIND_INDEX_KEY; do echo $k=$(head -c 32 /dev/urandom | base64); done'
   ```

3. In `.env`, set `DATABASE_URL` to your database's address, and replace the two `ENCRYPTION_` lines with the ones you
   generated.

4. Start Kunbord:

   ```bash
   docker compose up -d
   ```

Open http://localhost and create the first account, which becomes the owner.

> [!IMPORTANT]
> Keep a copy of both [encryption keys](https://www.kunbord.com/en/docs/self-hosting/encryption-keys) somewhere safe, apart from your database
> backups. Without `ENCRYPTION_MASTER_KEY_1`, nobody can read your data, and the key can't be recovered.

Before you invite others, [set up HTTPS and your public address](https://www.kunbord.com/en/docs/self-hosting/quick-start#before-you-invite-others).

## Deploy on Railway

[![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/deploy/kunbord)

The template sets up Kunbord and its database. See the
[Railway guide](https://www.kunbord.com/en/docs/self-hosting/railway) for the details.

## Documentation

The guides are at [kunbord.com](https://www.kunbord.com/en/docs), in English and [Norwegian](https://www.kunbord.com/no/docs):

- [Quick start with Docker Compose](https://www.kunbord.com/en/docs/self-hosting/quick-start)
- [Update Kunbord](https://www.kunbord.com/en/docs/self-hosting/update)
- [Set up email](https://www.kunbord.com/en/docs/connecting-services/email-provider), so people can reset a forgotten password
- [Connect Redis](https://www.kunbord.com/en/docs/connecting-services/connecting-redis) as a shared cache
- [Connect OpenObserve](https://www.kunbord.com/en/docs/connecting-services/connecting-openobserve) for traces, logs and metrics

The [full Compose guide](Docs/docker-compose.md) in this repository also covers proxies and changing the port. To improve
the guides on the website, see [Kunbord-docs](https://github.com/Haglund-software/Kunbord-docs).

## Development

The backend is ASP.NET Core with PostgreSQL, the frontend is React with TanStack Start. [Docs/README.md](Docs/README.md)
explains how to run them from the code, and [CONTRIBUTING.md](CONTRIBUTING.md) how to send a change.

## License

Copyright (C) 2026 Vegard Haglund (Haglund Software)

Kunbord is licensed under the GNU Affero General Public License v3.0 or later. See [LICENSE](LICENSE) for the full text.
