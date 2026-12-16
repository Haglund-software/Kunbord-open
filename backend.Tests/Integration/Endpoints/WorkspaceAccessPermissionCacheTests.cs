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
public class WorkspaceAccessPermissionCacheTests(PostgresIntegrationFixture fixture)
{
    [Fact]
    public async Task PatchPermission_UpdatesCachedAccess_ForBoardAndCategoryMutations()
    {
        var workspaceName = $"Perm Cache {Guid.NewGuid():N}"[..32];
        using var ownerClient = fixture.CreateClientForUser($"user_perm_cache_owner_{Guid.NewGuid():N}");

        var createResponse = await ownerClient.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = workspaceName,
        }, cancellationToken: TestContext.Current.CancellationToken);
        createResponse.EnsureSuccessStatusCode();
        var workspace = await createResponse.Content.ReadFromJsonAsync<WorkspaceDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(workspace);

        await ownerClient.PostAsJsonAsync("/api/board/template", new CreateBoardTemplateRequest
        {
            WorkspaceId = workspace.Id,
            TemplateId = "three",
        }, cancellationToken: TestContext.Current.CancellationToken);

        await ownerClient.PatchAsJsonAsync($"/api/workspace/{workspace.Id}", new PatchWorkspaceRequest
            {
                Name = workspaceName,
                Publicity = WorkspacePublicity.Shared,
            }, cancellationToken: TestContext.Current.CancellationToken);

        var inviteResponse = await ownerClient.PostAsJsonAsync($"/api/workspaceinvite?workspaceId={workspace.Id}", new { }, cancellationToken: TestContext.Current.CancellationToken);
        inviteResponse.EnsureSuccessStatusCode();
        var invite = await inviteResponse.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(invite);

        var joinerUserId = TestUsers.Id($"user_perm_cache_{Guid.NewGuid():N}");
        using var joinerClient = fixture.CreateClientForUser(joinerUserId);

        var joinResponse = await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, cancellationToken: TestContext.Current.CancellationToken);
        joinResponse.EnsureSuccessStatusCode();

        var joinerWorkspaces = await joinerClient.GetFromJsonAsync<List<WorkspaceDto>>("/api/workspace", cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(joinerWorkspaces);
        Assert.Equal(WorkspacePermission.Read, joinerWorkspaces.Single(w => w.Id == workspace.Id).Access);

        var readCreateBoard = await joinerClient.PostAsJsonAsync("/api/board", new CreateBoardRequest
        {
            WorkspaceId = workspace.Id,
            Name = "Denied",
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Forbidden, readCreateBoard.StatusCode);

        var promoteResponse = await ownerClient.PatchAsJsonAsync($"/api/workspaceaccess?workspaceId={workspace.Id}&userId={joinerUserId}", new PatchWorkspaceAccessRequest { Permission = WorkspacePermission.Admin }, cancellationToken: TestContext.Current.CancellationToken);
        promoteResponse.EnsureSuccessStatusCode();

        joinerWorkspaces = await joinerClient.GetFromJsonAsync<List<WorkspaceDto>>("/api/workspace", cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(joinerWorkspaces);
        Assert.Equal(WorkspacePermission.Admin, joinerWorkspaces.Single(w => w.Id == workspace.Id).Access);

        var adminCreateBoard = await joinerClient.PostAsJsonAsync("/api/board", new CreateBoardRequest
        {
            WorkspaceId = workspace.Id,
            Name = "Admin Board",
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, adminCreateBoard.StatusCode);

        var createCategory = await joinerClient.PostAsJsonAsync($"/api/category?workspaceId={workspace.Id}", new CategoryRequest { Name = "Admin Cat" }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, createCategory.StatusCode);

        var demoteResponse = await ownerClient.PatchAsJsonAsync($"/api/workspaceaccess?workspaceId={workspace.Id}&userId={joinerUserId}", new PatchWorkspaceAccessRequest { Permission = WorkspacePermission.Read }, cancellationToken: TestContext.Current.CancellationToken);
        demoteResponse.EnsureSuccessStatusCode();

        var demotedCreateBoard = await joinerClient.PostAsJsonAsync("/api/board", new CreateBoardRequest
        {
            WorkspaceId = workspace.Id,
            Name = "Denied Again",
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Forbidden, demotedCreateBoard.StatusCode);
    }
}
