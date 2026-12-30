using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using backend.Models;
using backend.Services;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Xunit;
using backend.Features;

namespace backend.Tests.Integration.Endpoints;

[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class WorkspacePublicityEndpointTests(PostgresIntegrationFixture fixture)
{
    private HttpClient CreateOwnerClient() =>
        fixture.CreateClientForUser($"user_integration_owner_{Guid.NewGuid():N}");

    private static async Task<WorkspaceDto> CreateWorkspaceAsync(HttpClient client, string prefix)
    {
        var response = await client.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = $"{prefix} {Guid.NewGuid():N}"[..32],
        });
        response.EnsureSuccessStatusCode();
        var workspace = await response.Content.ReadFromJsonAsync<WorkspaceDto>();
        Assert.NotNull(workspace);
        return workspace;
    }

    private static Task<HttpResponseMessage> SetPublicityAsync(
        HttpClient client, Guid id, WorkspacePublicity publicity) =>
        client.PutAsJsonAsync(
            $"/api/workspace/{id}/publicity",
            new ChangeWorkspacePublicityRequest { Publicity = publicity });

    [Fact]
    public async Task Rename_UpdatesName()
    {
        using var client = CreateOwnerClient();
        var workspace = await CreateWorkspaceAsync(client, "Rename");
        var newName = $"Renamed {Guid.NewGuid():N}"[..32];

        var response = await client.PatchAsJsonAsync($"/api/workspace/{workspace.Id}/name", new RenameWorkspaceRequest { Name = newName }, cancellationToken: TestContext.Current.CancellationToken);
        response.EnsureSuccessStatusCode();

        var dto = await response.Content.ReadFromJsonAsync<WorkspaceDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(dto);
        Assert.Equal(newName, dto.Name);
        Assert.Equal(workspace.Publicity, dto.Publicity);
    }

    [Fact]
    public async Task Rename_UnchangedName_IsNoOp()
    {
        using var client = CreateOwnerClient();
        var workspace = await CreateWorkspaceAsync(client, "NoOp");

        var response = await client.PatchAsJsonAsync($"/api/workspace/{workspace.Id}/name", new RenameWorkspaceRequest { Name = workspace.Name }, cancellationToken: TestContext.Current.CancellationToken);
        response.EnsureSuccessStatusCode();

        var dto = await response.Content.ReadFromJsonAsync<WorkspaceDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(dto);
        Assert.Equal(workspace.Name, dto.Name);
        // Postgres stores microseconds; the create response carries .NET ticks.
        Assert.True((dto.UpdatedAt - workspace.UpdatedAt).Duration() < TimeSpan.FromMilliseconds(1));
    }

    [Fact]
    public async Task Rename_CollaboratorSeesNewNameInWorkspaceList()
    {
        using var ownerClient = CreateOwnerClient();
        var workspace = await CreateWorkspaceAsync(ownerClient, "Sync");
        (await SetPublicityAsync(ownerClient, workspace.Id, WorkspacePublicity.Shared))
            .EnsureSuccessStatusCode();

        var collaboratorId = TestUsers.Id($"user_integration_collab_{Guid.NewGuid():N}");
        using var collaboratorClient = fixture.CreateClientForUser(collaboratorId);
        await fixture.AddCollaboratorAsync(ownerClient, workspace.Id, collaboratorId, ct: TestContext.Current.CancellationToken);

        // Warm the collaborator's cached workspace list with the old name.
        var before = await collaboratorClient.GetFromJsonAsync<List<WorkspaceDto>>("/api/workspace", cancellationToken: TestContext.Current.CancellationToken);
        Assert.Contains(before!, w => w.Id == workspace.Id && w.Name == workspace.Name);

        var newName = $"Synced {Guid.NewGuid():N}"[..32];
        (await ownerClient.PatchAsJsonAsync($"/api/workspace/{workspace.Id}/name", new RenameWorkspaceRequest { Name = newName }, cancellationToken: TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();

        var after = await collaboratorClient.GetFromJsonAsync<List<WorkspaceDto>>("/api/workspace", cancellationToken: TestContext.Current.CancellationToken);
        Assert.Contains(after!, w => w.Id == workspace.Id && w.Name == newName);
    }

    [Fact]
    public async Task BoardCreateAndDelete_CollaboratorSeesUpdatedBoardCount()
    {
        using var ownerClient = CreateOwnerClient();
        var workspace = await CreateWorkspaceAsync(ownerClient, "Boards");
        (await SetPublicityAsync(ownerClient, workspace.Id, WorkspacePublicity.Shared))
            .EnsureSuccessStatusCode();

        var collaboratorId = TestUsers.Id($"user_integration_collab_{Guid.NewGuid():N}");
        using var collaboratorClient = fixture.CreateClientForUser(collaboratorId);
        await fixture.AddCollaboratorAsync(ownerClient, workspace.Id, collaboratorId, ct: TestContext.Current.CancellationToken);

        async Task<int> CollaboratorBoardCountAsync()
        {
            var list = await collaboratorClient.GetFromJsonAsync<List<WorkspaceDto>>("/api/workspace");
            return list!.Single(w => w.Id == workspace.Id).BoardCount;
        }

        // Warm the collaborator's cached workspace list.
        Assert.Equal(0, await CollaboratorBoardCountAsync());

        var create = await ownerClient.PostAsJsonAsync("/api/board", new CreateBoardRequest
        {
            WorkspaceId = workspace.Id,
            Name = "Board A",
        }, cancellationToken: TestContext.Current.CancellationToken);
        create.EnsureSuccessStatusCode();
        var board = await create.Content.ReadFromJsonAsync<BoardDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(board);
        Assert.Equal(1, await CollaboratorBoardCountAsync());

        (await ownerClient.DeleteAsync($"/api/board/{board.Id}?workspaceId={workspace.Id}", TestContext.Current.CancellationToken))
            .EnsureSuccessStatusCode();
        Assert.Equal(0, await CollaboratorBoardCountAsync());
    }

    /// <summary>The app only offers to make a workspace private while this count is 0.</summary>
    [Fact]
    public async Task JoiningLeavingAndRemoval_OwnerSeesUpdatedMemberCount()
    {
        using var ownerClient = CreateOwnerClient();
        var workspace = await CreateWorkspaceAsync(ownerClient, "Members");
        (await SetPublicityAsync(ownerClient, workspace.Id, WorkspacePublicity.Shared))
            .EnsureSuccessStatusCode();
        var collaboratorId = TestUsers.Id($"user_integration_collab_{Guid.NewGuid():N}");
        using var collaboratorClient = fixture.CreateClientForUser(collaboratorId);

        async Task<int> OwnerMemberCountAsync()
        {
            var list = await ownerClient.GetFromJsonAsync<List<WorkspaceDto>>("/api/workspace");
            return list!.Single(w => w.Id == workspace.Id).NumberOfMembers;
        }

        // Each read also caches the list for the next step.
        Assert.Equal(0, await OwnerMemberCountAsync());
        await fixture.AddCollaboratorAsync(ownerClient, workspace.Id, collaboratorId, ct: TestContext.Current.CancellationToken);
        Assert.Equal(1, await OwnerMemberCountAsync());

        (await collaboratorClient.DeleteAsync($"/api/workspaceaccess/me?workspaceId={workspace.Id}", TestContext.Current.CancellationToken))
            .EnsureSuccessStatusCode();
        Assert.Equal(0, await OwnerMemberCountAsync());

        await fixture.AddCollaboratorAsync(ownerClient, workspace.Id, collaboratorId, ct: TestContext.Current.CancellationToken);
        Assert.Equal(1, await OwnerMemberCountAsync());
        (await ownerClient.DeleteAsync($"/api/workspaceaccess?workspaceId={workspace.Id}&userId={collaboratorId}", TestContext.Current.CancellationToken))
            .EnsureSuccessStatusCode();
        Assert.Equal(0, await OwnerMemberCountAsync());
    }

    [Fact]
    public async Task WorkspaceList_IsOrderedByCreatedAt_AfterUpdates()
    {
        using var client = CreateOwnerClient();
        var first = await CreateWorkspaceAsync(client, "OrderA");
        var second = await CreateWorkspaceAsync(client, "OrderB");

        // An UPDATE writes a new row version in Postgres; the list order must not follow it.
        (await SetPublicityAsync(client, first.Id, WorkspacePublicity.Shared))
            .EnsureSuccessStatusCode();
        (await client.PatchAsJsonAsync($"/api/workspace/{first.Id}/name", new RenameWorkspaceRequest { Name = $"Moved {Guid.NewGuid():N}"[..32] }, cancellationToken: TestContext.Current.CancellationToken))
            .EnsureSuccessStatusCode();

        var list = await client.GetFromJsonAsync<List<WorkspaceDto>>("/api/workspace", cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(list);
        Assert.Equal(list.OrderBy(w => w.CreatedAt).Select(w => w.Id), list.Select(w => w.Id));
        Assert.True(
            list.FindIndex(w => w.Id == first.Id) < list.FindIndex(w => w.Id == second.Id),
            "The older workspace should stay ahead of the newer one");
    }

    [Fact]
    public async Task Rename_DuplicateName_ReturnsConflict()
    {
        using var client = CreateOwnerClient();
        var first = await CreateWorkspaceAsync(client, "DupA");
        var second = await CreateWorkspaceAsync(client, "DupB");

        var response = await client.PatchAsJsonAsync($"/api/workspace/{second.Id}/name", new RenameWorkspaceRequest { Name = first.Name }, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    public async Task Rename_BlankName_ReturnsBadRequest()
    {
        using var client = CreateOwnerClient();
        var workspace = await CreateWorkspaceAsync(client, "Blank");

        var response = await client.PatchAsJsonAsync($"/api/workspace/{workspace.Id}/name", new RenameWorkspaceRequest { Name = "   " }, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Publicity_PrivateToShared_AndBack()
    {
        using var client = CreateOwnerClient();
        var workspace = await CreateWorkspaceAsync(client, "Toggle");

        var shared = await SetPublicityAsync(client, workspace.Id, WorkspacePublicity.Shared);
        shared.EnsureSuccessStatusCode();
        var sharedDto = await shared.Content.ReadFromJsonAsync<WorkspaceDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(sharedDto);
        Assert.Equal(WorkspacePublicity.Shared, sharedDto.Publicity);
        Assert.Equal(workspace.Name, sharedDto.Name);

        var access = await client.GetAsync($"/api/workspaceaccess?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        access.EnsureSuccessStatusCode();

        var priv = await SetPublicityAsync(client, workspace.Id, WorkspacePublicity.Private);
        priv.EnsureSuccessStatusCode();
        var privDto = await priv.Content.ReadFromJsonAsync<WorkspaceDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(privDto);
        Assert.Equal(WorkspacePublicity.Private, privDto.Publicity);
    }

    [Fact]
    public async Task Publicity_SameValue_IsIdempotent()
    {
        using var client = CreateOwnerClient();
        var workspace = await CreateWorkspaceAsync(client, "Idem");

        var first = await SetPublicityAsync(client, workspace.Id, WorkspacePublicity.Shared);
        first.EnsureSuccessStatusCode();
        var firstDto = await first.Content.ReadFromJsonAsync<WorkspaceDto>(cancellationToken: TestContext.Current.CancellationToken);

        var second = await SetPublicityAsync(client, workspace.Id, WorkspacePublicity.Shared);
        second.EnsureSuccessStatusCode();
        var secondDto = await second.Content.ReadFromJsonAsync<WorkspaceDto>(cancellationToken: TestContext.Current.CancellationToken);

        Assert.NotNull(firstDto);
        Assert.NotNull(secondDto);
        Assert.Equal(WorkspacePublicity.Shared, secondDto.Publicity);
        Assert.Equal(firstDto.UpdatedAt, secondDto.UpdatedAt);
    }

    [Fact]
    public async Task Publicity_UnknownWorkspace_IsRejected()
    {
        using var client = CreateOwnerClient();
        await CreateWorkspaceAsync(client, "Seed");

        var response = await SetPublicityAsync(client, Guid.NewGuid(), WorkspacePublicity.Shared);

        Assert.True(
            response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Forbidden,
            $"Unexpected status {response.StatusCode}");
    }

    [Fact]
    public async Task Publicity_NonOwner_IsRejected()
    {
        using var ownerClient = CreateOwnerClient();
        var workspace = await CreateWorkspaceAsync(ownerClient, "Foreign");
        using var otherClient = CreateOwnerClient();
        await CreateWorkspaceAsync(otherClient, "Other");

        var response = await SetPublicityAsync(otherClient, workspace.Id, WorkspacePublicity.Shared);

        Assert.True(
            response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Forbidden,
            $"Unexpected status {response.StatusCode}");
    }

    private async Task<Guid> GrantReaderAsync(HttpClient ownerClient, Guid workspaceId)
    {
        var collaboratorId = TestUsers.Id($"user_integration_collab_{Guid.NewGuid():N}");
        await fixture.AddCollaboratorAsync(ownerClient, workspaceId, collaboratorId);
        return collaboratorId;
    }

    [Fact]
    public async Task Publicity_SharedWithMembers_CannotGoPrivateUntilMembersRemoved()
    {
        using var ownerClient = CreateOwnerClient();
        var workspace = await CreateWorkspaceAsync(ownerClient, "Members");
        (await SetPublicityAsync(ownerClient, workspace.Id, WorkspacePublicity.Shared))
            .EnsureSuccessStatusCode();
        var collaboratorId = await GrantReaderAsync(ownerClient, workspace.Id);
        using var collaboratorClient = fixture.CreateClientForUser(collaboratorId);

        var blocked = await SetPublicityAsync(ownerClient, workspace.Id, WorkspacePublicity.Private);
        Assert.Equal(HttpStatusCode.Conflict, blocked.StatusCode);
        var body = await blocked.Content.ReadFromJsonAsync<JsonElement>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(WorkspacePublicityService.WorkspaceHasMembersCode, body.GetProperty("code").GetString());

        // The legacy combined PATCH goes through the same rule.
        var legacy = await ownerClient.PatchAsJsonAsync($"/api/workspace/{workspace.Id}", new PatchWorkspaceRequest { Name = workspace.Name, Publicity = WorkspacePublicity.Private }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Conflict, legacy.StatusCode);

        // Nothing changed: still shared, collaborator still has access.
        var list = await ownerClient.GetFromJsonAsync<List<WorkspaceDto>>("/api/workspace", cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(WorkspacePublicity.Shared, list!.Single(w => w.Id == workspace.Id).Publicity);
        Assert.Equal(
            HttpStatusCode.OK,
            (await collaboratorClient.GetAsync($"/api/board?workspaceId={workspace.Id}", TestContext.Current.CancellationToken)).StatusCode);

        (await ownerClient.DeleteAsync($"/api/workspaceaccess?workspaceId={workspace.Id}&userId={collaboratorId}", TestContext.Current.CancellationToken))
            .EnsureSuccessStatusCode();

        var priv = await SetPublicityAsync(ownerClient, workspace.Id, WorkspacePublicity.Private);
        priv.EnsureSuccessStatusCode();
        var privDto = await priv.Content.ReadFromJsonAsync<WorkspaceDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(WorkspacePublicity.Private, privDto!.Publicity);
    }

    [Fact]
    public async Task Delete_SharedWorkspaceWithMembers_IsAllowed()
    {
        using var ownerClient = CreateOwnerClient();
        await CreateWorkspaceAsync(ownerClient, "Keep");
        var workspace = await CreateWorkspaceAsync(ownerClient, "Delete");
        (await SetPublicityAsync(ownerClient, workspace.Id, WorkspacePublicity.Shared))
            .EnsureSuccessStatusCode();
        var collaboratorId = await GrantReaderAsync(ownerClient, workspace.Id);
        using var collaboratorClient = fixture.CreateClientForUser(collaboratorId);

        var before = await collaboratorClient.GetFromJsonAsync<List<WorkspaceDto>>("/api/workspace", cancellationToken: TestContext.Current.CancellationToken);
        Assert.Contains(before!, w => w.Id == workspace.Id);

        Assert.Equal(
            HttpStatusCode.NoContent,
            (await ownerClient.DeleteAsync($"/api/workspace/{workspace.Id}", TestContext.Current.CancellationToken)).StatusCode);

        var after = await collaboratorClient.GetFromJsonAsync<List<WorkspaceDto>>("/api/workspace", cancellationToken: TestContext.Current.CancellationToken);
        Assert.DoesNotContain(after!, w => w.Id == workspace.Id);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await collaboratorClient.GetAsync($"/api/board?workspaceId={workspace.Id}", TestContext.Current.CancellationToken)).StatusCode);
    }
}
