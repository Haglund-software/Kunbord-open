using backend.SignalR;
using backend.Tests.Integration.Auth;
using Xunit;

namespace backend.Tests.SignalR;

public class WorkspaceConnectionRegistryTests
{
    private readonly WorkspaceConnectionRegistry _registry = new();
    private readonly Guid _workspaceId = Guid.NewGuid();

    private static Guid U(string name) => backend.Tests.Integration.Auth.TestUsers.Id(name);

    [Fact]
    public void TwoSockets_SameUser_CountAsOne()
    {
        _registry.Register(U("user-a"), "conn-1");
        _registry.Register(U("user-a"), "conn-2");

        Assert.True(_registry.Join("conn-1", _workspaceId, out var firstCount));
        Assert.Equal(1, firstCount);

        Assert.False(_registry.Join("conn-2", _workspaceId, out var secondCount));
        Assert.Equal(1, secondCount);
        Assert.Equal(1, _registry.GetConnectedUserCount(_workspaceId));
        Assert.Equal(2, _registry.GetConnectionIds(U("user-a"), _workspaceId).Count);
    }

    [Fact]
    public void Leave_OneSocket_KeepsUserPresent()
    {
        _registry.Register(U("user-a"), "conn-1");
        _registry.Register(U("user-a"), "conn-2");
        _registry.Join("conn-1", _workspaceId, out _);
        _registry.Join("conn-2", _workspaceId, out _);

        Assert.False(_registry.Leave("conn-1", _workspaceId, out var count));

        Assert.Equal(1, count);
        Assert.Equal(["conn-2"], _registry.GetConnectionIds(U("user-a"), _workspaceId));
    }

    [Fact]
    public void Unregister_LastSocket_DropsUser()
    {
        _registry.Register(U("user-a"), "conn-1");
        _registry.Register(U("user-b"), "conn-2");
        _registry.Join("conn-1", _workspaceId, out _);
        _registry.Join("conn-2", _workspaceId, out _);

        var updates = _registry.Unregister("conn-1");

        Assert.Equal([new WorkspacePresenceUpdate(_workspaceId, 1)], updates);
        Assert.Empty(_registry.GetConnectionIds(U("user-a"), _workspaceId));
        Assert.Equal(1, _registry.GetConnectedUserCount(_workspaceId));
    }

    [Fact]
    public void DuplicateJoin_DoesNotChangeCount()
    {
        _registry.Register(U("user-a"), "conn-1");
        _registry.Join("conn-1", _workspaceId, out _);

        Assert.False(_registry.Join("conn-1", _workspaceId, out var count));

        Assert.Equal(1, count);
        Assert.Equal(["conn-1"], _registry.GetConnectionIds(U("user-a"), _workspaceId));
    }

    [Fact]
    public void Leave_Revoke_RemovesMembership()
    {
        _registry.Register(U("user-a"), "conn-1");
        _registry.Register(U("user-a"), "conn-2");
        _registry.Join("conn-1", _workspaceId, out _);
        _registry.Join("conn-2", _workspaceId, out _);

        Assert.False(_registry.Leave("conn-1", _workspaceId, out _));
        Assert.True(_registry.Leave("conn-2", _workspaceId, out var count));

        Assert.Equal(0, count);
        Assert.Empty(_registry.GetConnectionIds(U("user-a"), _workspaceId));
        Assert.Equal(0, _registry.GetConnectedUserCount(_workspaceId));
    }

    [Fact]
    public void Register_ReplacesConnection_DropsPreviousWorkspaces()
    {
        var otherWorkspace = Guid.NewGuid();
        _registry.Register(U("user-a"), "conn-1");
        _registry.Join("conn-1", _workspaceId, out _);
        _registry.Join("conn-1", otherWorkspace, out _);

        var dropped = _registry.Register(U("user-b"), "conn-1");

        Assert.Equal(2, dropped.Count);
        Assert.Contains(new WorkspacePresenceUpdate(_workspaceId, 0), dropped);
        Assert.Contains(new WorkspacePresenceUpdate(otherWorkspace, 0), dropped);
        Assert.Empty(_registry.GetConnectionIds(U("user-a"), _workspaceId));
        Assert.Empty(_registry.GetConnectionIds(U("user-a"), otherWorkspace));

        Assert.True(_registry.Join("conn-1", _workspaceId, out var count));
        Assert.Equal(1, count);
        Assert.Equal(["conn-1"], _registry.GetConnectionIds(U("user-b"), _workspaceId));
    }
}
