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
public class ItemPermissionTests(PostgresIntegrationFixture fixture)
{
    [Fact]
    public async Task ItemMutations_FollowEditAndDeleteCapabilities()
    {
        var workspaceName = $"Item Perm {Guid.NewGuid():N}"[..32];
        using var ownerClient = fixture.CreateClientForUser($"user_item_perm_owner_{Guid.NewGuid():N}");

        var createResponse = await ownerClient.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = workspaceName,
        }, cancellationToken: TestContext.Current.CancellationToken);
        createResponse.EnsureSuccessStatusCode();
        var workspace = await createResponse.Content.ReadFromJsonAsync<WorkspaceDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(workspace);

        var templateResponse = await ownerClient.PostAsJsonAsync("/api/board/template", new CreateBoardTemplateRequest
        {
            WorkspaceId = workspace.Id,
            TemplateId = "three",
        }, cancellationToken: TestContext.Current.CancellationToken);
        templateResponse.EnsureSuccessStatusCode();
        var boards = await templateResponse.Content.ReadFromJsonAsync<List<BoardDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(boards);
        var boardId = boards[0].Id;

        var patchWorkspace = await ownerClient.PatchAsJsonAsync($"/api/workspace/{workspace.Id}", new PatchWorkspaceRequest
            {
                Name = workspaceName,
                Publicity = WorkspacePublicity.Shared,
            }, cancellationToken: TestContext.Current.CancellationToken);
        patchWorkspace.EnsureSuccessStatusCode();

        var ownerItemId = Guid.NewGuid();
        var ownerCreate = await ownerClient.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = ownerItemId,
            Name = "Owner item",
            WorkspaceId = workspace.Id,
            BoardId = boardId,
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, ownerCreate.StatusCode);

        var inviteResponse = await ownerClient.PostAsJsonAsync($"/api/workspaceinvite?workspaceId={workspace.Id}", new { }, cancellationToken: TestContext.Current.CancellationToken);
        inviteResponse.EnsureSuccessStatusCode();
        var invite = await inviteResponse.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(invite);

        var joinerUserId = TestUsers.Id($"user_item_perm_{Guid.NewGuid():N}");
        using var joinerClient = fixture.CreateClientForUser(joinerUserId);

        var joinResponse = await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, cancellationToken: TestContext.Current.CancellationToken);
        joinResponse.EnsureSuccessStatusCode();

        var readCreate = await joinerClient.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = Guid.NewGuid(),
            Name = "Denied",
            WorkspaceId = workspace.Id,
            BoardId = boardId,
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Forbidden, readCreate.StatusCode);

        var readPatch = await joinerClient.PatchAsJsonAsync($"/api/item/{ownerItemId}", new UpdateItemRequest
            {
                Name = "Denied",
                WorkspaceId = workspace.Id,
            }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Forbidden, readPatch.StatusCode);

        var promoteEdit = await ownerClient.PatchAsJsonAsync($"/api/workspaceaccess?workspaceId={workspace.Id}&userId={joinerUserId}", new PatchWorkspaceAccessRequest { Permission = WorkspacePermission.Edit }, cancellationToken: TestContext.Current.CancellationToken);
        promoteEdit.EnsureSuccessStatusCode();

        var editItemId = Guid.NewGuid();
        var editCreate = await joinerClient.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = editItemId,
            Name = "Editor item",
            WorkspaceId = workspace.Id,
            BoardId = boardId,
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, editCreate.StatusCode);

        var editPatch = await joinerClient.PatchAsJsonAsync($"/api/item/{editItemId}", new UpdateItemRequest
            {
                Name = "Editor update",
                WorkspaceId = workspace.Id,
            }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, editPatch.StatusCode);

        // Live items have no delete endpoint at all; they leave a board through the archive.
        var deleteResponse = await joinerClient.DeleteAsync($"/api/item/{editItemId}?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.MethodNotAllowed, deleteResponse.StatusCode);

        var bulkArchive = new ArchiveItemsRequest { WorkspaceId = workspace.Id, ItemIds = [editItemId] };

        var editArchive = await joinerClient.PostAsJsonAsync("/api/archive/bulk", bulkArchive, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Forbidden, editArchive.StatusCode);

        var promoteDelete = await ownerClient.PatchAsJsonAsync($"/api/workspaceaccess?workspaceId={workspace.Id}&userId={joinerUserId}", new PatchWorkspaceAccessRequest { Permission = WorkspacePermission.Delete }, cancellationToken: TestContext.Current.CancellationToken);
        promoteDelete.EnsureSuccessStatusCode();

        var deleteArchive = await joinerClient.PostAsJsonAsync("/api/archive/bulk", bulkArchive, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NoContent, deleteArchive.StatusCode);

        var boardsAfter = await joinerClient.GetAsync($"/api/board?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        boardsAfter.EnsureSuccessStatusCode();
        var boardPayload = await boardsAfter.Content.ReadFromJsonAsync<List<BoardDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(boardPayload);
        Assert.DoesNotContain(boardPayload.SelectMany(b => b.Items), i => i.Id == editItemId);
    }
}
