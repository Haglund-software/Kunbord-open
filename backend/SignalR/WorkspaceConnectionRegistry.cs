namespace backend.SignalR;

/// <summary>
/// Tracks which SignalR sockets belong to which user and workspace. Single-process only; use a
/// distributed store when SignalR runs behind multiple API instances or a Redis backplane.
/// </summary>
public interface IWorkspaceConnectionRegistry
{
    /// <summary>
    /// Returns workspaces whose distinct user count changed because this connection id was replaced.
    /// </summary>
    IReadOnlyList<WorkspacePresenceUpdate> Register(Guid userId, string connectionId);

    /// <summary>
    /// Returns true when this socket is the user's first in the workspace.
    /// </summary>
    bool Join(string connectionId, Guid workspaceId, out int connectedUserCount);

    /// <summary>
    /// Returns true when this socket was the user's last in the workspace.
    /// </summary>
    bool Leave(string connectionId, Guid workspaceId, out int connectedUserCount);

    /// <summary>
    /// Returns workspaces whose distinct user count changed because this socket disconnected.
    /// </summary>
    IReadOnlyList<WorkspacePresenceUpdate> Unregister(string connectionId);

    IReadOnlyCollection<string> GetConnectionIds(Guid userId, Guid workspaceId);

    int GetConnectedUserCount(Guid workspaceId);
}

public readonly record struct WorkspacePresenceUpdate(Guid WorkspaceId, int ConnectedUserCount);

public sealed class WorkspaceConnectionRegistry : IWorkspaceConnectionRegistry
{
    private readonly Lock _gate = new();

    // connectionId → user and the workspaces that socket has joined
    private readonly Dictionary<string, Connection> _connections = new();

    // userId → workspaceId → connection ids currently in that workspace
    private readonly Dictionary<Guid, Dictionary<Guid, HashSet<string>>> _byUser = new();

    // workspaceId → userId → connection count in that workspace
    private readonly Dictionary<Guid, Dictionary<Guid, int>> _byWorkspace = new();

    public IReadOnlyList<WorkspacePresenceUpdate> Register(Guid userId, string connectionId)
    {
        lock (_gate)
        {
            var dropped = _connections.ContainsKey(connectionId)
                ? RemoveConnection(connectionId)
                : [];
            _connections[connectionId] = new Connection(userId);
            return dropped;
        }
    }

    public bool Join(string connectionId, Guid workspaceId, out int connectedUserCount)
    {
        lock (_gate)
        {
            if (!_connections.TryGetValue(connectionId, out var connection))
            {
                connectedUserCount = CountUsers(workspaceId);
                return false;
            }

            if (connection.Workspaces.Contains(workspaceId))
            {
                connectedUserCount = CountUsers(workspaceId);
                return false;
            }

            connection.Workspaces.Add(workspaceId);

            if (!_byUser.TryGetValue(connection.UserId, out var workspaces))
            {
                workspaces = new Dictionary<Guid, HashSet<string>>();
                _byUser[connection.UserId] = workspaces;
            }

            if (!workspaces.TryGetValue(workspaceId, out var connectionIds))
            {
                connectionIds = [];
                workspaces[workspaceId] = connectionIds;
            }

            connectionIds.Add(connectionId);

            if (!_byWorkspace.TryGetValue(workspaceId, out var userCounts))
            {
                userCounts = new Dictionary<Guid, int>();
                _byWorkspace[workspaceId] = userCounts;
            }

            userCounts.TryGetValue(connection.UserId, out var sockets);
            userCounts[connection.UserId] = sockets + 1;
            connectedUserCount = userCounts.Count;
            return sockets == 0;
        }
    }

    public bool Leave(string connectionId, Guid workspaceId, out int connectedUserCount)
    {
        lock (_gate)
        {
            if (!_connections.TryGetValue(connectionId, out var connection)
                || !connection.Workspaces.Contains(workspaceId))
            {
                connectedUserCount = CountUsers(workspaceId);
                return false;
            }

            var changed = RemoveMembership(connection, connectionId, workspaceId);
            connectedUserCount = CountUsers(workspaceId);
            return changed;
        }
    }

    public IReadOnlyList<WorkspacePresenceUpdate> Unregister(string connectionId)
    {
        lock (_gate)
            return RemoveConnection(connectionId);
    }

    public IReadOnlyCollection<string> GetConnectionIds(Guid userId, Guid workspaceId)
    {
        lock (_gate)
        {
            if (!_byUser.TryGetValue(userId, out var workspaces)
                || !workspaces.TryGetValue(workspaceId, out var connectionIds))
                return [];

            return connectionIds.ToArray();
        }
    }

    public int GetConnectedUserCount(Guid workspaceId)
    {
        lock (_gate)
            return CountUsers(workspaceId);
    }

    private IReadOnlyList<WorkspacePresenceUpdate> RemoveConnection(string connectionId)
    {
        if (!_connections.Remove(connectionId, out var connection))
            return [];

        if (connection.Workspaces.Count == 0)
            return [];

        var updates = new List<WorkspacePresenceUpdate>();
        foreach (var workspaceId in connection.Workspaces.ToArray())
        {
            if (RemoveMembership(connection, connectionId, workspaceId))
                updates.Add(new WorkspacePresenceUpdate(workspaceId, CountUsers(workspaceId)));
        }

        return updates;
    }

    private bool RemoveMembership(Connection connection, string connectionId, Guid workspaceId)
    {
        connection.Workspaces.Remove(workspaceId);

        if (_byUser.TryGetValue(connection.UserId, out var workspaces)
            && workspaces.TryGetValue(workspaceId, out var connectionIds))
        {
            connectionIds.Remove(connectionId);
            if (connectionIds.Count == 0)
            {
                workspaces.Remove(workspaceId);
                if (workspaces.Count == 0)
                    _byUser.Remove(connection.UserId);
            }
        }

        if (!_byWorkspace.TryGetValue(workspaceId, out var userCounts)
            || !userCounts.TryGetValue(connection.UserId, out var sockets))
            return false;

        if (sockets > 1)
        {
            userCounts[connection.UserId] = sockets - 1;
            return false;
        }

        userCounts.Remove(connection.UserId);
        if (userCounts.Count == 0)
            _byWorkspace.Remove(workspaceId);

        return true;
    }

    private int CountUsers(Guid workspaceId) =>
        _byWorkspace.TryGetValue(workspaceId, out var userCounts) ? userCounts.Count : 0;

    private sealed class Connection(Guid userId)
    {
        public Guid UserId { get; } = userId;

        // workspace ids this socket has joined
        public HashSet<Guid> Workspaces { get; } = [];
    }
}
