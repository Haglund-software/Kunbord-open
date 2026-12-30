using Microsoft.AspNetCore.SignalR;

namespace backend.SignalR;

public enum WorkspaceRealtimeTopic
{
    /// <summary>
    /// The boards themselves, the categories or the archive changed. Not for items: see
    /// <see cref="IWorkspaceRealtimeNotifier.NotifyBoardChangesAsync"/>.
    /// </summary>
    BoardData,
    Workspace,
    Access,
    Invites,
    Settings,

    /// <summary>AI usage or a member's AI limit changed in the workspace.</summary>
    AiUsage,
}

// Best-effort peer notifications after mutations commit; intentionally not tied to
// HttpContext.RequestAborted so other clients still refresh if the caller disconnects.

public interface IWorkspaceRealtimeNotifier
{
    Task NotifyAsync(
        Guid workspaceId,
        WorkspaceRealtimeTopic topic,
        string? excludeConnectionId = null);

    /// <summary>
    /// Sends <c>BoardChanges</c> with every board whose items changed: for a move both the board the item left and the one
    /// it went to. Sends nothing when there are none. A change that touches more than items, such as archiving, also sends
    /// <see cref="WorkspaceRealtimeTopic.BoardData"/>.
    /// </summary>
    Task NotifyBoardChangesAsync(
        Guid workspaceId,
        IEnumerable<Guid> boardIds,
        string? excludeConnectionId = null);

    Task NotifyUserProfileChangedAsync(
        Guid userId,
        IReadOnlyList<Guid> workspaceIds,
        string? excludeConnectionId = null);

    Task RemoveUserFromWorkspaceAsync(Guid userId, Guid workspaceId, CancellationToken ct = default);

    /// <summary>Tells each user's own connections to refetch their notifications.</summary>
    Task NotifyNotificationsChangedAsync(
        IEnumerable<Guid> userIds,
        string? excludeConnectionId = null);

    /// <summary>
    /// Sends <c>WorkspaceUpdated</c> for each workspace to each user's own connections (not the workspace group),
    /// so people who just gained or lost access refetch their workspace list even when they are not in the group.
    /// </summary>
    Task NotifyUsersWorkspacesUpdatedAsync(IEnumerable<Guid> userIds, IReadOnlyList<Guid> workspaceIds);
}

