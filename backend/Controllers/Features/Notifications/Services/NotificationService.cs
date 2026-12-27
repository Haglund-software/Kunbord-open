using backend.Data;
using backend.Models;
using backend.SignalR;
using Microsoft.EntityFrameworkCore;
using backend.Services;

namespace backend.Features;

public sealed class NotificationService(
    DataContext context,
    WorkspaceQuery workspaceQuery,
    ICryptoService crypto,
    IWorkspaceRealtimeNotifier realtime,
    ILogger<NotificationService> logger) : INotificationService
{
    public Task CreateAsync(
        Guid recipientUserId,
        NotificationKind kind,
        Guid? actorUserId = null,
        Guid? entityId = null,
        NotificationData? data = null,
        NotificationCategory category = NotificationCategory.Info,
        CancellationToken ct = default) =>
        CreateAsync([recipientUserId], kind, actorUserId, entityId, data, category, ct);

    public async Task CreateAsync(
        IEnumerable<Guid> recipientUserIds,
        NotificationKind kind,
        Guid? actorUserId = null,
        Guid? entityId = null,
        NotificationData? data = null,
        NotificationCategory category = NotificationCategory.Info,
        CancellationToken ct = default)
    {
        var recipients = recipientUserIds
            .Where(id => id != Guid.Empty && id != actorUserId)
            .Distinct()
            .ToList();
        if (recipients.Count == 0) return;

        var added = new List<Notification>(recipients.Count);
        try
        {
            var stored = data is null ? null : await EncryptAsync(data, ct);

            await using var transaction = await context.Database.BeginTransactionAsync(ct);
            // Any of these accounts may just have been deleted. That must not cost the others their notification.
            var accounts = await LockAccountsAsync([.. recipients, actorUserId ?? Guid.Empty], ct);
            recipients.RemoveAll(id => !accounts.Contains(id));
            if (recipients.Count == 0) return;
            var actor = accounts.Contains(actorUserId ?? Guid.Empty) ? actorUserId : null;

            foreach (var recipient in recipients)
            {
                var notification = new Notification
                {
                    OwnerId = recipient,
                    ActorUserId = actor,
                    Kind = kind,
                    Category = category,
                    EntityId = entityId,
                    // One instance per row: EF tracks owned JSON data per owner.
                    Data = stored is null ? null : stored with { },
                };
                context.Notifications.Add(notification);
                added.Add(notification);
            }

            await context.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // The context is shared with the caller: don't leave failed rows for its next SaveChanges.
            foreach (var notification in added)
                context.Entry(notification).State = EntityState.Detached;

            logger.LogWarning(ex, "Failed to create {Kind} notifications for {Count} recipient(s)", kind, recipients.Count);
            return;
        }

        // Notifier is best-effort and not tied to the request's cancellation token.
        await realtime.NotifyNotificationsChangedAsync(recipients);
    }

    /// <summary>
    /// Which of these accounts still exist. The lock, the same one a foreign key takes, keeps them until the transaction
    /// ends.
    /// </summary>
    private Task<HashSet<Guid>> LockAccountsAsync(Guid[] userIds, CancellationToken ct) =>
        context.Database
            .SqlQuery<Guid>(
                $"SELECT \"Id\" AS \"Value\" FROM \"AspNetUsers\" WHERE \"Id\" = ANY({userIds}) FOR KEY SHARE")
            .ToHashSetAsync(ct);

    private async Task<NotificationData> EncryptAsync(NotificationData data, CancellationToken ct)
    {
        var dataKey = data.WorkspaceId is Guid workspaceId
            ? await workspaceQuery.GetWorkspaceDataKeyAsync(workspaceId, ct)
            : null;
        return NotificationDataCrypto.Encrypt(data, dataKey, crypto);
    }
}
