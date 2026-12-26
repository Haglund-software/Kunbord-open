using backend.Data;
using backend.Features;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace backend.Jobs;

/// <summary>
/// Deletes data past its retention period (<see cref="RetentionOptions"/>), across all workspaces and accounts. Each
/// method is a daily job in <see cref="backend.Startup.JobSetup"/> and returns how many rows it deleted.
/// </summary>
public sealed class RetentionPurge(
    DataContext context,
    IOptions<RetentionOptions> options,
    ILogger<RetentionPurge> logger)
{
    private readonly RetentionOptions _retention = options.Value;

    /// <summary>
    /// Activity log entries older than their workspace's own retention. Retention 0 (logging off) puts the cutoff at
    /// this moment, which deletes everything for that workspace.
    /// </summary>
    public Task<int> DeleteLogsAsync(CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        return DeleteAsync(
            context.WorkspaceLogs.Where(l => l.CreatedAt < now.AddDays(-l.Workspace.Settings!.LogRetentionDays)), ct);
    }

    /// <summary>
    /// Notifications that were dismissed or created too long ago. The two conditions use IX_Notifications_HiddenAt and
    /// IX_Notifications_CreatedAt.
    /// </summary>
    public Task<int> DeleteNotificationsAsync(CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var dismissedBefore = now.AddDays(-_retention.DismissedNotificationDays);
        var createdBefore = now.AddDays(-_retention.NotificationDays);
        return DeleteAsync(
            context.Notifications.Where(n => n.HiddenAt < dismissedBefore || n.CreatedAt < createdBefore), ct);
    }

    /// <summary>Invite links that expired too long ago, used or not.</summary>
    public Task<int> DeleteInvitesAsync(CancellationToken ct)
    {
        var expiredBefore = DateTime.UtcNow.AddDays(-_retention.InviteDays);
        return DeleteAsync(context.WorkspaceInvites.Where(i => i.Expiration < expiredBefore), ct);
    }

    /// <summary>
    /// AI usage totals of past months. No index serves <c>PeriodStart</c> alone, but the table only holds one row per
    /// payer, workspace, person and month, so the scan is small.
    /// </summary>
    public Task<int> DeleteAiUsageAsync(CancellationToken ct)
    {
        var oldestKept = AiUsagePeriod.StartOf(DateTime.UtcNow).AddMonths(-_retention.AiUsageMonths);
        return DeleteAsync(context.AiUsageCounters.Where(c => c.PeriodStart < oldestKept), ct);
    }

    private async Task<int> DeleteAsync<TEntity>(IQueryable<TEntity> expired, CancellationToken ct)
    {
        var rows = await expired.ExecuteDeleteAsync(ct);
        logger.LogInformation("Retention purge deleted {Rows} {Entity} rows", rows, typeof(TEntity).Name);
        return rows;
    }
}
