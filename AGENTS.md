# Kunbord

Self-hosted, encrypted kanban boards for teams. AGPL-3.0. The backend is ASP.NET Core (.NET 11, C# 15) with EF Core
and PostgreSQL; the frontend is React with TanStack Start and Chakra UI, built with Bun. Docker Compose runs the whole
stack behind Caddy.

| Path | What |
| --- | --- |
| `backend/` | The API, with EF migrations in `backend/Migrations` |
| `backend/Jobs/` | The background service for timed jobs, such as the data retention purges. Add a job in `backend/Startup/JobSetup.cs` |
| `backend.Tests/` | xUnit tests; integration tests start PostgreSQL with Testcontainers |
| `frontend/` | The web app |
| `Docs/` | Setup guides: `README.md`, `docker-compose.md`, `backend.md`, `frontend.md`, `.env.example` |
| `docker-compose.yml` | The self-hosted stack on the published images |
| `caddy/` | The reverse proxy in front of the app and the API (CSP, rate limits), for Compose and Railway |
| `docker-compose.override.yml` | Makes a checkout build those images from its code. Not part of a release |

## Checks

Run these before calling a change done. CI (`.github/workflows/ci.yml`) runs the same ones.

- Frontend, in `frontend/`: `bun run check` (Biome), `bun run test` (Vitest) and `bun run build`. `bunx tsc --noEmit`
  also works once a build or `bun run dev` has generated `src/routeTree.gen.ts`.
- Backend, from the root: `dotnet test backend.slnx`. Docker must be running for the integration tests.
- The Playwright tests in `frontend/e2e` are not in CI. They need the backend and an `E2E_USER_EMAIL` and
  `E2E_USER_PASSWORD` in `frontend/.env.test`.

To run the app: `docker compose up --build`, then http://localhost (see `Docs/docker-compose.md`). For native
development the backend listens on `:5282` and the frontend on `:3000` with `VITE_API_URL=http://localhost:5282` in
`frontend/.env` (see `Docs/backend.md` and `Docs/frontend.md`).

## C#

- Don't use the empty property pattern (`x is { } y`, `x is not { } y`), even where existing code does.
  - Nullable value types: use a type pattern, e.g. `if (CurrentUserId is not Guid userId) return Unauthorized();`
  - Reference types: use a plain null check (`if (x is null) return ...;`) and let flow analysis narrow the type.
- File-scoped namespaces, one per top-level folder: everything under `Controllers/Features/` is `backend.Features`;
  `Models/`, `Data/`, `Startup/` and the other folders are `backend.<Folder>`.
- A feature lives in `backend/Controllers/Features/<Feature>/`: `<Feature>Endpoints.cs` for the controllers,
  `<Feature>Query.cs` for reads and their cache, and `Services/` for services only that feature uses. Register them
  in `Startup/ServiceSetup.cs` under the feature's comment. Details in `Docs/backend.md`.
- Every endpoint needs a signed-in user unless it is marked `[AllowAnonymous]`. Every write needs the
  `X-Kunbord-Request` header, which the frontend's API client sends.
- Workspace content, usernames and emails are encrypted in the database (`CryptoService`). `User.Email` is ciphertext:
  read it with `UserManager.GetEmailAsync` or `UserProfileCrypto.DecryptEmail`. A cache entry that holds decrypted
  content must use `KeepInMemoryOnly()`, so it never reaches Redis.

## Frontend

- Biome formats with tabs and double quotes; `bun run check:fix` applies its fixes.
- React Compiler handles memoization: don't add `memo`, `useMemo` or `useCallback` for performance. Existing ones can
  stay until that code is refactored.
- Call the API through the clients in `src/api/client.ts`, never with a bare `fetch`.
- Every UI string goes in `src/i18n/english.ts` and `src/i18n/norsk.ts`, with its type in `src/i18n/ITranslations.ts`.
- Everyone runs the same published image, so a setting that differs between installations is read at startup, never with
  `import.meta.env`: add it to `src/config/runtime.ts` and to the frontend's `environment` in `docker-compose.yml`.
  Visitors can see the values, so they never hold a secret.

## Database and migrations

- Add one from `backend/` with `dotnet ef migrations add <Name>`. The app's startup code runs during it, so
  `DATABASE_URL` (or the `Database:*` user secrets) must be set, even though it doesn't connect.
- Compose applies new migrations on every start, on databases with real data and without anyone reading them first.
  A migration must be safe for that. Never edit or squash a migration once it is released.
- Functions and constraints that EF can't express live in `backend/Data/` and are listed in
  `Data/DatabaseObjects.cs`. EF doesn't notice a change there, so add a migration with a copy of the new SQL. A copy,
  because a released migration must not change: never call `backend/Data` from one.
- A new column with a user id needs a foreign key to `AspNetUsers`, and an index if deleting an account has to look it
  up. A new value in an enum with a check constraint (`AllowOnlyDefinedValues` in `DataContext`) needs a migration.
- Everyone in a workspace has a row in `WorkspaceAccesses`, the owner included, but only `Workspaces.OwnerId` says who
  owns it: the owner's row says `Admin`. Get a permission through `WorkspaceRules.EffectivePermission`, and create a
  workspace with `WorkspaceFactory.Create`, which adds the owner's row. See "Workspace members" in `Docs/backend.md`.
- SQL can't encrypt, so a migration can't fill an encrypted column. Add that step to `Startup/MigrateCommand.cs`.
- `Item.Props`, `Notification.Data` and `WorkspaceSettings.Preferences` are JSON columns: a new nullable or defaulted
  property there needs no migration. `Notification.Data` refers to people by user id only, never by name.

## Configuration and docs

- A new setting or environment variable goes in `Docs/.env.example`, in `docker-compose.yml` with a comment, and in
  the guide that covers it in `Docs/`.
- Never commit secrets. `.env`, `frontend/.env` and `frontend/.env.test` are ignored; backend secrets live in
  `dotnet user-secrets` for native development.
- Files use LF line endings (`.gitattributes`).

## Commits

One logical change per commit. The message is one line: a type with empty parentheses, then what changed, in the
past tense.

```
Feat(): Added item counters to the board table
Fix(): Sign-in works again over a LAN address in Production
```

Types: `Feat()`, `Fix()`, `Refactor()`, `Docs()`, `Chore()`.
