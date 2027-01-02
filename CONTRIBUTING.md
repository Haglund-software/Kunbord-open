# Contributing to Kunbord

Thanks for helping. Bug reports, fixes, translations and documentation are all welcome.

Security problems are different: report them privately, as described in [SECURITY.md](SECURITY.md).

## Before you start

- **Bugs:** open an issue with what you did, what happened and what you expected, plus your browser and how you run
  Kunbord (Docker Compose or native). Check the open issues first.
- **Features and larger changes:** open an issue to discuss it before writing the code. Kunbord aims to stay a small,
  focused kanban app, so not every feature fits, and it's better to find that out before you put the work in.
- **Small fixes** (typos, clear bugs, docs) can go straight to a pull request.

## Set up

You need the .NET 11 SDK, Bun, Docker and PostgreSQL 17 or newer. [Docs/README.md](Docs/README.md) explains both ways
to run Kunbord: the whole stack with Docker Compose, or the backend and frontend natively for faster changes
([backend.md](Docs/backend.md), [frontend.md](Docs/frontend.md)).

## Making a change

[AGENTS.md](AGENTS.md) describes how the code is organised and the rules it follows: code style, translations,
migrations, configuration and commit messages. It's written for coding agents, but it applies to everyone. In short:

- Keep a pull request to one change, and follow the style of the code around it.
- Every UI text goes in both English (`frontend/src/i18n/english.ts`) and Norwegian (`norsk.ts`). If you don't speak
  Norwegian, add the English text to both and say so in the pull request.
- Add or update tests for what you change: xUnit in `backend.Tests`, Vitest next to the frontend code.
- A new setting or environment variable needs documenting in `Docs/.env.example`, `docker-compose.yml` and the guide
  it belongs to.
- Migrations run unattended on databases with real data, so they must be safe for that. Released migrations are never
  changed.

Before opening the pull request, run the same checks as CI:

```bash
cd frontend
bun run check
bun run test
bun run build
cd ..
dotnet test backend.slnx
```

The backend's integration tests start PostgreSQL in Docker, so Docker must be running.

## Pull requests

- Base it on `main` and describe what it changes and why. Link the issue it closes.
- Include screenshots for visible changes, in light and dark mode.
- CI must pass before a review.
- AI-assisted contributions are fine, as long as you have read and understood every line you submit and tested it.

## Releases

For maintainers. Pushing a version tag on `main` publishes it:

```bash
git tag v0.0.2
git push origin v0.0.2
```

`.github/workflows/release.yml` then runs the checks, builds the images and starts them with only the files a user
downloads. If that works, it pushes them to [Docker Hub](https://hub.docker.com/r/vegdak/kunbord) and to
GitHub Container Registry (`ghcr.io/haglund-software/kunbord`) as `backend-`, `frontend-` and `caddy-<version>`, plus
`-latest`, and creates the GitHub release with `docker-compose.yml` and `env.example`.

- The tag is `v` and three numbers. A pre-release such as `v0.1.0-rc.1` is published without moving `latest`.
- The build puts the version in the backend and frontend images, and the settings menu shows it. Images built any other
  way say `dev`, unless `KUNBORD_VERSION` is set when they are built.
- It needs the repository secret `DOCKERHUB_TOKEN`, a Docker Hub access token with read and write access.
- GitHub Container Registry uses the workflow's own token. After the first push there, check in the package's settings
  on GitHub that it is public.
- Say in the release notes when an update needs a new setting.
- Make a patch release now and then without code changes too, so the images get security fixes from their base images.

## Licence

Kunbord is licensed under the GNU Affero General Public License v3.0 or later ([LICENSE](LICENSE)). By opening a pull
request, you agree that your contribution is licensed under the same terms, and you confirm that you have the right
to contribute it.
