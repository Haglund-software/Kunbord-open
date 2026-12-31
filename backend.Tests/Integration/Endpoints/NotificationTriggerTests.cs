using System.Net.Http.Json;
using backend.Data;
using backend.Models;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using backend.Features;

namespace backend.Tests.Integration.Endpoints;

/// <summary>Where notifications are created: item assignment, permission changes and activity-log changes.</summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class NotificationTriggerTests(PostgresIntegrationFixture fixture)
{
    [Fact]
    public async Task CreateItem_WithAssignee_NotifiesThem_WithNamesEncryptedAtRest()
    {
        var ownerId = TestUsers.Id($"user_ntf_owner_{Guid.NewGuid():N}");
        var collaboratorId = TestUsers.Id($"user_ntf_collab_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        using var collaborator = fixture.CreateClientForUser(collaboratorId);
        var (workspaceId, workspaceName, boardId) = await CreateSharedWorkspaceAsync(owner);
        await JoinWorkspaceAsync(owner, workspaceId, collaboratorId);

        var itemId = Guid.NewGuid();
        (await owner.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = itemId,
            Name = "Write the report",
            WorkspaceId = workspaceId,
            BoardId = boardId,
            AssigneeUserId = collaboratorId,
        }, cancellationToken: TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();

        var notification = Assert.Single((await InboxAsync(collaborator)).Items);
        Assert.Equal(NotificationKind.ItemAssigned, notification.Kind);
        Assert.Equal(ownerId, notification.ActorUserId);
        Assert.Equal(itemId, notification.EntityId);
        Assert.Equal("Write the report", notification.Data!.ItemName);
        Assert.Equal(workspaceName, notification.Data.WorkspaceName);
        Assert.False(string.IsNullOrEmpty(notification.Data.BoardName));
        Assert.Empty((await InboxAsync(owner)).Items);

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<DataContext>();
        var stored = await db.Notifications.AsNoTracking().SingleAsync(n => n.Id == notification.Id, cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(stored.Data!.ItemName);
        Assert.NotEqual("Write the report", stored.Data.ItemName);
        Assert.NotEqual(workspaceName, stored.Data.WorkspaceName);
    }

    [Fact]
    public async Task PatchItem_NotifiesOnlyWhenTheAssigneeChangesToSomeoneElse()
    {
        var ownerId = TestUsers.Id($"user_ntf_owner_{Guid.NewGuid():N}");
        var collaboratorId = TestUsers.Id($"user_ntf_collab_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        using var collaborator = fixture.CreateClientForUser(collaboratorId);
        var (workspaceId, _, boardId) = await CreateSharedWorkspaceAsync(owner);
        await JoinWorkspaceAsync(owner, workspaceId, collaboratorId);

        var itemId = Guid.NewGuid();
        (await owner.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = itemId,
            Name = "Unassigned",
            WorkspaceId = workspaceId,
            BoardId = boardId,
        }, cancellationToken: TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();
        Assert.Empty((await InboxAsync(collaborator)).Items);

        Task<ItemDto?> SetAssignee(Guid? assigneeUserId) =>
            PatchAssigneeAsync(owner, itemId, workspaceId, assigneeUserId);

        // Assigning someone else notifies them once; saving the same assignee again does not.
        await SetAssignee(collaboratorId);
        await SetAssignee(collaboratorId);
        Assert.Single((await InboxAsync(collaborator)).Items);

        // Unassigning clears the assignee and notifies nobody.
        var unassigned = await SetAssignee(null);
        Assert.Null(unassigned!.AssigneeUserId);
        Assert.Single((await InboxAsync(collaborator)).Items);

        // Assigning yourself notifies nobody.
        await SetAssignee(ownerId);
        Assert.Empty((await InboxAsync(owner)).Items);
    }

    [Fact]
    public async Task PatchLogging_NotifiesEveryMemberButTheActor_WithTheRightKind()
    {
        var ownerId = TestUsers.Id($"user_ntf_owner_{Guid.NewGuid():N}");
        var collaboratorId = TestUsers.Id($"user_ntf_collab_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        using var collaborator = fixture.CreateClientForUser(collaboratorId);
        var (workspaceId, workspaceName, _) = await CreateSharedWorkspaceAsync(owner);
        await JoinWorkspaceAsync(owner, workspaceId, collaboratorId);

        await PatchLoggingAsync(owner, workspaceId, 7);
        await PatchLoggingAsync(owner, workspaceId, 30);
        await PatchLoggingAsync(owner, workspaceId, 0);

        // Newest first.
        var items = (await InboxAsync(collaborator)).Items;
        Assert.Collection(
            items,
            n =>
            {
                Assert.Equal(NotificationKind.WorkspaceLoggingDisabled, n.Kind);
                Assert.Equal(("30", "0"), (n.Data!.From, n.Data.To));
            },
            n =>
            {
                Assert.Equal(NotificationKind.WorkspaceLogRetentionChanged, n.Kind);
                Assert.Equal(("7", "30"), (n.Data!.From, n.Data.To));
            },
            n =>
            {
                Assert.Equal(NotificationKind.WorkspaceLoggingEnabled, n.Kind);
                Assert.Equal(("0", "7"), (n.Data!.From, n.Data.To));
            });
        Assert.All(items, n =>
        {
            Assert.Equal(ownerId, n.ActorUserId);
            Assert.Equal(workspaceId, n.EntityId);
            Assert.Equal(workspaceName, n.Data!.WorkspaceName);
        });
        Assert.Empty((await InboxAsync(owner)).Items);
    }

    [Fact]
    public async Task PatchPermission_NotifiesThePersonItIsAbout_OnlyWhenItChanges()
    {
        var ownerId = TestUsers.Id($"user_ntf_owner_{Guid.NewGuid():N}");
        var collaboratorId = TestUsers.Id($"user_ntf_collab_{Guid.NewGuid():N}");
        var otherId = TestUsers.Id($"user_ntf_other_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        using var collaborator = fixture.CreateClientForUser(collaboratorId);
        using var other = fixture.CreateClientForUser(otherId);
        var (workspaceId, workspaceName, _) = await CreateSharedWorkspaceAsync(owner);
        await JoinWorkspaceAsync(owner, workspaceId, collaboratorId);
        await JoinWorkspaceAsync(owner, workspaceId, otherId);

        // Saving the same permission again notifies nobody.
        await SetPermissionAsync(WorkspacePermission.Edit);
        await SetPermissionAsync(WorkspacePermission.Edit);

        var notification = Assert.Single((await InboxAsync(collaborator)).Items);
        Assert.Equal(NotificationKind.PermissionChanged, notification.Kind);
        Assert.Equal((ownerId, workspaceId), (notification.ActorUserId, notification.EntityId));
        Assert.Equal((workspaceId, workspaceName), (notification.Data!.WorkspaceId, notification.Data.WorkspaceName));
        Assert.Equal(("Read", "Edit"), (notification.Data.From, notification.Data.To));
        Assert.Empty((await InboxAsync(owner)).Items);
        Assert.Empty((await InboxAsync(other)).Items);
        Assert.NotEqual(workspaceName, Assert.Single(await NotificationsOfAsync(collaboratorId)).Data!.WorkspaceName);

        async Task SetPermissionAsync(WorkspacePermission permission) =>
            (await owner.PatchAsJsonAsync(
                $"/api/workspaceaccess?workspaceId={workspaceId}&userId={collaboratorId}",
                new PatchWorkspaceAccessRequest { Permission = permission },
                TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task ARecipientWhoseAccountIsBeingDeleted_DoesNotCostTheOthersTheirNotification()
    {
        var deletedId = await fixture.CreateAccountAsync("user_ntf_deleted");
        var otherId = await fixture.CreateAccountAsync("user_ntf_other");
        await using var deletion = await fixture.HoldTransactionAsync(
            """DELETE FROM "AspNetUsers" WHERE "Id" = $1""", deletedId);

        var creation = CreateNotificationAsync([deletedId, otherId]);
        await deletion.WaitUntilItBlocksAsync(creation);
        await deletion.CommitAsync();
        await creation;

        Assert.Single(await NotificationsOfAsync(otherId));
        Assert.Empty(await NotificationsOfAsync(deletedId));
    }

    [Fact]
    public async Task ANotificationFromADeletedAccount_IsKeptWithoutItsActor()
    {
        var recipientId = await fixture.CreateAccountAsync("user_ntf_recipient");

        await CreateNotificationAsync([recipientId], actorUserId: Guid.NewGuid());

        Assert.Null(Assert.Single(await NotificationsOfAsync(recipientId)).ActorUserId);
    }

    private async Task CreateNotificationAsync(Guid[] recipients, Guid? actorUserId = null)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<INotificationService>().CreateAsync(
            recipients,
            NotificationKind.WorkspaceLoggingEnabled,
            actorUserId,
            ct: TestContext.Current.CancellationToken);
    }

    private async Task<List<Notification>> NotificationsOfAsync(Guid userId)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<DataContext>().Notifications
            .AsNoTracking()
            .Where(n => n.OwnerId == userId)
            .ToListAsync(TestContext.Current.CancellationToken);
    }

    private static async Task<NotificationListDto> InboxAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<NotificationListDto>("/api/notifications"))!;

    private static async Task<ItemDto?> PatchAssigneeAsync(
        HttpClient client, Guid itemId, Guid workspaceId, Guid? assigneeUserId)
    {
        var response = await client.PatchAsJsonAsync($"/api/item/{itemId}", new UpdateItemRequest
        {
            WorkspaceId = workspaceId,
            AssigneeUserId = assigneeUserId,
            AssigneeUserIdSpecified = true,
        });
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<ItemDto>();
    }

    private static async Task PatchLoggingAsync(HttpClient client, Guid workspaceId, short days) =>
        (await client.PatchAsJsonAsync(
            $"/api/workspacesettings/logging?workspaceId={workspaceId}",
            new PatchLoggingRequest { LogRetentionDays = days })).EnsureSuccessStatusCode();

    private static async Task<(Guid WorkspaceId, string Name, Guid BoardId)> CreateSharedWorkspaceAsync(
        HttpClient owner)
    {
        var name = $"Notify {Guid.NewGuid():N}"[..24];
        var createResponse = await owner.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest { Name = name });
        createResponse.EnsureSuccessStatusCode();
        var workspace = await createResponse.Content.ReadFromJsonAsync<WorkspaceDto>();
        Assert.NotNull(workspace);

        var templateResponse = await owner.PostAsJsonAsync("/api/board/template", new CreateBoardTemplateRequest
        {
            WorkspaceId = workspace.Id,
            TemplateId = "three",
        });
        templateResponse.EnsureSuccessStatusCode();
        var boards = await templateResponse.Content.ReadFromJsonAsync<List<BoardDto>>();
        Assert.NotNull(boards);

        (await owner.PatchAsJsonAsync(
            $"/api/workspace/{workspace.Id}",
            new PatchWorkspaceRequest { Name = name, Publicity = WorkspacePublicity.Shared }))
            .EnsureSuccessStatusCode();

        return (workspace.Id, name, boards[0].Id);
    }

    private async Task JoinWorkspaceAsync(HttpClient owner, Guid workspaceId, Guid joinerUserId)
    {
        var inviteResponse = await owner.PostAsJsonAsync(
            $"/api/workspaceinvite?workspaceId={workspaceId}",
            new { });
        inviteResponse.EnsureSuccessStatusCode();
        var invite = await inviteResponse.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>();
        Assert.NotNull(invite);

        using var joiner = fixture.CreateClientForUser(joinerUserId);
        (await joiner.PostAsJsonAsync(
            "/api/workspaceinvite/join",
            new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash })).EnsureSuccessStatusCode();
    }
}
