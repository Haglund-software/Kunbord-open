using backend.Models;

namespace backend.Features;

public static class WorkspaceOwnerAccess
{
    /// <summary>
    /// The owner's row. Add it with every new workspace, in the same transaction: the database refuses a workspace whose
    /// owner isn't a member (<see cref="backend.Data.WorkspaceOwnerConstraint"/>).
    /// </summary>
    public static WorkspaceAccess CreateOwnerRow(Guid ownerId, Guid workspaceId) => new()
    {
        UserId = ownerId,
        WorkspaceId = workspaceId,
        // Owner is never stored (WorkspaceAccess.Permission).
        Permission = WorkspacePermission.Admin,
    };
}
