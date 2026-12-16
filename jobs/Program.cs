// Usage: dotnet Kunbord.Jobs.dll <job>
// Each job calls one SECURITY DEFINER function created by the backend's EF migrations. The process exits when
// the job is done, which is what a Railway cron service expects.
using Npgsql;

var jobs = new Dictionary<string, string>
{
    // Deletes log rows older than each workspace's retention (backend/Data/WorkspaceLogPurge.cs).
    ["purge-logs"] = "SELECT public.purge_workspace_logs()",
    // Deletes notifications 7 days after dismissal and all of them after 90 days (backend/Data/NotificationPurge.cs).
    ["purge-notifications"] = "SELECT public.purge_notifications()",
    // Deletes invite links 7 days after they expire, used or not (backend/Data/WorkspaceInvitePurge.cs).
    ["purge-invites"] = "SELECT public.purge_workspace_invites()",
    // Deletes monthly AI usage totals older than the previous month (backend/Data/AiUsageCounterPurge.cs).
    ["purge-ai-usage"] = "SELECT public.purge_ai_usage_counters()",
};

var job = args.FirstOrDefault();
if (job is null || !jobs.TryGetValue(job, out var sql))
{
    Console.Error.WriteLine($"Unknown job '{job}'. Usage: dotnet Kunbord.Jobs.dll <{string.Join("|", jobs.Keys)}>");
    return 2;
}

var connStr = Environment.GetEnvironmentVariable("JOBS_DATABASE_URL");
if (string.IsNullOrWhiteSpace(connStr))
{
    Console.Error.WriteLine("JOBS_DATABASE_URL is not set.");
    return 2;
}

try
{
    // Neon may have scaled to zero; give the compute time to wake up.
    var csb = new NpgsqlConnectionStringBuilder(connStr)
    {
        Timeout = 30,
        CommandTimeout = 300,
        ApplicationName = "kunbord-jobs",
    };
    await using var ds = NpgsqlDataSource.Create(csb.ConnectionString);
    await using var cmd = ds.CreateCommand(sql);
    var affected = await cmd.ExecuteScalarAsync();

    Console.WriteLine($"{job}: {affected} rows");
    return 0;
}
catch (Exception ex)
{
    Console.Error.WriteLine($"{job} failed: {ex}");
    return 1; // Non-zero → Railway marks the run as failed
}