public class WorkspaceRealtimeNotifier(
    IHubContext<WorkspaceHub, IWorkspaceHubClient> hubContext,
    IWorkspaceConnectionRegistry connectionRegistry,
    ILogger<WorkspaceRealtimeNotifier> logger) : IWorkspaceRealtimeNotifier
{
    public async Task NotifyAsync(
        Guid workspaceId,
        WorkspaceRealtimeTopic topic,
        string? excludeConnectionId = null)
    {
        try
        {
            var clients = Recipients(workspaceId, excludeConnectionId);
            await SendTopicAsync(clients, workspaceId, topic);
        }
        catch (Exception ex)
        {
            logger.LogWarning(
                ex,
                "Failed to broadcast {Topic} for workspace {WorkspaceId}",
                topic,
                workspaceId);
        }
    }

    public async Task NotifyBoardChangesAsync(
        Guid workspaceId,
        IEnumerable<Guid> boardIds,
        string? excludeConnectionId = null)
    {
        Guid[] changed = [.. boardIds.Distinct()];
        if (changed.Length == 0) return;

        try
        {
            await Recipients(workspaceId, excludeConnectionId).BoardChanges(workspaceId, changed);
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Failed to broadcast BoardChanges for workspace {WorkspaceId}", workspaceId);
        }
    }

    public async Task NotifyUserProfileChangedAsync(
        Guid userId,
        IReadOnlyList<Guid> workspaceIds,
        string? excludeConnectionId = null)
    {
        foreach (var workspaceId in workspaceIds)
        {
            try
            {
                await Recipients(workspaceId, excludeConnectionId).UserProfileChanged(userId);
            }
            catch (Exception ex)
            {
                logger.LogWarning(
                    ex,
                    "Failed to broadcast UserProfileChanged for user {UserId} in workspace {WorkspaceId}",
                    userId,
                    workspaceId);
            }
        }
    }

    public async Task RemoveUserFromWorkspaceAsync(
        Guid userId,
        Guid workspaceId,
        CancellationToken ct = default)
    {
        var group = WorkspaceHub.WorkspaceGroup(workspaceId);
        int? connectedUserCount = null;
        foreach (var connectionId in connectionRegistry.GetConnectionIds(userId, workspaceId))
        {
            try
            {
                await hubContext.Groups.RemoveFromGroupAsync(connectionId, group, ct);
            }
            catch (Exception ex)
            {
                logger.LogWarning(
                    ex,
                    "Failed to remove connection {ConnectionId} from workspace group {WorkspaceId}",
                    connectionId,
                    workspaceId);
            }
            finally
            {
                if (connectionRegistry.Leave(connectionId, workspaceId, out var count))
                    connectedUserCount = count;
            }
        }

        if (connectedUserCount is int countAfterRevoke)
        {
            try
            {
                await hubContext.Clients.Group(group)
                    .WorkspacePresence(workspaceId, countAfterRevoke);
            }
            catch (Exception ex)
            {
                logger.LogWarning(
                    ex,
                    "Failed to broadcast WorkspacePresence for workspace {WorkspaceId}",
                    workspaceId);
            }
        }
    }

    public async Task NotifyNotificationsChangedAsync(
        IEnumerable<Guid> userIds,
        string? excludeConnectionId = null)
    {
        foreach (var userId in userIds.Distinct())
        {
            try
            {
                var group = WorkspaceHub.UserGroup(userId);
                var clients = string.IsNullOrWhiteSpace(excludeConnectionId)
                    ? hubContext.Clients.Group(group)
                    : hubContext.Clients.GroupExcept(group, [excludeConnectionId]);
                await clients.NotificationsChanged();
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Failed to broadcast NotificationsChanged for user {UserId}", userId);
            }
        }
    }

    public async Task NotifyUsersWorkspacesUpdatedAsync(
        IEnumerable<Guid> userIds,
        IReadOnlyList<Guid> workspaceIds)
    {
        foreach (var userId in userIds.Distinct())
        {
            try
            {
                var clients = hubContext.Clients.Group(WorkspaceHub.UserGroup(userId));
                foreach (var workspaceId in workspaceIds)
                    await clients.WorkspaceUpdated(workspaceId);
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Failed to broadcast WorkspaceUpdated for user {UserId}", userId);
            }
        }
    }

    private IWorkspaceHubClient Recipients(Guid workspaceId, string? excludeConnectionId)
    {
        var group = WorkspaceHub.WorkspaceGroup(workspaceId);
        if (!string.IsNullOrWhiteSpace(excludeConnectionId))
            return hubContext.Clients.GroupExcept(group, [excludeConnectionId]);

        return hubContext.Clients.Group(group);
    }

    internal static Task SendTopicAsync(
        IWorkspaceHubClient clients,
        Guid workspaceId,
        WorkspaceRealtimeTopic topic) =>
        topic switch
        {
            WorkspaceRealtimeTopic.BoardData => clients.WorkspaceChange(workspaceId),
            WorkspaceRealtimeTopic.Workspace => clients.WorkspaceUpdated(workspaceId),
            WorkspaceRealtimeTopic.Access => clients.UserUpdatedWorkspaceAccess(workspaceId),
            WorkspaceRealtimeTopic.Invites => clients.WorkspaceInviteChanged(workspaceId),
            WorkspaceRealtimeTopic.Settings => clients.WorkspaceSettingsChanged(workspaceId),
            WorkspaceRealtimeTopic.AiUsage => clients.WorkspaceAiUsageChanged(workspaceId),
            _ => throw new ArgumentOutOfRangeException(nameof(topic), topic, null),
        };
}
