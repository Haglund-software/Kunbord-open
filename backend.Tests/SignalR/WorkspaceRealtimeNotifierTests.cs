using backend.SignalR;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace backend.Tests.SignalR;

public class WorkspaceRealtimeNotifierTests
{
    private readonly Guid _workspaceId = Guid.NewGuid();

    [Theory]
    [InlineData(WorkspaceRealtimeTopic.BoardData, nameof(RecordingHubClient.WorkspaceChange))]
    [InlineData(WorkspaceRealtimeTopic.Workspace, nameof(RecordingHubClient.WorkspaceUpdated))]
    [InlineData(WorkspaceRealtimeTopic.Access, nameof(RecordingHubClient.UserUpdatedWorkspaceAccess))]
    [InlineData(WorkspaceRealtimeTopic.Invites, nameof(RecordingHubClient.WorkspaceInviteChanged))]
    [InlineData(WorkspaceRealtimeTopic.Settings, nameof(RecordingHubClient.WorkspaceSettingsChanged))]
    [InlineData(WorkspaceRealtimeTopic.AiUsage, nameof(RecordingHubClient.WorkspaceAiUsageChanged))]
    public async Task SendTopicAsync_maps_topic_to_hub_method(
        WorkspaceRealtimeTopic topic,
        string expectedMethod)
    {
        var client = new RecordingHubClient();

        await WorkspaceRealtimeNotifier.SendTopicAsync(client, _workspaceId, topic);

        Assert.Equal(expectedMethod, client.LastMethod);
        Assert.Equal(_workspaceId, client.LastWorkspaceId);
    }

    [Fact]
    public async Task NotifyBoardChangesAsync_sends_each_board_once_to_the_workspace()
    {
        var hub = new RecordingHub();
        var (first, second) = (Guid.NewGuid(), Guid.NewGuid());

        await Notifier(hub).NotifyBoardChangesAsync(_workspaceId, [first, second, first]);

        Assert.Equal(nameof(RecordingHubClient.BoardChanges), hub.Client.LastMethod);
        Assert.Equal(_workspaceId, hub.Client.LastWorkspaceId);
        Assert.Equal([first, second], hub.Client.LastBoardIds!);
        Assert.Equal(WorkspaceHub.WorkspaceGroup(_workspaceId), hub.LastGroup);
        Assert.Empty(hub.LastExcluded);
    }

    [Fact]
    public async Task NotifyBoardChangesAsync_leaves_out_the_excluded_connection()
    {
        var hub = new RecordingHub();

        await Notifier(hub).NotifyBoardChangesAsync(_workspaceId, [Guid.NewGuid()], "connection");

        Assert.Equal(WorkspaceHub.WorkspaceGroup(_workspaceId), hub.LastGroup);
        Assert.Equal(["connection"], hub.LastExcluded);
    }

    [Fact]
    public async Task NotifyBoardChangesAsync_sends_nothing_without_boards()
    {
        var hub = new RecordingHub();

        await Notifier(hub).NotifyBoardChangesAsync(_workspaceId, []);

        Assert.Null(hub.Client.LastMethod);
    }

    [Fact]
    public async Task NotifyBoardChangesAsync_never_fails_the_request()
    {
        var hub = new RecordingHub { Client = { Throws = true } };

        await Notifier(hub).NotifyBoardChangesAsync(_workspaceId, [Guid.NewGuid()]);

        Assert.Equal(nameof(RecordingHubClient.BoardChanges), hub.Client.LastMethod);
    }

    private static WorkspaceRealtimeNotifier Notifier(RecordingHub hub) =>
        new(hub, new WorkspaceConnectionRegistry(), NullLogger<WorkspaceRealtimeNotifier>.Instance);

