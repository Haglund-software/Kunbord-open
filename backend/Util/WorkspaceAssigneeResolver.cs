using backend.Data;
using Microsoft.EntityFrameworkCore;

namespace backend.Util;

public static class WorkspaceAssigneeResolver
{
    /// <summary>
    /// Validates an assignee id for a shared workspace. No id (or an empty one) resolves to no assignee;
    /// otherwise the user must hold access to the workspace.
    /// </summary>
    public static async Task<(Guid? UserId, string? Error)> ResolveAsync(
        DataContext context,
        Guid workspaceId,
        Guid? assigneeUserId,
        CancellationToken ct)
    {
        if (assigneeUserId is not Guid userId || userId == Guid.Empty)
            return (null, null);

        var allowed = await context.WorkspaceAccesses
            .AsNoTracking()
            .AnyAsync(wa => wa.WorkspaceId == workspaceId && wa.UserId == userId, ct);

        return allowed
            ? (userId, null)
            : (null, "Assignee is not a collaborator in this workspace.");
    }
}
