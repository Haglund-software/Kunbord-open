using backend.SignalR;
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

    private sealed class RecordingHubClient : IWorkspaceHubClient
    {
        public string? LastMethod { get; private set; }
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
