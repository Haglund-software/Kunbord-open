using System.ComponentModel.DataAnnotations;

namespace backend.Models;

// The numbers are stored in the database: never reuse or reorder them.

public enum NotificationCategory : short
{
    Info = 0,
    Warning = 1,
    Error = 2,
    Marketing = 3,
}

public enum NotificationKind : short
{
    None = 0,

    // Items
    ItemAssigned = 10,

    // Collaboration
    PermissionChanged = 20,

    // Workspace
    WorkspaceLoggingEnabled = 40,
    WorkspaceLoggingDisabled = 41,
    WorkspaceLogRetentionChanged = 42,
}

/// <summary>
/// Snapshot the client renders a notification's message from, taken when it is created so the message still
/// reads right after the item or workspace is renamed or deleted. Stored as a single JSONB column on
/// <see cref="Notification"/>; add new nullable properties freely, no migration required.
/// Never put people's names or other personal data here: people are referenced by user id
/// (<see cref="Notification.ActorUserId"/>, the recipient is the owner) and the client resolves names when
/// it shows them, so an account deletion leaves nothing behind in other users' inboxes.
/// </summary>
public record NotificationData
{
    public Guid? WorkspaceId { get; set; }
    public string? WorkspaceName { get; set; }

    public Guid? BoardId { get; set; }
    public string? BoardName { get; set; }

    public string? ItemName { get; set; }

    /// <summary>The value before the change, e.g. the previous permission. Never a person's name.</summary>
    public string? From { get; set; }

    /// <summary>The value after the change, e.g. the new permission. Never a person's name.</summary>
    public string? To { get; set; }
}

/// <summary>
/// One entry in a single user's notification inbox. One row per recipient, written right after the change
/// it describes has committed. Deliberately not tied to a workspace: it survives the workspace being deleted.
/// </summary>
public class Notification
{
    public Guid Id { get; set; }

    /// <summary>User id of the recipient. No FK; rows are deleted with the account.</summary>
    public Guid OwnerId { get; set; }

    /// <summary>
    /// User id of whoever caused it. No FK, so the row survives when they leave.
    /// Null for system notifications and once that account is deleted.
    /// </summary>
    public Guid? ActorUserId { get; set; }

    public NotificationKind Kind { get; set; } = NotificationKind.None;

    public NotificationCategory Category { get; set; } = NotificationCategory.Info;

    /// <summary>The item, workspace or board the notification is about, for deep links. Null when there is none.</summary>
    public Guid? EntityId { get; set; }

    /// <summary>What the client renders the message from (JSONB). Null when the kind needs nothing extra.</summary>
    public NotificationData? Data { get; set; }

    public DateTime CreatedAt { get; set; }

    /// <summary>Null while unread.</summary>
    public DateTime? ReadAt { get; set; }

    /// <summary>Null while visible; set when the user dismisses it.</summary>
    public DateTime? HiddenAt { get; set; }
}
