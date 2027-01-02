# Backend (native development)

Run the ASP.NET Core API directly with `dotnet run`, Rider, or VS Code.

For Docker Compose instead, see [docker-compose.md](./docker-compose.md).

## Prerequisites

- .NET 11 SDK (`dotnet` on your `PATH`; the version is set in `backend/global.json`)
- PostgreSQL (local or Neon)
- Redis optional (in-memory cache when unset)

## Configuration

When running outside Docker Compose, configuration comes from **ASP.NET Core user secrets** — not a `backend/.env` file. Secrets are stored outside the repo:

```
~/.microsoft/usersecrets/b9c617cc-1977-422e-9168-7787a4aaa10c/secrets.json
```

The project is wired via `UserSecretsId` in `backend.csproj`. User secrets load automatically when `ASPNETCORE_ENVIRONMENT=Development` (the default in `Properties/launchSettings.json`).

For **Docker Compose**, use a root `.env` file instead — see [docker-compose.md](./docker-compose.md).

### Config location comparison

| Approach             | Config location                   | Database keys                                   | Redis keys                                                      |
| -------------------- | --------------------------------- | ----------------------------------------------- | --------------------------------------------------------------- |
| `dotnet run` / Rider | User secrets                      | `DATABASE_URL`, or `Database:Host`, …           | `REDIS_URL`, `REDIS_PASSWORD`, `REDIS_USERNAME`                 |
| `docker compose`     | Root `.env`                       | `DATABASE_URL`                                  | `REDIS_URL`, `REDIS_PASSWORD`, `REDIS_USERNAME`                 |
| Hosted (env vars)    | Environment variables             | `DATABASE_URL`, or `Database__Host`, …          | `REDIS_URL`, `REDIS_PASSWORD`                                   |

Environment variables and user secrets use the same configuration keys; env vars use `__` instead of `:` (e.g. `Database__Host` ≡ `Database:Host`).

## Required secrets

| Secret key                | Purpose                                             |
| ------------------------- | --------------------------------------------------- |
| `Database:Host`           | PostgreSQL host (Neon hostname or `localhost`)      |
| `Database:Schema`         | Database name                                       |
| `Database:Username`       | Database user                                       |
| `Database:Password`       | Database password                                   |
| `Database:SslMode`        | `VerifyFull` for Neon; `Disable` for local Postgres |
| `Database:ChannelBinding` | `Require` for Neon; `Disable` for local Postgres    |
| `ENCRYPTION_MASTER_KEY_1` | 32-byte AES master key (base64) for `CryptoService` |
| `ENCRYPTION_BLIND_INDEX_KEY` | 32-byte key (base64) for the username and email hashes |

