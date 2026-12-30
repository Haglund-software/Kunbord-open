using backend.Authorization;
using backend.Models;
using backend.Services;
using backend.SignalR;
using backend.Util;
using Microsoft.AspNetCore.SignalR;
using backend.Features;

namespace backend.SignalR;

// SignalR contracts:
// - WorkspaceHub public methods: client → server (connection lifecycle: join/leave groups).
// - IWorkspaceHubClient: server → client (domain events). REST controllers broadcast through
//   IWorkspaceRealtimeNotifier. Presence is sent from hub methods.

public interface IWorkspaceHubClient
{
    Task UserJoinedWorkspace(Guid workspaceId, string message);

    /// <summary>The boards themselves, the categories or the archive changed. <c>BoardChanges</c> covers the items.</summary>
    Task WorkspaceChange(Guid workspaceId);

    /// <summary>
    /// The items on these boards changed, and with them the item counts: refetch those, and leave the other boards alone.
    /// </summary>
    Task BoardChanges(Guid workspaceId, IReadOnlyList<Guid> boardIds);

    Task WorkspaceUpdated(Guid workspaceId);
    Task UserUpdatedWorkspaceAccess(Guid workspaceId);
    Task WorkspaceInviteChanged(Guid workspaceId);
    Task WorkspaceSettingsChanged(Guid workspaceId);

    /// <summary>AI usage or a member's AI limit changed: refetch the AI usage page and what's left to use.</summary>
    Task WorkspaceAiUsageChanged(Guid workspaceId);
    Task UserProfileChanged(Guid userId);
    Task WorkspacePresence(Guid workspaceId, int connectedUserCount);

    /// <summary>Sent to one user's own connections: their notification inbox changed, refetch it.</summary>
    Task NotificationsChanged();
}

public class WorkspaceHub(
    IWorkspaceAuthorizer workspaceAuthorizer,
    IWorkspaceConnectionRegistry connectionRegistry,
    ILogger<WorkspaceHub> logger) : Hub<IWorkspaceHubClient>
{
    // Hub methods must not take CancellationToken — SignalR cannot bind it from client invokes.
    private CancellationToken ConnectionCt => Context.ConnectionAborted;

    public override async Task OnConnectedAsync()
    {
        if (CurrentUserId is Guid userId)
        {
            logger.LogInformation("SignalR connection {ConnectionId} opened for user {UserId}",
                Context.ConnectionId, userId);
            await Groups.AddToGroupAsync(Context.ConnectionId, UserGroup(userId), ConnectionCt);
            var dropped = connectionRegistry.Register(userId, Context.ConnectionId);
            await BroadcastPresenceAsync(dropped);
        }
        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        // A null exception is a clean close (tab closed, client stopped); otherwise the socket dropped, which
        // sleeping laptops and flaky mobile networks do routinely, so it stays below the warnings sent to OpenObserve.
        logger.LogInformation(exception, "SignalR connection {ConnectionId} {Outcome} for user {UserId}",
            Context.ConnectionId, exception is null ? "closed" : "dropped", CurrentUserId);

        var updates = connectionRegistry.Unregister(Context.ConnectionId);
        await BroadcastPresenceAsync(updates);
        await base.OnDisconnectedAsync(exception);
    }

    public async Task AddToGroup(Guid workspaceId)
    {
        var member = await EnsureWorkspaceAccessAsync(workspaceId, ConnectionCt);
        if (!member.IsShared)
            throw new HubException("Realtime updates are only available for shared workspaces.");

        await Groups.AddToGroupAsync(Context.ConnectionId, WorkspaceGroup(workspaceId), ConnectionCt);
        var countChanged = connectionRegistry.Join(Context.ConnectionId, workspaceId, out var connectedUserCount);

        await Clients.OthersInGroup(WorkspaceGroup(workspaceId))
            .UserJoinedWorkspace(workspaceId, $"{RequireUserId()} joined");

        if (countChanged)
            await Clients.Group(WorkspaceGroup(workspaceId))
                .WorkspacePresence(workspaceId, connectedUserCount);
        else
            await Clients.Caller.WorkspacePresence(workspaceId, connectedUserCount);
    }

    public async Task LeaveWorkspace(Guid workspaceId)
    {
        await Groups.RemoveFromGroupAsync(Context.ConnectionId, WorkspaceGroup(workspaceId), ConnectionCt);
        if (connectionRegistry.Leave(Context.ConnectionId, workspaceId, out var connectedUserCount))
            await Clients.Group(WorkspaceGroup(workspaceId))
                .WorkspacePresence(workspaceId, connectedUserCount);
    }

    private async Task BroadcastPresenceAsync(IReadOnlyList<WorkspacePresenceUpdate> updates)
    {
        foreach (var update in updates)
        {
            await Clients.Group(WorkspaceGroup(update.WorkspaceId))
                .WorkspacePresence(update.WorkspaceId, update.ConnectedUserCount);
        }
    }

    private async Task<WorkspaceMember> EnsureWorkspaceAccessAsync(Guid workspaceId, CancellationToken ct)
    {
        var auth = await workspaceAuthorizer.AuthorizeAsync(
            RequireUserId(), workspaceId, WorkspaceCapability.View, ct);
        if (!auth.Succeeded)
            throw new HubException("Workspace not found or access denied.");
        return auth.Member;
    }

    private Guid? CurrentUserId => CurrentUser.TryGet(Context);

    private Guid RequireUserId() =>
        CurrentUserId ?? throw new HubException("Unauthorized");

    public static string WorkspaceGroup(Guid workspaceId) => $"workspace:{workspaceId}";

    /// <summary>Every connection of one user (all tabs and devices), joined automatically on connect.</summary>
    public static string UserGroup(Guid userId) => $"user:{userId}";
}