    /// <summary>A hub whose groups all lead to one <see cref="RecordingHubClient"/>.</summary>
    private sealed class RecordingHub
        : IHubContext<WorkspaceHub, IWorkspaceHubClient>, IHubClients<IWorkspaceHubClient>
    {
        public RecordingHubClient Client { get; } = new();
        public string? LastGroup { get; private set; }
        public IReadOnlyList<string> LastExcluded { get; private set; } = [];

        public IHubClients<IWorkspaceHubClient> Clients => this;
        public IGroupManager Groups => throw new NotSupportedException();

        public IWorkspaceHubClient Group(string groupName) => GroupExcept(groupName, []);

        public IWorkspaceHubClient GroupExcept(string groupName, IReadOnlyList<string> excludedConnectionIds)
        {
            LastGroup = groupName;
            LastExcluded = excludedConnectionIds;
            return Client;
        }

        public IWorkspaceHubClient All => throw new NotSupportedException();
        public IWorkspaceHubClient AllExcept(IReadOnlyList<string> excludedConnectionIds) => throw new NotSupportedException();
        IWorkspaceHubClient IHubClients<IWorkspaceHubClient>.Client(string connectionId) => throw new NotSupportedException();
        IWorkspaceHubClient IHubClients<IWorkspaceHubClient>.Clients(IReadOnlyList<string> connectionIds) => throw new NotSupportedException();
        IWorkspaceHubClient IHubClients<IWorkspaceHubClient>.Groups(IReadOnlyList<string> groupNames) => throw new NotSupportedException();
        public IWorkspaceHubClient User(string userId) => throw new NotSupportedException();
        public IWorkspaceHubClient Users(IReadOnlyList<string> userIds) => throw new NotSupportedException();
    }

    private sealed class RecordingHubClient : IWorkspaceHubClient
    {
        public bool Throws { get; set; }
        public string? LastMethod { get; private set; }
        public IReadOnlyList<Guid>? LastBoardIds { get; private set; }
        public Guid? LastWorkspaceId { get; private set; }
        public Guid? LastUserId { get; private set; }

        public Task UserJoinedWorkspace(Guid workspaceId, string message)
        {
            Record(nameof(UserJoinedWorkspace), workspaceId);
            return Task.CompletedTask;
        }

        public Task WorkspaceChange(Guid workspaceId)
        {
            Record(nameof(WorkspaceChange), workspaceId);
            return Task.CompletedTask;
        }

        public Task BoardChanges(Guid workspaceId, IReadOnlyList<Guid> boardIds)
        {
            Record(nameof(BoardChanges), workspaceId);
            LastBoardIds = boardIds;
            return Throws ? Task.FromException(new InvalidOperationException("No connection.")) : Task.CompletedTask;
        }

        public Task WorkspaceUpdated(Guid workspaceId)
        {
            Record(nameof(WorkspaceUpdated), workspaceId);
            return Task.CompletedTask;
        }

        public Task UserUpdatedWorkspaceAccess(Guid workspaceId)
        {
            Record(nameof(UserUpdatedWorkspaceAccess), workspaceId);
            return Task.CompletedTask;
        }

        public Task WorkspaceInviteChanged(Guid workspaceId)
        {
            Record(nameof(WorkspaceInviteChanged), workspaceId);
            return Task.CompletedTask;
        }

        public Task WorkspaceSettingsChanged(Guid workspaceId)
        {
            Record(nameof(WorkspaceSettingsChanged), workspaceId);
            return Task.CompletedTask;
        }

        public Task WorkspaceAiUsageChanged(Guid workspaceId)
        {
            Record(nameof(WorkspaceAiUsageChanged), workspaceId);
            return Task.CompletedTask;
        }

        public Task UserProfileChanged(Guid userId)
        {
            LastMethod = nameof(UserProfileChanged);
            LastUserId = userId;
            return Task.CompletedTask;
        }

        public Task WorkspacePresence(Guid workspaceId, int connectedUserCount)
        {
            Record(nameof(WorkspacePresence), workspaceId);
            return Task.CompletedTask;
        }

        public Task NotificationsChanged()
        {
            LastMethod = nameof(NotificationsChanged);
            return Task.CompletedTask;
        }

        private void Record(string method, Guid workspaceId)
        {
            LastMethod = method;
            LastWorkspaceId = workspaceId;
        }
    }
}