Instead of the six `Database:*` connection keys, you can set `DATABASE_URL`
(`postgresql://user:password@host:5432/database?sslmode=verify-full&channel_binding=require`). It wins when both are set.
`Database:MaxPoolSize`, `Database:ConnectTimeoutSeconds` and `Database:CommandTimeoutSeconds` apply either way. See
[docker-compose.md](./docker-compose.md#database) for the URL's format.

## Optional secrets

| Secret key                 | Purpose                                                                                 |
| -------------------------- | --------------------------------------------------------------------------------------- |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | OpenObserve endpoint for traces and warning/error logs (unset = nothing is sent)     |
| `OTEL_EXPORTER_OTLP_PROTOCOL` | `http/protobuf`                                                                      |
| `OTEL_EXPORTER_OTLP_HEADERS`  | `Authorization=Basic <base64 of user:password>` for the OpenObserve ingest user      |
| `REDIS_URL`                | Redis host and port (e.g. `localhost:6379`) — unset = in-memory cache only              |
| `REDIS_PASSWORD`           | Redis password (omit if Redis has no auth)                                              |
| `REDIS_USERNAME`           | Redis username (only if your instance requires it)                                      |
| `Smtp:Host`, `Smtp:Port`, `Smtp:Username`, `Smtp:Password`, `Smtp:From`, `Smtp:Security` | SMTP server for account and notification emails. With neither this nor `RESEND_API_KEY`, Development writes each email's link to the log, and other environments send nothing |
| `RESEND_API_KEY`, `EMAIL_FROM` | The same emails through [Resend](https://resend.com) instead of SMTP; set one or the other |
| `PUBLIC_URL`               | Address the links in emails point to, with `http://` or `https://`, e.g. `http://localhost:3000`. Required with `Smtp:Host` or `RESEND_API_KEY` |
| `Auth:Registration`        | Who can sign up after the first account, which becomes the Owner: `InviteOnly` (default), `Open` or `Closed` |
| `AiQuota:MonthlyTokenLimitPerOwner` | AI tokens per workspace owner per month, shared with their collaborators (unset = no limit) |
| `RETENTION_NOTIFICATION_DAYS`, `RETENTION_DISMISSED_NOTIFICATION_DAYS`, `RETENTION_INVITE_DAYS`, `RETENTION_AI_USAGE_MONTHS` | How long data is kept: 90, 7 and 7 days and 1 month by default. The name is the same in every kind of configuration. See [Data retention](./docker-compose.md#data-retention) |
| `NEON_AI_GATEWAY_BASE_URL` | Neon AI Gateway base URL, with or without a trailing `/v1` (unset = AI suggestions return 502) |
| `NEON_AI_GATEWAY_TOKEN`    | Neon AI Gateway bearer token                                                            |
| `NeonAi:Model`             | Gateway model ID for AI suggestions, e.g. `qwen35-122b-a10b`. No default, so set it first (env: `NeonAi__Model`, or `NEON_AI_MODEL`) |
| `NeonAi:ReasoningEffort`   | Sent as `reasoning_effort`. Defaults to `none`, which turns thinking off; set it empty to leave the field out for a model that rejects it (env: `NeonAi__ReasoningEffort`) |

`ALLOWED_ORIGINS` (comma-separated browser origins) is required in every environment except **Development**, which
allows any localhost or private-network origin (`Startup/CorsSetup.cs`). Docker Compose defaults it to `PUBLIC_URL`.

Redis is optional. FusionCache caches in memory when `REDIS_URL` is unset, which is all a single backend needs. While the
Redis it names is down, the backend logs a warning and carries on without it. To run Redis locally:
`docker run -p 6379:6379 redis:alpine`, then set `REDIS_URL` to `localhost:6379`. To stop using it:
`dotnet user-secrets remove REDIS_URL`. For Compose, see [docker-compose.md](./docker-compose.md#redis-optional).

## Generate encryption secrets

From the **repository root**:

```bash
dotnet run GetMasterEncryptionKey.cs
```

Copy the printed `ENCRYPTION_MASTER_KEY_1` and `ENCRYPTION_BLIND_INDEX_KEY` values into user secrets.

### How workspace and profile data is encrypted

Each workspace has a random 32-byte data key in `Workspaces.DataKey`, stored encrypted ("wrapped") with a master key.
Workspace content (names, descriptions, log payloads, notification names) is AES-256-GCM encrypted with that data key.
A workspace's icon and colour are not: they are a number and an id in `Workspaces`.
The first byte of `DataKey` is the version of the master key that wrapped it, so `DataKey` alone is useless without
the matching `ENCRYPTION_MASTER_KEY_{n}`. New data keys are wrapped with the highest configured version.

Accounts work the same way: `AspNetUsers.DataKey` encrypts the username (`DisplayName`), the email (`Email`) and
Identity's tokens (`AspNetUserTokens.Value`, such as the new address while an email change waits for its confirmation).
Identity's own `UserName` column holds the account's id.

An encrypted value never looks the same twice, so uniqueness and lookups use a keyed hash next to it:

- `DisplayNameHash` is an HMAC-SHA256 of the exact username, keyed with `ENCRYPTION_BLIND_INDEX_KEY`. Usernames
  differing only in case stay different usernames.
- `NormalizedEmail` is an HMAC-SHA256 of the uppercased email, so case doesn't matter when signing in. Its key is derived
  from `ENCRYPTION_BLIND_INDEX_KEY`, so an email and a username with the same text get different hashes.

Identity reads and writes emails and tokens through `EncryptedUserStore`, so `UserManager` takes and returns plain ones.
`User.Email` itself is ciphertext: use `UserManager.GetEmailAsync`, or `UserProfileCrypto.DecryptEmail` in a query that
selects only the columns it needs. A database constraint refuses an email that isn't encrypted.

Decrypted content may be cached, but only in the process's memory: entries that hold it use `KeepInMemoryOnly()` so it
never reaches Redis. A database constraint accepts nothing in a `DataKey` column but a wrapped key, and a replica that
lacks a master key some stored data key needs never becomes ready at `/api/health/ready`.

### Rotating the master key

1. Generate a new key and set it as the next version (e.g. `ENCRYPTION_MASTER_KEY_2`) next to the old one, then
   deploy. New workspaces and profiles now use version 2; existing ones keep working with version 1. Every running
   instance needs the new key before any of them uses it, or the others cannot read data created in between. In
   Compose, give it to both the `backend` and the `migrate` service.
2. Re-wrap every data key once: `row.DataKey = crypto.RewrapDataKey(row.DataKey)` for every row in `Workspaces` and
   `AspNetUsers`, then save. Content is not re-encrypted.
3. Wait at least an hour (data keys are cached for one hour), then remove the old key.

### Changing the hash key

`ENCRYPTION_BLIND_INDEX_KEY` has no versions: set it once and keep it. Losing it loses no data, because the hashes can be
made again from the encrypted values. With another key no hash matches, so nobody can sign in and duplicate usernames
slip through until they are.

`migrate` does that: it compares every account's hashes with the configured key and recomputes the ones that differ. So
stop the backend, set the new key, and run `migrate` before starting it again. Compose does this on `docker compose up -d`,
and a host with `MIGRATE_ON_START=true` when it restarts. Nobody is signed out. If two accounts ended up with the same
username or email in the meantime, one of them keeps its old hash and the log names it.

## Set secrets

Replace placeholder values with your own. Run from `backend/`:

```bash
cd backend

dotnet user-secrets set "Database:Host" "localhost"
dotnet user-secrets set "Database:Schema" "kunbord"
dotnet user-secrets set "Database:Username" "admin"
dotnet user-secrets set "Database:Password" "admin123"
dotnet user-secrets set "Database:SslMode" "Disable"
dotnet user-secrets set "Database:ChannelBinding" "Disable"

dotnet user-secrets set "ENCRYPTION_MASTER_KEY_1" "your_base64_32_byte_encryption_master_key"
dotnet user-secrets set "ENCRYPTION_BLIND_INDEX_KEY" "your_base64_32_byte_blind_index_key"
```

For **Neon** or other cloud Postgres, use `SslMode=VerifyFull` and `ChannelBinding=Require` instead of `Disable`.

## Inspect and manage secrets

```bash
dotnet user-secrets list          # prints the values too
dotnet user-secrets remove "Database:Password"
dotnet user-secrets clear         # remove all keys for this project
```

Never commit `secrets.json` or paste real secrets into the repository.

## Run migrations

From `backend/` (user secrets must include `DATABASE_URL` or the `Database:*` keys, and both encryption keys):

```bash
dotnet run -- migrate
```

It applies the pending migrations, does what SQL can't (encrypt data from before it was encrypted, and recompute hashes
after a key change), and exits with 0, or 1 if something failed. `dotnet ef database update` applies only the
migrations, which leaves accounts from version 0.0.3 and earlier unable to sign in until `migrate` has run. In the
Docker image the command is `dotnet backend.dll migrate`.
Compose runs it before every start, with nobody reading the migration first, so a released migration must be safe to run on
a database with real data in it. Don't edit or squash migrations after they are released.

Where nothing can run it first, as on [Railway](https://www.kunbord.com/en/docs/self-hosting/railway), set `MIGRATE_ON_START=true`: the backend then
applies the migrations before it accepts requests, and exits if one fails. Only with a single backend.

`migrate` and `MIGRATE_ON_START` check the settings first, so an invalid one, such as a `RETENTION_*` value out of range,
leaves the database unchanged.

Functions and constraints that EF can't express live in `Data/` and are listed in `Data/DatabaseObjects.cs`. That is how
they are today, and the integration tests build their database from it. EF doesn't notice a change there, so after adding
or changing one, add a migration with a copy of its SQL. It has to be a copy, as in `Migrations/InitialCreateSql.cs`, or
the next change would also change a released migration. A test fails if the migrations and the list end up different.

One of those constraints, between `Workspaces` and `WorkspaceAccesses`, is checked at commit. A migration that has
inserted into one of them, deleted from it or changed an id there can't alter the two tables afterwards ("pending trigger
events"). Run `SET CONSTRAINTS ALL IMMEDIATE;` in between.

Enums with a fixed set of values, such as `ItemPriority` and `WorkspacePermission`, have a check constraint
(`AllowOnlyDefinedValues` in `Data/DataContext.cs`), so adding a value to one needs a migration. A request that sets one
must refuse other numbers itself, with `[EnumDataType]`, or the constraint makes it a 500.

SQL can't encrypt, so a migration can't fill an encrypted column. Add such a step to `Startup/MigrateCommand.cs`.

EF tools boot the app briefly to resolve `DataContext`, then abort the host. That is normal — it is not a database connection failure.

## Run and verify

```bash
cd backend
dotnet run
```

Default URLs (from `launchSettings.json`):

- HTTP: `http://localhost:5282`
- HTTPS profile also binds `https://localhost:7136`

Health check:

```bash
curl http://localhost:5282/api/health
```

With `dotnet run` (a Debug build in Development), the API documentation is at `/scalar` and `/openapi/v1.json`. The Docker
image doesn't include it.

## User ids

Accounts are ASP.NET Core Identity users in `AspNetUsers`. Every other table and every API response refers to a user by
`AspNetUsers.Id`, a random uuid.

- Every column with a user id has a foreign key (`Data/DataContext.cs`). Deleting an account also deletes its
  memberships, invite links, notifications, preferences, sign-in data and emails that wait to be sent, and clears its id
  from other people's items, archives, notifications and activity logs. A workspace stops the deletion, so
  `UserQuery.DeleteUserAccountAsync` deletes the account's own workspaces first. Only `AiUsageCounters.ActorUserId` has
  no key: it can also hold a fixed id that stands for all deleted accounts.
- Items refer to the account, not the membership, so someone who leaves a workspace stays on their items as a former
  member.
- If a database already had a workspace whose owner was gone when the keys were added, the workspace is kept,
  PostgreSQL's log has a warning about it, and `FK_Workspaces_AspNetUsers_OwnerId` and
  `FK_Workspaces_WorkspaceAccesses_OwnerId_Id` stay `NOT VALID`. New rows are checked either way.
- Signing in sets the `kunbord_session` cookie (`Startup/AuthSetup.cs`). Every endpoint needs a signed-in user unless it
  is marked `[AllowAnonymous]`. Controllers read the id as `CurrentUserId` (`Guid?`).
- Every write needs the `X-Kunbord-Request` header (`Startup/CsrfSetup.cs`). The frontend's API client sends it.
- The first account to sign up becomes the instance's Owner, and everyone after it a Member
  (`Authorization/InstanceRoles.cs`). What someone may do in a workspace is separate, in `WorkspaceAccesses`. See
  [Roles and permissions](#roles-and-permissions).
- The client gets its own id from `GET /api/auth/session` (`useCurrentUserId()`).
- The session shows the account's email masked (`EmailMask`, such as `v****@example.com`). Only
  `POST /api/auth/reveal-email`, behind the "Show full email" button in the Account settings, returns the whole address,
  and only the caller's own. No response holds another user's email, masked or not.

## Roles and permissions

An account has one role on the whole instance: Owner, Admin or Member, which the app shows as "User". A unique index
allows no more than one. No role opens other people's workspaces.

| | Owner | Admin | Member |
| --- | --- | --- | --- |
| Use AI, create workspaces | Always | If allowed | If allowed |
| Turn AI on or off for everyone | Yes | Yes | No |
| Change what a Member may do | Yes | Yes | No |
| Change what an Admin may do | Yes | No, not even their own | No |
| Make someone Admin, or Member again | Yes | No | No |

- What an account is allowed is in `User.CanUseAi` and `User.CanCreateWorkspaces`. A new account may create workspaces
  but not use AI. AI for everyone is `InstanceSettings.AiEnabled`, a table with one row.
- `Authorization/InstanceRules.cs` decides who may change whom, and `IInstanceAuthorizer` looks an account up. It reads
  the database every time, so a change applies to the account's next request. The endpoints are under `api/instance`.
- The AI permission is about the person who asks, not the workspace's owner. An AI call needs all three: AI on for the
  instance, the caller's permission, and suggestions turned on in the workspace.
- Someone without any workspace still gets a private one on their first visit, also when they may not create workspaces:
  the app needs one to show.
- Changing a column of `AspNetUsers` outside Identity must set a new `ConcurrencyStamp`. Identity saves every column, so
  one that loaded the account earlier would otherwise put the old value back.

## Workspace members

- Everyone in a workspace has one row in `WorkspaceAccesses`, the owner too, also in a private workspace. "Who is in
  this workspace" is therefore only that table.
- `Workspaces.OwnerId` is the only record of who owns a workspace. The owner's own row says `Admin`, and a check
  constraint refuses `Owner` there. `WorkspaceRules.EffectivePermission` compares with `OwnerId` and gives the permission
  that authorization and the API use, so never return or compare the stored one directly.
- The owner's row can't be removed while they own the workspace, and only a member can become the owner: `(OwnerId, Id)`
  refers to that row (`Data/WorkspaceOwnerConstraint.cs`). Create a workspace with `WorkspaceFactory.Create`, which gives
  it that row and its settings.
- What someone chose or was given in one workspace belongs to their row and goes with it when they leave: how often they
  get emails (on the row itself), their board settings (`UserWorkspaceSettings`) and their AI limit
  (`AiTokenAllocations`).
- The member list of a private workspace is empty in the API. A private workspace shows no people.

## Colours and workspace icons

- Boards, categories, profiles and workspaces share one palette. To add a colour, add it to `Models/DefaultColors.cs`, to
  both JSON files in `frontend/src/data/` with the same id, and its name to `ColorName` and the translations. Then add a
  migration, and raise the version in `ColorQuery.ColorsKey`, or Redis keeps the old palette for hours.
- A workspace's icon and colour are both optional. Without a colour it follows the icon's default, which only the
  frontend knows (`frontend/src/lib/workspace/workspaceAppearance.ts`). Without an icon it shows the first letter of its
  name.
- To add an icon, add it to `WorkspaceIcon`, to `WorkspaceIconName` and `WORKSPACE_ICONS` in the frontend, and to the
  translations. Then add a migration for the check constraint.

## Live updates

After a write commits, the endpoint tells the other people in the workspace over SignalR, through
`IWorkspaceRealtimeNotifier`. An event says what changed, never what it changed to: the app refetches it. The browser that
made the change is left out, because it refreshes itself.

Two events cover the boards:

| Event             | Sent with                                | Means                                                        | The app refetches                                                 |
| ----------------- | ---------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------- |
| `BoardChanges`    | `NotifyBoardChangesAsync`                | The items on the listed boards changed                       | Those boards' items, and the item counts of boards and categories |
| `WorkspaceChange` | `NotifyAsync` with the topic `BoardData` | The boards themselves, the categories or the archive changed | The board list, the item counts, the categories and the archive   |

- A write that changes only items sends only `BoardChanges`: adding, editing and moving them, one or many at a time.
- One that changes both sends both: archiving, restoring, clearing a board, and deleting a category or an account.
- `WorkspaceChange` never refetches items. A write that changes an item and sends only that leaves everyone else with the
  old one.
- Name every board with a changed item. For a move that is the board the item left as well as the one it went to. Read them
  inside the transaction, while the items can't move, because someone else may have moved one since it was loaded.

The app's side is `frontend/src/lib/signalr/workspaceHubEvents.ts`, which has a row for every event. A new event needs a
method in `IWorkspaceHubClient` and a row there.

## Code layout

Each feature lives in its own folder under `backend/Controllers/Features/<Feature>/`:

- `<Feature>Endpoints.cs`: the controllers. Routes are pinned with `[Route("api/...")]`, so renaming a class never changes a URL.
- `<Feature>Query.cs`: reads and cache invalidation for the feature. The public methods call a private nested `QueryOnly` class, and most of them cache what it returns (FusionCache). `QueryOnly` is the only code that touches `DataContext`, so moving a feature's reads to Dapper means replacing that class and leaving the public methods alone.
- `<Feature>Util.cs`: static helpers used by more than one of the feature's endpoint files.
- `Services/`: services owned by this feature only.

A service used by several features stays in `backend/Services/`. Shared base controllers (`KunbordController`, `WorkspaceScopedController`) stay in `Controllers/`. `backend/Util` holds only utilities used across features, and `backend/Models` is unchanged.

**Namespaces.** Each top-level folder has one namespace, and its subfolders share it:

| Folder                                                    | Namespace             |
| --------------------------------------------------------- | --------------------- |
| `Controllers/` (base controllers)                         | `backend.Controllers` |
| `Controllers/Features/**`, including each `Services/`     | `backend.Features`    |
| `Services/**`                                             | `backend.Services`    |
| `SignalR/**`                                              | `backend.SignalR`     |
| `Util/`, `Models/`, `Data/`, `Authorization/`, `Startup/`, `Jobs/` | `backend.<Folder>` |

Feature code uses `backend.Features` and not `backend.Controllers.Features.<Feature>`. A namespace named after a feature (`Workspace`, `Board`, `Category`, `Item`, `User`, `Color`) would shadow the model type with the same name for every file in that tree.

**DI.** `Startup/ServiceSetup.cs` registers each feature's query class and services under a comment naming the feature. A new feature adds its own block there.

## Timed jobs

Work that repeats on a schedule runs inside the backend, in `Jobs/TimedJobService.cs`. A job is one call in
`Startup/JobSetup.cs`:

```csharp
// Any registered service, or DataContext itself
builder.Services.NewTimedJob<DataContext>("purge-x", JobInterval.OneDay,
    (db, ct) => db.X.Where(...).ExecuteDeleteAsync(ct));

// In a SerializableTransaction, so it may run more than once: no side effects beyond the database
builder.Services.NewTransactionJob("do-y", JobInterval.OneHour, async (db, ct) => TxOutcome<int>.Ok(...));
```

- A new job runs right after startup, then once per interval. `JobRuns` stores when each job last started, so a restart
  doesn't repeat a run and only one of several backends does it.
- A job that throws is logged. It runs again at its next interval, as does one that a restart cut off. A run is cancelled
  after 10 minutes, so pass `ct` on.
- The name is the job's key in `JobRuns`: a renamed job counts as a new one.

The `purge-*` jobs delete data past its retention period (`Jobs/RetentionPurge.cs`), with the periods from
`Jobs/RetentionOptions.cs`. [Data retention](./docker-compose.md#data-retention) lists the settings. The activity log
follows each workspace's `LogRetentionDays` instead. For a new kind of data, add a method and a job, and a setting if the
period isn't the workspace's choice.

## Emails

What sends emails is shared and lives in `Services/Email/`, set up in `Startup/EmailSetup.cs`. What they say belongs to the
feature: `AuthEmails` and `NotificationEmails` fill in an `EmailContent` for each email, in English and Norwegian.
`EmailLayout` makes the plain text and the HTML from it.

- Endpoints never wait on the mail server. An email that people can ask for again, such as one with a link, goes in
  `EmailOutbox`. That queue is in memory: a restart empties it. An email that fails for a reason that may pass is tried
  five times over about 13 minutes and then dropped; any other failure drops it at once. The others go out while one
  waits for its next attempt.
- An email that nobody can ask for again, such as "your password was changed", goes in the table `PendingEmails`, saved in
  the same transaction as the change (`ChangeAndTellAsync` in `AuthEndpoints`). `PendingEmailDelivery` sends it right
  after the commit, and deletes the row. After a failure it tries again after 30 seconds, then after twice as long each
  time, up to an hour, or a day when the failure won't pass by itself. A restart tries everything at once, and after 7
  days it gives up and logs an error. Every backend also looks once an hour, so with several of them an email isn't left
  behind when the one that saved it stops. The whole email is encrypted with the account's data key. It is stored as JSON,
  so the properties of `EmailMessage` keep their names: after an update, emails that the old version stored are still sent.
- A job that has to know whether the email was sent calls `IEmailSender` itself.
- `EmailFailures.Of` says whether a failure may pass or needs someone to change something. It can't tell a bad address
  from a wrong setting, because servers answer both alike. Nothing outside `Services/Email/` needs to know which provider
  is used.
- An email whose text can be the same twice needs an `Occasion`, or Resend takes the second for a repeat of the first.
- Links start with `PublicUrl.To(configuration, path)`.
- A changed password is reported to the account's address. So is a request to change the email, while a new password still
  stops it (the new security stamp makes the link invalid), and the address is told again once it has changed. Write such a
  notice before the change (`WriteNoticeAsync` in `AuthEndpoints`). It can arrive days later, so it must not say "just now".
- The logo is attached to every email (`kunbord-logo.png`), so an email loads nothing from the internet and works for a
  Kunbord on a home network. The image is `brand-assets/logo-white.svg` on black, 352×96 pixels, shown at half that size.
- To see the emails, start the `dev` profile and send them to Mailpit
  ([docker-compose.yml](../docker-compose.yml) has the settings).

## Notification emails

Each member chooses per shared workspace how often they are emailed about new notifications
(`WorkspaceAccesses.EmailInterval`, off by default). The job `notification-emails` sends them every 15 minutes
(`NotificationEmailJob` in `Controllers/Features/Notifications/Services/`). It only exists when SMTP or Resend is set up, or
in Development, where the emails go to the log.

- A notification is emailed when it is still unread after 30 minutes, so someone who is using Kunbord has time to read or
  dismiss it. Dismissing marks it as read. Opening the bell doesn't.
- `LastNotificationEmailAt` is the newest moment the last email covered, which is 30 minutes before it was sent. The next
  email takes only notifications after it, so none is repeated and none falls between two emails.
- With nothing unread nothing is sent, and the time doesn't move. Once the interval has passed, the next notification is
  therefore emailed as soon as it is 30 minutes old.
- Nobody gets more than one email an hour: workspaces that are due share it, and one that is due sooner waits. Turning
  emails on for a workspace starts that hour too, so it can delay the next email once. Unconfirmed addresses get none.
- The time moves only after the email was sent, so an email the server refused isn't lost: the refusal can be about the
  server's settings or a quota. After three failures of any kind in a row the run stops, and a later run sends the rest.
- An email that failed is tried again at the next run, then after an hour, and then after twice as long each time, up to a
  day. When the failure may pass, such as no connection or a full mailbox, it never waits more than an hour.
  `FailedEmails` and `RetryEmailAt` in `WorkspaceAccesses` keep track. The wait covers all of the person's workspaces,
  and ends when an email is sent, the person changes their address or emails are turned off. Restarting the backend ends it
  for everyone, so a corrected setting works from the next run. An address that is bad then gets one attempt and goes back
  to its long wait.
- The email has the workspace names, the number of notifications and a link to the app. Names of items and people stay
  out of it: they are encrypted in the database, and an email isn't. A name with a web address in it is replaced by "A
  shared workspace", because mail programs would make it a link and anyone who shares a workspace chooses its name. So is
  a name that can't be decrypted, which is logged.
- The job sends directly instead of through `EmailOutbox`, which drops what it can't send. A run is one batch
  (`IEmailSender.StartBatch`), so it connects to an SMTP server and signs in once, not for every email. After 8
  minutes it starts no more emails and logs how many people are left for the next run.
- Only notifications with `Data.WorkspaceId` are emailed, so set it for a new kind.
