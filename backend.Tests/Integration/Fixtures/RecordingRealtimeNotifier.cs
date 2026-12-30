using System.Collections.Concurrent;
using backend.SignalR;

namespace backend.Tests.Integration.Fixtures;

/// <summary>What the app told people in a workspace: a topic, or the boards whose items changed.</summary>
public sealed record SentRealtimeEvent(WorkspaceRealtimeTopic? Topic, IReadOnlyList<Guid>? BoardIds);

/// <summary>The events sent so far, by workspace (unique per test), for tests to inspect.</summary>
public sealed class SentRealtimeEvents
{
    private readonly ConcurrentDictionary<Guid, ConcurrentQueue<SentRealtimeEvent>> _byWorkspace = new();

    public IReadOnlyList<SentRealtimeEvent> For(Guid workspaceId) =>
        _byWorkspace.TryGetValue(workspaceId, out var events) ? [.. events] : [];

    internal void Add(Guid workspaceId, SentRealtimeEvent sent) =>
        _byWorkspace.GetOrAdd(workspaceId, _ => new()).Enqueue(sent);
}

/// <summary>Records the workspace events and passes everything on to the real notifier.</summary>
internal sealed class RecordingRealtimeNotifier(WorkspaceRealtimeNotifier inner, SentRealtimeEvents sent)
    : IWorkspaceRealtimeNotifier
{
    public Task NotifyAsync(Guid workspaceId, WorkspaceRealtimeTopic topic, string? excludeConnectionId = null)
    {
        sent.Add(workspaceId, new SentRealtimeEvent(topic, null));
        return inner.NotifyAsync(workspaceId, topic, excludeConnectionId);
    }

    public Task NotifyBoardChangesAsync(
        Guid workspaceId, IEnumerable<Guid> boardIds, string? excludeConnectionId = null)
    {
        Guid[] ids = [.. boardIds];
        sent.Add(workspaceId, new SentRealtimeEvent(null, ids));
        return inner.NotifyBoardChangesAsync(workspaceId, ids, excludeConnectionId);
    }

    public Task NotifyUserProfileChangedAsync(
        Guid userId, IReadOnlyList<Guid> workspaceIds, string? excludeConnectionId = null) =>
        inner.NotifyUserProfileChangedAsync(userId, workspaceIds, excludeConnectionId);

    public Task RemoveUserFromWorkspaceAsync(Guid userId, Guid workspaceId, CancellationToken ct = default) =>
        inner.RemoveUserFromWorkspaceAsync(userId, workspaceId, ct);

    public Task NotifyNotificationsChangedAsync(IEnumerable<Guid> userIds, string? excludeConnectionId = null) =>
        inner.NotifyNotificationsChangedAsync(userIds, excludeConnectionId);

    public Task NotifyUsersWorkspacesUpdatedAsync(IEnumerable<Guid> userIds, IReadOnlyList<Guid> workspaceIds) =>
        inner.NotifyUsersWorkspacesUpdatedAsync(userIds, workspaceIds);
}
