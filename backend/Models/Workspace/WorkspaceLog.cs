using System.ComponentModel.DataAnnotations;

namespace backend.Models;

/// <summary>
/// One entry in a shared workspace's activity log. Written in the same transaction as the change it describes.
/// </summary>
public class WorkspaceLog
{
    public Guid Id { get; set; }

    public Guid WorkspaceId { get; set; }

    /// <summary>
    /// User id of whoever made the change. Stays when they leave the workspace.
    /// Null once that account is deleted (the entry stays, anonymous).
    /// </summary>
    public Guid? ActorUserId { get; set; }

    /// <summary>
    /// The user a Member* entry is about (added, removed, permission changed, joined); null for other actions.
    /// A plain column rather than part of the encrypted payload, so the foreign key can null it when the account is
    /// deleted, without re-encrypting rows.
    /// </summary>
    public Guid? SubjectUserId { get; set; }

    public WorkspaceLogAction Action { get; set; }

    public WorkspaceLogEntityType EntityType { get; set; }

    /// <summary>Null for bulk actions.</summary>
    public Guid? EntityId { get; set; }

    /// <summary>JSON snapshot (names, from/to values, counts), encrypted with the workspace data key.</summary>
    public string Payload { get; set; } = string.Empty;

    public DateTime CreatedAt { get; set; }

    public Workspace Workspace { get; set; } = null!;
}
