using System.Net;
using System.Net.Http.Json;
using backend.Models;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Xunit;
using backend.Features;

namespace backend.Tests.Integration.Endpoints;

[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class ItemCreateAssigneeTests(PostgresIntegrationFixture fixture)
{
    [Fact]
    public async Task SharedWorkspace_CreatesItemWithCollaboratorAssignee()
    {
        using var owner = fixture.CreateClientForUser($"user_assign_owner_{Guid.NewGuid():N}");
        var (workspaceId, boardId) = await CreateWorkspaceWithBoardAsync(owner, shared: true);
        var collaboratorId = TestUsers.Id($"user_assign_collab_{Guid.NewGuid():N}");
        await JoinWorkspaceAsync(owner, workspaceId, collaboratorId);

        var response = await CreateItem(owner, workspaceId, boardId, collaboratorId);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var item = await response.Content.ReadFromJsonAsync<ItemDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(item);
        Assert.Equal(collaboratorId, item.AssigneeUserId);
    }

    [Fact]
    public async Task SharedWorkspace_RejectsAssigneeWhoIsNotACollaborator()
    {
        using var owner = fixture.CreateClientForUser($"user_assign_owner_{Guid.NewGuid():N}");
        var (workspaceId, boardId) = await CreateWorkspaceWithBoardAsync(owner, shared: true);

        var response = await CreateItem(owner, workspaceId, boardId, TestUsers.Id($"user_stranger_{Guid.NewGuid():N}"));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task PrivateWorkspace_IgnoresAssignee()
    {
        using var owner = fixture.CreateClientForUser($"user_assign_owner_{Guid.NewGuid():N}");
        var (workspaceId, boardId) = await CreateWorkspaceWithBoardAsync(owner, shared: false);

        var response = await CreateItem(owner, workspaceId, boardId, TestUsers.Id($"user_anyone_{Guid.NewGuid():N}"));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var item = await response.Content.ReadFromJsonAsync<ItemDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(item);
        Assert.Null(item.AssigneeUserId);
    }

    private static Task<HttpResponseMessage> CreateItem(
        HttpClient client, Guid workspaceId, Guid boardId, Guid assigneeUserId) =>
        client.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = Guid.NewGuid(),
            Name = "Assigned item",
            WorkspaceId = workspaceId,
            BoardId = boardId,
            AssigneeUserId = assigneeUserId,
        });

    private static async Task<(Guid WorkspaceId, Guid BoardId)> CreateWorkspaceWithBoardAsync(
        HttpClient owner, bool shared)
    {
        var name = $"Assign {Guid.NewGuid():N}"[..24];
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

        if (shared)
        {
            var patch = await owner.PatchAsJsonAsync(
                $"/api/workspace/{workspace.Id}",
                new PatchWorkspaceRequest { Name = name, Publicity = WorkspacePublicity.Shared });
            patch.EnsureSuccessStatusCode();
        }

        return (workspace.Id, boards[0].Id);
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
        var joinResponse = await joiner.PostAsJsonAsync(
            "/api/workspaceinvite/join",
            new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash });
        joinResponse.EnsureSuccessStatusCode();
    }
}
