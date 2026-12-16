using backend.Data;
using backend.Models;
using Microsoft.EntityFrameworkCore;

namespace backend.Features;

public static class WorkspaceOwnerAccess
{
    public static WorkspaceAccess CreateOwnerRow(Guid ownerId, Guid workspaceId) => new()
    {
        UserId = ownerId,
        WorkspaceId = workspaceId,
        Permission = WorkspacePermission.Owner,
    };

    /// <summary>
    /// Ensures the workspace owner has an Owner access row.
    /// Returns true when a new row was inserted.
    /// </summary>
    public static async Task<bool> EnsureOwnerAccessAsync(
        DataContext context,
        Guid ownerId,
        Guid workspaceId,
        CancellationToken ct = default)
    {
        var exists = await context.WorkspaceAccesses.AnyAsync(
            wa => wa.WorkspaceId == workspaceId
                  && wa.UserId == ownerId
                  && wa.Permission == WorkspacePermission.Owner,
            ct);

        if (exists) return false;

        context.WorkspaceAccesses.Add(CreateOwnerRow(ownerId, workspaceId));

        try
        {
            await context.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateException)
        {
            context.ChangeTracker.Clear();
            return false;
        }
    }
}
