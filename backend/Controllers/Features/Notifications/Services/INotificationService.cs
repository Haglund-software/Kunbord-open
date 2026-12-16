using backend.Models;

namespace backend.Features;

public interface INotificationService
{
    /// <summary>
    /// Writes one notification per recipient, then tells their open connections to refetch.
    /// The actor is dropped from the recipients, so people are never notified about their own actions.
    /// Best-effort and meant to be called after the triggering change has committed: a failure is logged
    /// and swallowed, it never fails the caller's request.
    /// <paramref name="data"/> is the snapshot the client renders the message from. It must not hold people's
    /// names: pass user ids (the actor via <paramref name="actorUserId"/>) and let the client resolve names, so
    /// deleting an account leaves nothing behind. See <see cref="NotificationData"/>.
    /// Pass names in plain text with <see cref="NotificationData.WorkspaceId"/> set: they are encrypted with
    /// that workspace's data key before they are stored, and dropped when there is no workspace to encrypt with.
    /// </summary>
    Task CreateAsync(
        IEnumerable<Guid> recipientUserIds,
        NotificationKind kind,
        Guid? actorUserId = null,
        Guid? entityId = null,
        NotificationData? data = null,
        NotificationCategory category = NotificationCategory.Info,
        CancellationToken ct = default);

    /// <summary>Single-recipient shorthand for <see cref="CreateAsync(IEnumerable{Guid}, NotificationKind, Guid?, Guid?, NotificationData?, NotificationCategory, CancellationToken)"/>.</summary>
    Task CreateAsync(
        Guid recipientUserId,
        NotificationKind kind,
        Guid? actorUserId = null,
        Guid? entityId = null,
        NotificationData? data = null,
        NotificationCategory category = NotificationCategory.Info,
        CancellationToken ct = default);
}
