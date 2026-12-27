using backend.Data;
using backend.Models;
using Microsoft.EntityFrameworkCore;

namespace backend.Features;

/// <summary>
/// What <see cref="IWorkspacePublicityService.ChangeAsync"/> did. Closed, so a <c>switch</c> over it must handle
/// every case, and only <see cref="Changed"/> carries data.
/// </summary>
public closed record class PublicityChange
{
    public sealed record class NotFound : PublicityChange;

    /// <summary>The workspace changed between the read and the guarded update.</summary>
    public sealed record class Conflict : PublicityChange;

    /// <summary>Shared to private was refused because collaborators still have access.</summary>
    public sealed record class HasMembers : PublicityChange;

    /// <summary>The workspace already had the requested publicity.</summary>
    public sealed record class Unchanged : PublicityChange;

    /// <param name="Publicity">The new publicity.</param>
    public sealed record class Changed(WorkspacePublicity Publicity) : PublicityChange
    {
        public bool BecamePrivate => Publicity == WorkspacePublicity.Private;
    }
}

public interface IWorkspacePublicityService
{
    /// <summary>
    /// Switches an owned workspace between private and shared. Shared to private is refused with
    /// <see cref="PublicityChange.HasMembers"/> while collaborators have access, and otherwise also turns
    /// the activity log off (<c>LogRetentionDays = 0</c>). Database work only;
    /// callers run cache invalidation and realtime notifications after this returns.
    /// </summary>
    Task<PublicityChange> ChangeAsync(
        Guid workspaceId,
        Guid ownerId,
        WorkspacePublicity target,
        CancellationToken ct = default);
}

public class WorkspacePublicityService(DataContext context) : IWorkspacePublicityService
{
    /// <summary>
    /// A shared workspace with collaborators cannot go straight back to private. The owner removes the
    /// collaborators first (or deletes the workspace), so nobody loses access as a side effect of a toggle.
    /// </summary>
    public const string WorkspaceHasMembersCode = "workspace_has_members";

    public static bool TryResolvePublicityPatch(
        WorkspacePublicity currentPublicity,
        WorkspacePublicity? requestedPublicity,
        out WorkspacePublicity resolvedPublicity,
        out string? error)
    {
        resolvedPublicity = requestedPublicity ?? currentPublicity;

        if (!Enum.IsDefined(resolvedPublicity))
        {
            error = "Workspace publicity is invalid.";
            return false;
        }

        error = null;
        return true;
    }

    public async Task<PublicityChange> ChangeAsync(
        Guid workspaceId,
        Guid ownerId,
        WorkspacePublicity target,
        CancellationToken ct = default)
    {
        var current = await context.Workspaces
            .AsNoTracking()
            .Where(w => w.Id == workspaceId && w.OwnerId == ownerId)
            .Select(w => (WorkspacePublicity?)w.Publicity)
            .FirstOrDefaultAsync(ct);

        if (current == null)
            return new PublicityChange.NotFound();
        if (current == target)
            return new PublicityChange.Unchanged();

        await using var transaction = await context.Database.BeginTransactionAsync(ct);

        // Guarded update: locks the row and doubles as the optimistic concurrency check.
        var now = DateTime.UtcNow;
        var affected = await context.Workspaces
            .Where(w => w.Id == workspaceId && w.OwnerId == ownerId && w.Publicity == current)
            .ExecuteUpdateAsync(s => s
                .SetProperty(w => w.Publicity, target)
                .SetProperty(w => w.UpdatedAt, now), ct);

        if (affected == 0)
        {
            await transaction.RollbackAsync(ct);
            return new PublicityChange.Conflict();
        }

        if (target == WorkspacePublicity.Private)
        {
            // Checked after the guarded update, which holds the row lock: a join that is still running has committed by
            // now, and a new one waits for this transaction (WorkspaceInviteEndpoints.JoinWorkspace).
            var hasMembers = await context.WorkspaceAccesses
                .AnyAsync(wa => wa.WorkspaceId == workspaceId && wa.UserId != ownerId, ct);
            if (hasMembers)
            {
                await transaction.RollbackAsync(ct);
                return new PublicityChange.HasMembers();
            }

            // A private workspace has no notification emails. Sharing it again starts with them off.
            await context.WorkspaceAccesses
                .Where(wa => wa.WorkspaceId == workspaceId && wa.UserId == ownerId)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(wa => wa.EmailInterval, EmailNotificationInterval.Off)
                    .SetProperty(wa => wa.LastNotificationEmailAt, (DateTime?)null), ct);

            await context.WorkspaceInvites
                .Where(i => i.WorkspaceId == workspaceId)
                .ExecuteDeleteAsync(ct);

            await context.Items
                .Where(i => i.Board.WorkspaceId == workspaceId && i.AssigneeUserId != null)
                .ExecuteUpdateAsync(s => s.SetProperty(i => i.AssigneeUserId, (Guid?)null), ct);

            // Private workspaces don't log. Turning logging off lets the next purge delete the shared-era log.
            await context.WorkspaceSettings
                .Where(s => s.WorkspaceId == workspaceId && s.LogRetentionDays != 0)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(x => x.LogRetentionDays, (short)0)
                    .SetProperty(x => x.UpdatedAt, now), ct);
        }
        else
        {
            // Up to 0.2.0, someone could join at the moment the workspace was made private and keep a row there. It gave
            // them nothing while the workspace was private, and must not let them in now.
            await context.WorkspaceAccesses
                .Where(wa => wa.WorkspaceId == workspaceId && wa.UserId != ownerId)
                .ExecuteDeleteAsync(ct);
        }

        await transaction.CommitAsync(ct);
        return new PublicityChange.Changed(target);
    }
}
