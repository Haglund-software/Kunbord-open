using backend.Data;
using backend.Jobs;
using backend.Models;
using backend.Startup;
using backend.Tests.Integration.Fixtures;
using backend.Util;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace backend.Tests.Integration.Infrastructure;

/// <summary>The timed jobs against a real database: who gets a run, when, and what a failing job may break.</summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class TimedJobServiceTests(PostgresIntegrationFixture fixture)
{
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(30);

    /// <summary>Unique per test: they all share one database.</summary>
    private readonly string _name = $"job_{Guid.NewGuid():N}";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task OfManyReplicas_OneClaimsEachRun()
    {
        var job = HourlyJob((_, _) => Task.CompletedTask);
        using var service = Service([job]);
        Assert.Equal(TimeSpan.Zero, await service.TimeUntilDueAsync(job, Ct));

        Assert.Equal(1, await ClaimInParallelAsync(service, job));
        Assert.InRange(await service.TimeUntilDueAsync(job, Ct), TimeSpan.FromMinutes(59), TimeSpan.FromMinutes(60));
        Assert.False(await service.TryClaimAsync(job, Ct));

        await SetLastStartAsync(TimeSpan.FromMinutes(61));
        Assert.True(await service.TimeUntilDueAsync(job, Ct) < TimeSpan.Zero);
        Assert.Equal(1, await ClaimInParallelAsync(service, job));
    }

    [Fact]
    public async Task ADueJob_Runs_WithALongerDatabaseTimeout_AndARestartDoesNotRepeatIt()
    {
        var runs = 0;
        var timeout = new TaskCompletionSource<int?>();
        var job = HourlyJob((db, _) =>
        {
            runs++;
            timeout.TrySetResult(db.Database.GetCommandTimeout());
            return Task.CompletedTask;
        });

        using (var service = Service([job]))
        {
            await service.StartAsync(Ct);
            Assert.Equal((int)TimedJobService.MaxRunTime.TotalSeconds, await timeout.Task.WaitAsync(Patience, Ct));
            await service.StopAsync(Ct);
        }

        // The second job is new, so it runs at once. By the time it is done, the first one has had its chance too.
        var otherJobRan = new TaskCompletionSource();
        var otherJob = HourlyJob(async (_, ct) =>
        {
            await Task.Delay(200, ct);
            otherJobRan.TrySetResult();
        }, "_other");
        using var restarted = Service([job, otherJob]);
        await restarted.StartAsync(Ct);
        await otherJobRan.Task.WaitAsync(Patience, Ct);
        await restarted.StopAsync(Ct);

        Assert.Equal(1, runs);
    }

    [Fact]
    public async Task AJobThatFailsOrRunsTooLong_StopsNeitherTheOthersNorTheService()
    {
        var timedOut = new TaskCompletionSource();
        var healthyJobRan = new TaskCompletionSource();
        var throwing = HourlyJob((_, _) => throw new InvalidOperationException("Broken job"), "_throws");
        var hanging = HourlyJob(async (_, ct) =>
        {
            await using var onCancelled = ct.Register(() => timedOut.TrySetResult());
            await Task.Delay(Timeout.InfiniteTimeSpan, ct);
        }, "_hangs");
        var healthy = HourlyJob(async (_, _) =>
        {
            await timedOut.Task;
            healthyJobRan.TrySetResult();
        });
        using var service = Service([throwing, hanging, healthy], runLimit: TimeSpan.FromMilliseconds(200));

        await service.StartAsync(Ct);
        await healthyJobRan.Task.WaitAsync(Patience, Ct);
        Assert.False(service.ExecuteTask!.IsCompleted);
        await service.StopAsync(Ct);

        // Faulted if any loop had let its job's exception out, which would shut down the backend.
        Assert.True(service.ExecuteTask.IsCanceled);
    }

    [Fact]
    public async Task NoJobRuns_BeforeTheReplicaIsReady()
    {
        var ran = new TaskCompletionSource();
        var job = HourlyJob((_, _) =>
        {
            ran.TrySetResult();
            return Task.CompletedTask;
        });
        var readiness = new StartupReadiness();
        using var service = Service([job], readiness);

        await service.StartAsync(Ct);
        await Task.Delay(300, Ct);
        Assert.False(ran.Task.IsCompleted);

        readiness.MarkReady();
        await ran.Task.WaitAsync(Patience, Ct);
        await service.StopAsync(Ct);
    }

    [Fact]
    public async Task ATransactionJob_CommitsOnOk_AndRollsBackOnFail()
    {
        var committed = HourlyTransactionJob(async (db, ct) =>
        {
            db.JobRuns.Add(new JobRun { Name = $"{_name}_ok", StartedAt = DateTime.UtcNow });
            return TxOutcome<int>.Ok(await db.SaveChangesAsync(ct));
        });
        var rolledBack = HourlyTransactionJob(async (db, ct) =>
        {
            db.JobRuns.Add(new JobRun { Name = $"{_name}_fail", StartedAt = DateTime.UtcNow });
            await db.SaveChangesAsync(ct);
            return TxOutcome<int>.Fail(new ConflictObjectResult("Not now"));
        });

        await RunOnceAsync(committed);
        var failure = await Assert.ThrowsAsync<InvalidOperationException>(() => RunOnceAsync(rolledBack));

        Assert.Contains("Not now", failure.Message);
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var savedNames = await scope.ServiceProvider.GetRequiredService<DataContext>().JobRuns
            .Where(r => r.Name.StartsWith(_name))
            .Select(r => r.Name)
            .ToListAsync(Ct);
        Assert.Equal([$"{_name}_ok"], savedNames);
    }

    [Fact]
    public async Task ATransactionJob_IsRetried_AndFailsWhenEveryAttemptIsAborted()
    {
        var attempts = 0;
        var job = HourlyTransactionJob(async (db, ct) =>
        {
            attempts++;
            await db.Database.ExecuteSqlAsync(
                $"DO $$ BEGIN RAISE EXCEPTION 'conflict' USING ERRCODE = '40001'; END $$", ct);
            return TxOutcome<int>.Ok(0);
        });

        await Assert.ThrowsAsync<InvalidOperationException>(() => RunOnceAsync(job));

        Assert.Equal(SerializableTransaction.MaxAttempts, attempts);
    }

    /// <param name="run">The job's work.</param>
    /// <param name="suffix">Tells the jobs of one test apart.</param>
    private TimedJob HourlyJob(Func<DataContext, CancellationToken, Task> run, string suffix = "") =>
        Registered(services => services.NewTimedJob(_name + suffix, JobInterval.OneHour, run));

    private TimedJob HourlyTransactionJob(Func<DataContext, CancellationToken, Task<TxOutcome<int>>> work) =>
        Registered(services => services.NewTransactionJob(_name, JobInterval.OneHour, work));

    /// <summary>The job that <paramref name="register"/> adds, registered the way JobSetup does it.</summary>
    private static TimedJob Registered(Action<IServiceCollection> register)
    {
        var services = new ServiceCollection();
        register(services);
        using var provider = services.BuildServiceProvider();
        return provider.GetRequiredService<TimedJob>();
    }

    /// <summary>The service on a replica that is ready, unless <paramref name="readiness"/> says otherwise.</summary>
    private TimedJobService Service(TimedJob[] jobs, StartupReadiness? readiness = null, TimeSpan? runLimit = null)
    {
        if (readiness is null)
        {
            readiness = new StartupReadiness();
            readiness.MarkReady();
        }

        var scopeFactory = fixture.Factory.Services.GetRequiredService<IServiceScopeFactory>();
        return new TimedJobService(jobs, scopeFactory, readiness, NullLogger<TimedJobService>.Instance)
        {
            RunLimit = runLimit ?? TimedJobService.MaxRunTime,
        };
    }

    private async Task RunOnceAsync(TimedJob job)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        await job.Run(scope.ServiceProvider, Ct);
    }

    /// <summary>How many of ten claims at the same moment succeed.</summary>
    private static async Task<int> ClaimInParallelAsync(TimedJobService service, TimedJob job)
    {
        var claims = await Task.WhenAll(Enumerable.Range(0, 10).Select(_ => service.TryClaimAsync(job, Ct)));
        return claims.Count(claimed => claimed);
    }

    private async Task SetLastStartAsync(TimeSpan ago)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<DataContext>().JobRuns
            .Where(r => r.Name == _name)
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.StartedAt, DateTime.UtcNow - ago), Ct);
    }
}
