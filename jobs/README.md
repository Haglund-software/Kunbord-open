# Kunbord jobs

A small console app for data retention, meant to run on a cron schedule (a cron container, a systemd timer, or your
host's scheduler). Each job calls one `SECURITY DEFINER` Postgres function created by the backend's EF migrations,
prints how many rows it touched, and exits. A non-zero exit code means the run failed.

| Job | Function | Suggested schedule |
|---|---|---|
| `purge-logs` | `public.purge_workspace_logs()`: deletes activity log rows older than each workspace's `LogRetentionDays` (all of them when retention is 0) | `17 3 * * *` |
| `purge-notifications` | `public.purge_notifications()`: deletes notifications 7 days after they were dismissed (`HiddenAt`), and every notification 90 days after `CreatedAt`, read or not | `27 3 * * *` |
| `purge-invites` | `public.purge_workspace_invites()`: deletes invite links 7 days after their `Expiration`, redeemed or not | `37 3 * * *` |
| `purge-ai-usage` | `public.purge_ai_usage_counters()`: deletes rows in `AiUsageCounters` whose `PeriodStart` is before the previous month (UTC), so only this month's and last month's totals exist | `47 3 * * *` |

Run a job with `dotnet Kunbord.Jobs.dll <job>` (the Docker image's entry point), or `dotnet run --project jobs -- <job>`.

## Environment

| Variable | Value |
|---|---|
| `JOBS_DATABASE_URL` | Npgsql connection string for the `kunbord_jobs` role, e.g. `Host=...;Database=kunbord;Username=kunbord_jobs;Password=...;SslMode=VerifyFull`. If your Postgres sits behind a connection pooler, use the direct host |

## The `kunbord_jobs` role

The role may execute the job functions and nothing else (no table privileges): if its password leaks, it can only
delete rows already past their retention period. Create it once, after the backend's migrations have run:

```sql
CREATE ROLE kunbord_jobs LOGIN PASSWORD '<generated>';
GRANT EXECUTE ON FUNCTION public.purge_workspace_logs(int) TO kunbord_jobs;
GRANT EXECUTE ON FUNCTION public.purge_notifications(int) TO kunbord_jobs;
GRANT EXECUTE ON FUNCTION public.purge_workspace_invites(int) TO kunbord_jobs;
GRANT EXECUTE ON FUNCTION public.purge_ai_usage_counters(int) TO kunbord_jobs;
```

Migrations that add a job function grant it to `kunbord_jobs` themselves when the role already exists.

## Run locally

After `dotnet ef database update` in `backend/`. Locally the migration user can call the functions directly:

```bash
JOBS_DATABASE_URL="Host=localhost;Port=5432;Database=kunbord;Username=admin;Password=..." dotnet run --project jobs -- purge-logs
```

Expected output: `purge-logs: 0 rows` (or the number of expired rows).

## Add a job

1. Create a new `SECURITY DEFINER` function with `SET search_path = public, pg_temp` in a backend migration,
   `REVOKE ALL ... FROM PUBLIC`, and `GRANT EXECUTE` it to `kunbord_jobs` (guarded, like
   `backend/Data/WorkspaceLogPurge.cs`).
2. Add an entry to the `jobs` dictionary in `Program.cs`.
3. Add the job to your scheduler, and its `GRANT` to the role setup above.
