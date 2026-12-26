using System.Diagnostics;
using backend.Data;
using backend.Startup;
using Microsoft.EntityFrameworkCore;

namespace backend.Jobs;

/// <summary>
/// Runs every registered <see cref="TimedJob"/> on its interval, each in a loop of its own, so a slow or failing job
/// never holds up another.
/// <para>
/// The <c>JobRuns</c> table holds the schedule: a restart does not repeat a run, and with several replicas only the one
/// that claims a run does it. A run that fails, or that a restart cuts off, waits for its next interval. Between runs the
/// service sleeps instead of polling, so a serverless compute can suspend.
/// </para>
/// </summary>
public sealed class TimedJobService(
    IEnumerable<TimedJob> jobs,
    IServiceScopeFactory scopeFactory,
    StartupReadiness readiness,
    ILogger<TimedJobService> logger) : BackgroundService
{
    /// <summary>
    /// A run is cancelled after this long. Below the shortest <see cref="JobInterval"/>, so that a run has ended before
    /// another replica can claim the next one.
    /// </summary>
    public static readonly TimeSpan MaxRunTime = TimeSpan.FromMinutes(10);

    /// <summary>The wait before trying again when the database can't say whether a job is due.</summary>
    private static readonly TimeSpan RetryDelay = TimeSpan.FromMinutes(1);

    /// <summary><see cref="MaxRunTime"/>, except in tests.</summary>
    internal TimeSpan RunLimit { get; init; } = MaxRunTime;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Until then the database may not answer, or this replica may lack a master key a job needs.
        await readiness.WaitUntilReadyAsync(stoppingToken);
        await Task.WhenAll(jobs.Select(job => RepeatAsync(job, stoppingToken)));
    }

    /// <summary>Ends only when the backend stops. An exception from here would shut the whole backend down.</summary>
    private async Task RepeatAsync(TimedJob job, CancellationToken stoppingToken)
    {
        while (true)
        {
            await WaitForNextRunAsync(job, stoppingToken);
            await RunAsync(job, stoppingToken);
        }
    }

    /// <summary>Returns once the job is due and this replica has claimed the run.</summary>
    private async Task WaitForNextRunAsync(TimedJob job, CancellationToken stoppingToken)
    {
        while (true)
        {
            try
            {
                var wait = await TimeUntilDueAsync(job, stoppingToken);
                if (wait > TimeSpan.Zero)
                    await Task.Delay(wait, stoppingToken);

                if (await TryClaimAsync(job, stoppingToken))
                    return;

                // Another replica claimed this run, so wait for the one after it.
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning(
                    ex,
                    "Could not check whether timed job {Job} is due; trying again in {Delay}",
                    job.Name, RetryDelay);
                await Task.Delay(RetryDelay, stoppingToken);
            }
        }
    }

    /// <summary>
    /// Zero or less when the job is due or has never run. Uses the database's clock, which every replica shares.
    /// </summary>
    internal async Task<TimeSpan> TimeUntilDueAsync(TimedJob job, CancellationToken ct)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();

        return await context.Database
            .SqlQuery<TimeSpan>($"""
                SELECT "StartedAt" + {job.Period} - now() AS "Value" FROM "JobRuns" WHERE "Name" = {job.Name}
                """)
            .SingleOrDefaultAsync(ct);
    }

    /// <summary>
    /// Records that the job starts now, if it is due. True for one caller per interval: PostgreSQL locks the row, and
    /// checks the condition again for whoever comes second.
    /// </summary>
    internal async Task<bool> TryClaimAsync(TimedJob job, CancellationToken ct)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();

        var claimedRows = await context.Database.ExecuteSqlAsync($"""
            INSERT INTO "JobRuns" ("Name", "StartedAt") VALUES ({job.Name}, now())
            ON CONFLICT ("Name") DO UPDATE SET "StartedAt" = now()
            WHERE "JobRuns"."StartedAt" <= now() - {job.Period}
            """, ct);
        return claimedRows == 1;
    }

    /// <summary>Runs the job once. Logs its exception instead of throwing it.</summary>
    private async Task RunAsync(TimedJob job, CancellationToken stoppingToken)
    {
        var stopwatch = Stopwatch.StartNew();
        try
        {
            using var limit = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
            limit.CancelAfter(RunLimit);

            await using var scope = scopeFactory.CreateAsyncScope();
            // A job may need far longer than a request's query gets. The pool resets it before the context is reused.
            var context = scope.ServiceProvider.GetRequiredService<DataContext>();
            context.Database.SetCommandTimeout(RunLimit);

            await job.Run(scope.ServiceProvider, limit.Token);
            logger.LogInformation("Timed job {Job} finished in {ElapsedMs} ms", job.Name, stopwatch.ElapsedMilliseconds);
        }
        catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
        {
            logger.LogError(
                ex,
                "Timed job {Job} failed after {ElapsedMs} ms; it runs again when it is next due",
                job.Name, stopwatch.ElapsedMilliseconds);
        }
    }
}
