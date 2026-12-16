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
public class WorkspaceBoardFlowTests(PostgresIntegrationFixture fixture)
{
    [Fact]
    public async Task WorkspaceAndBoardFlow_CreatesWorkspaceAndBoards()
    {
        var workspaceName = $"Integration Test Workspace {Guid.NewGuid():N}"[..32];
        var ownerUserId = TestUsers.Id($"user_board_flow_owner_{Guid.NewGuid():N}");
        using var ownerClient = fixture.CreateClientForUser(ownerUserId);

        // Step 1: POST new workspace
        var createResponse = await ownerClient.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = workspaceName,
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, createResponse.StatusCode);

        var createdWorkspace = await createResponse.Content.ReadFromJsonAsync<WorkspaceDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(createdWorkspace);
        Assert.Equal(workspaceName, createdWorkspace.Name);
        Assert.NotEqual(Guid.Empty, createdWorkspace.Id);

        // Step 2: GET workspaces
        var listResponse = await ownerClient.GetAsync("/api/workspace", TestContext.Current.CancellationToken);
        listResponse.EnsureSuccessStatusCode();

        var workspaces = await listResponse.Content.ReadFromJsonAsync<List<WorkspaceDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(workspaces);
        Assert.NotEmpty(workspaces);
        var ownerWorkspace = workspaces.Single(w => w.Id == createdWorkspace.Id);
        Assert.Equal(workspaceName, ownerWorkspace.Name);
        Assert.Equal(WorkspacePermission.Owner, ownerWorkspace.Access);

        // Step 3: POST board template
        var templateResponse = await ownerClient.PostAsJsonAsync("/api/board/template", new CreateBoardTemplateRequest
        {
            WorkspaceId = createdWorkspace.Id,
            TemplateId = "three",
        }, cancellationToken: TestContext.Current.CancellationToken);
        templateResponse.EnsureSuccessStatusCode();

        var templateBoards = await templateResponse.Content.ReadFromJsonAsync<List<BoardDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(templateBoards);
        Assert.NotEmpty(templateBoards);
        Assert.Equal(3, templateBoards.Count);

        // Step 4: PATCH workspace to shared
        var patchResponse = await ownerClient.PatchAsJsonAsync($"/api/workspace/{createdWorkspace.Id}", new PatchWorkspaceRequest
            {
                Name = workspaceName,
                Publicity = WorkspacePublicity.Shared,
            }, cancellationToken: TestContext.Current.CancellationToken);
        patchResponse.EnsureSuccessStatusCode();

        var patchedWorkspace = await patchResponse.Content.ReadFromJsonAsync<WorkspaceDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(patchedWorkspace);
        Assert.Equal(WorkspacePublicity.Shared, patchedWorkspace.Publicity);

        // Step 5: Create invite URL
        var inviteResponse = await ownerClient.PostAsJsonAsync($"/api/workspaceinvite?workspaceId={createdWorkspace.Id}", new { }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, inviteResponse.StatusCode);

        var invite = await inviteResponse.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(invite);
        Assert.NotEqual(Guid.Empty, invite.Id);
        Assert.False(string.IsNullOrWhiteSpace(invite.Hash));
        Assert.True(invite.Expiration > DateTime.UtcNow);

        // Step 6: Join as second user
        var joinerUserId = TestUsers.Id($"user_integration_joiner_{Guid.NewGuid():N}");
        using var joinerClient = fixture.CreateClientForUser(joinerUserId);

        var joinResponse = await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest
            {
                Id = invite.Id,
                Hash = invite.Hash,
            }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, joinResponse.StatusCode);

        var joinedAccess = await joinResponse.Content.ReadFromJsonAsync<WorkspaceAccessDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(joinedAccess);
        Assert.Equal(joinerUserId, joinedAccess.UserId);
        Assert.Equal(createdWorkspace.Id, joinedAccess.WorkspaceId);
        Assert.Equal(WorkspacePermission.Read, joinedAccess.Permission);

        // Step 7: GET workspaces (joiner)
        var joinerWorkspacesResponse = await joinerClient.GetAsync("/api/workspace", TestContext.Current.CancellationToken);
        joinerWorkspacesResponse.EnsureSuccessStatusCode();

        var joinerWorkspaces = await joinerWorkspacesResponse.Content.ReadFromJsonAsync<List<WorkspaceDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(joinerWorkspaces);
        var joinerWorkspace = joinerWorkspaces.Single(w => w.Id == createdWorkspace.Id);
        Assert.Equal(WorkspacePermission.Read, joinerWorkspace.Access);

        // Step 8: GET collaborators
        var accessResponse = await ownerClient.GetAsync($"/api/workspaceaccess?workspaceId={createdWorkspace.Id}", TestContext.Current.CancellationToken);
        accessResponse.EnsureSuccessStatusCode();

        var accessList = await accessResponse.Content.ReadFromJsonAsync<List<WorkspaceAccessDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(accessList);
        Assert.Contains(accessList, a =>
            a.UserId == joinerUserId && a.Permission == WorkspacePermission.Read);
        Assert.Contains(accessList, a =>
            a.UserId == ownerUserId && a.Permission == WorkspacePermission.Owner);

        // Step 9: GET all boards
        var boardsResponse = await ownerClient.GetAsync($"/api/board?workspaceId={createdWorkspace.Id}", TestContext.Current.CancellationToken);
        boardsResponse.EnsureSuccessStatusCode();

        var boards = await boardsResponse.Content.ReadFromJsonAsync<List<BoardDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(boards);
        Assert.Equal(3, boards.Count);

        var firstBoard = boards[0];

        // Step 10: Joiner can read boards
        var joinerBoardsResponse = await joinerClient.GetAsync($"/api/board?workspaceId={createdWorkspace.Id}", TestContext.Current.CancellationToken);
        joinerBoardsResponse.EnsureSuccessStatusCode();

        // Step 11: Joiner with read permission cannot mutate boards
        var joinerCreateResponse = await joinerClient.PostAsJsonAsync("/api/board", new CreateBoardRequest
        {
            WorkspaceId = createdWorkspace.Id,
            Name = "Forbidden Board",
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Forbidden, joinerCreateResponse.StatusCode);

        var joinerUpdateResponse = await joinerClient.PatchAsJsonAsync($"/api/board/{firstBoard.Id}", new UpdateBoardRequest
            {
                WorkspaceId = createdWorkspace.Id,
                Name = "Renamed",
            }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Forbidden, joinerUpdateResponse.StatusCode);

        var joinerMoveResponse = await joinerClient.PutAsJsonAsync($"/api/board/move/{firstBoard.Id}", new MoveBoardRequest
            {
                WorkspaceId = createdWorkspace.Id,
            }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Forbidden, joinerMoveResponse.StatusCode);

        var joinerDeleteResponse = await joinerClient.DeleteAsync($"/api/board/{firstBoard.Id}?workspaceId={createdWorkspace.Id}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Forbidden, joinerDeleteResponse.StatusCode);

        // Step 12: Owner can still mutate boards
        var ownerCreateResponse = await ownerClient.PostAsJsonAsync("/api/board", new CreateBoardRequest
        {
            WorkspaceId = createdWorkspace.Id,
            Name = "Owner Board",
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, ownerCreateResponse.StatusCode);
    }

    [Fact]
    public async Task ProtectedEndpoint_WithoutTestHeader_ReturnsUnauthorized()
    {
        var client = fixture.Factory.CreateClient();
        var response = await client.GetAsync("/api/workspace", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }
}
