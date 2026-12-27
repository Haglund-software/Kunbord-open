using System.Diagnostics;
using backend.Data;
using backend.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Distributed;

namespace backend.Startup;

/// <summary>
/// Set once the warm-up has opened a database connection. Exposed at <c>/api/health/ready</c>
/// so the platform only routes traffic to a replica that can serve its first request quickly. Timed jobs wait for it too.
/// </summary>
public sealed class StartupReadiness
{
    private readonly TaskCompletionSource _ready = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public bool IsReady => _ready.Task.IsCompleted;

    public void MarkReady() => _ready.TrySetResult();

    public Task WaitUntilReadyAsync(CancellationToken ct) => _ready.Task.WaitAsync(ct);
}

/// <summary>
/// Pays the one-off startup costs in the background instead of on the first user request:
/// building the EF Core model, the first Postgres connection (DNS, TLS, SCRAM and waking a
/// suspended Neon compute) and the first Redis connection. Starts once Kestrel is listening, so it
/// never delays startup itself, and retries until the database answers. Redis is optional, so it is tried once.
/// </summary>
public sealed class StartupWarmupService(
    IServiceScopeFactory scopeFactory,
    IHostApplicationLifetime lifetime,
    StartupReadiness readiness,
    ILogger<StartupWarmupService> logger) : BackgroundService
{
    private static readonly TimeSpan RetryDelay = TimeSpan.FromSeconds(2);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await WaitForApplicationStartedAsync(stoppingToken);
        var stopwatch = Stopwatch.StartNew();

        for (var attempt = 1; !stoppingToken.IsCancellationRequested; attempt++)
        {
            try
            {
                await WarmUpAsync(stoppingToken);

                var missingVersions = await FindDataKeyVersionsWithoutMasterKeyAsync(stoppingToken);
                if (missingVersions.Count > 0)
                {
                    // Not retried, and never marked ready: this replica cannot read that data, so a
                    // failed healthcheck keeps the previous deployment serving instead of it answering 500s.
                    logger.LogCritical(
                        "Stored data keys use master key version(s) {Versions}, but no ENCRYPTION_MASTER_KEY_{{n}} is set "
                        + "for them. This replica stays unready.",
                        string.Join(", ", missingVersions));
                    return;
                }

                await WarmUpRedisAsync(stoppingToken);

                readiness.MarkReady();
                logger.LogInformation("Startup warm-up completed in {ElapsedMs} ms after {Attempts} attempt(s)",
                    stopwatch.ElapsedMilliseconds, attempt);
                return;
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning(ex, "Startup warm-up attempt {Attempt} failed; retrying", attempt);
                await Task.Delay(RetryDelay, stoppingToken);
            }
        }
    }

    private async Task WaitForApplicationStartedAsync(CancellationToken stoppingToken)
    {
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        await using var onStarted = lifetime.ApplicationStarted.Register(() => started.TrySetResult());
        await using var onStopping = stoppingToken.Register(() => started.TrySetCanceled(stoppingToken));
        await started.Task;
    }

    private async Task WarmUpAsync(CancellationToken ct)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        var services = scope.ServiceProvider;

        var db = services.GetRequiredService<DataContext>();
        _ = db.Model;
        await db.Database.OpenConnectionAsync(ct);
        await db.Database.CloseConnectionAsync();
    }

    /// <summary>Connects to Redis when <c>REDIS_URL</c> is set. A failure is only logged: the app works without it.</summary>
    private async Task WarmUpRedisAsync(CancellationToken ct)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        var distributedCache = scope.ServiceProvider.GetService<IDistributedCache>();
        if (distributedCache is null)
            return;

        try
        {
            await distributedCache.GetAsync("kunbord:warmup", ct);
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            logger.LogWarning(ex, "Redis (REDIS_URL) doesn't answer; caching in memory until it does");
        }
    }

    /// <summary>The master key versions that stored data keys were wrapped with but this replica does not have.</summary>
    private async Task<List<byte>> FindDataKeyVersionsWithoutMasterKeyAsync(CancellationToken ct)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<DataContext>();
        var crypto = scope.ServiceProvider.GetRequiredService<ICryptoService>();

        // The first byte of a wrapped data key is its master key version.
        var versions = await db.Workspaces
            .AsNoTracking()
            .Select(w => w.DataKey[0])
            .Union(db.Users.AsNoTracking().Select(u => u.DataKey[0]))
            .ToListAsync(ct);

        return versions.Where(version => !crypto.HasMasterKey(version)).ToList();
    }
}
