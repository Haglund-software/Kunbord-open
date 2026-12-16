using System.ComponentModel.DataAnnotations;

namespace backend.Models;

public class WorkspaceInvite
{
    public required Guid Id { get; set; }

    public required Guid OwnerId { get; set; }

    public Guid WorkspaceId { get; set; }

    public WorkspacePermission DefaultPermission { get; set; } = WorkspacePermission.Read;

    [MaxLength(200)]
    public required string Hash { get; set; }

    public required DateTime Expiration { get; set; }

    public DateTime? RedeemedAt { get; set; }

    public Workspace Workspace { get; set; } = null!;
}
