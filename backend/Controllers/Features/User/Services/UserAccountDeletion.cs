using backend.Authorization;
using backend.Data;
using backend.SignalR;
using Microsoft.EntityFrameworkCore;

namespace backend.Features;

/// <summary>
/// Deletes a user's account when they ask for it in the app: every workspace they own (for its members too), their
/// access to other people's workspaces, their profile, and the account itself.
/// </summary>
public sealed class UserAccountDeletion(
    DataContext context,
    UserQuery userQuery,
    WorkspaceQuery workspaceQuery,
    CategoryQuery categoryQuery,
    BoardQuery boardQuery,
    ArchiveQuery archiveQuery,
    IWorkspaceRealtimeNotifier realtime,
    ILogger<UserAccountDeletion> logger)
{
    /// <summary>
    /// The Owner cannot leave other accounts without one. They must hand the role over first (not built yet), or be
    /// the last account.
    /// </summary>
    public async Task<bool> MustTransferOwnershipFirstAsync(Guid userId, CancellationToken ct = default) =>
        await context.UserRoles.AnyAsync(r => r.UserId == userId && r.RoleId == InstanceRoles.OwnerId, ct)
        && await context.Users.AnyAsync(u => u.Id != userId, ct);

    public async Task DeleteAsync(Guid userId, CancellationToken ct = default)
    {
        // One transaction: on failure nothing is deleted and the request fails, so the user can try again.
        var deleted = await userQuery.DeleteUserAccountAsync(userId, ct);

        // The data is gone from here on. A client that disconnects must not stop the rest halfway.
        try
        {
            await InvalidateCachesAsync(userId, deleted);
            await NotifyAsync(userId, deleted);
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Cache/realtime cleanup after deleting account {UserId} failed", userId);
        }
    }

    private async Task InvalidateCachesAsync(Guid userId, DeletedUserAccountResult deleted)
    {
        var ct = CancellationToken.None;
        foreach (var workspaceId in deleted.OwnedWorkspaceIds)
        {
            await workspaceQuery.InvalidateWorkspaceDataKeyAsync(workspaceId, ct);
            await categoryQuery.InvalidateCategoriesAsync(workspaceId, ct);
            await boardQuery.InvalidateBoardDetailsAsync(workspaceId, ct);
            await archiveQuery.InvalidateArchivedItemsAsync(workspaceId, ct);
            await workspaceQuery.InvalidateWorkspaceSettingsAsync(workspaceId, ct);
            await workspaceQuery.InvalidateWorkspaceAccessAsync(workspaceId, ct);
            await workspaceQuery.InvalidateWorkspaceInvitesAsync(workspaceId, ct);
        }

        foreach (var workspaceId in deleted.OtherWorkspaceIds)
        {
            await boardQuery.InvalidateBoardDetailsAsync(workspaceId, ct);
            await archiveQuery.InvalidateArchivedItemsAsync(workspaceId, ct);
            await workspaceQuery.InvalidateWorkspaceAccessAsync(workspaceId, ct);
            await workspaceQuery.InvalidateWorkspaceInvitesAsync(workspaceId, ct);
            // Member counts in the remaining members' workspace lists.
            await workspaceQuery.InvalidateWorkspaceListsForMembersAsync(workspaceId, ct);
        }

        await workspaceQuery.InvalidateWorkspacesAsync(userId, ct);
        await userQuery.InvalidateUserPreferencesAsync(userId, ct);
        await userQuery.InvalidateUserInfoAsync(userId, ct);
        await workspaceQuery.InvalidateCanViewUserInfoAsync(userId, ct);
        foreach (var collaboratorId in deleted.OwnedWorkspaceMembers.Select(m => m.UserId).Distinct())
        {
            await workspaceQuery.InvalidateWorkspacesAsync(collaboratorId, ct);
            await workspaceQuery.InvalidateCanViewUserInfoAsync(collaboratorId, ct);
        }
    }

    /// <summary>
    /// Connected members refetch: deleted workspaces disappear from their list, and other workspaces
    /// drop the user from members, invites and assignments. Open connections leave the groups.
    /// </summary>
    private async Task NotifyAsync(Guid userId, DeletedUserAccountResult deleted)
    {
        foreach (var workspaceId in deleted.OwnedWorkspaceIds)
            await realtime.NotifyAsync(workspaceId, WorkspaceRealtimeTopic.Workspace);
        foreach (var member in deleted.OwnedWorkspaceMembers)
            await realtime.RemoveUserFromWorkspaceAsync(member.UserId, member.WorkspaceId);

        foreach (var workspaceId in deleted.OtherWorkspaceIds)
        {
            await realtime.RemoveUserFromWorkspaceAsync(userId, workspaceId);
            await realtime.NotifyAsync(workspaceId, WorkspaceRealtimeTopic.Access);
            await realtime.NotifyAsync(workspaceId, WorkspaceRealtimeTopic.Invites);
            await realtime.NotifyAsync(workspaceId, WorkspaceRealtimeTopic.BoardData);
            await realtime.NotifyBoardChangesAsync(
                workspaceId, deleted.AssignedBoards.Where(b => b.WorkspaceId == workspaceId).Select(b => b.BoardId));
        }
    }
}
