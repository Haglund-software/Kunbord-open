using System.Net;
using System.Net.Http.Json;
using backend.Features;
using backend.Models;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Xunit;

namespace backend.Tests.Integration.Endpoints;

/// <summary>The item counts on the cards in the workspace settings.</summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class WorkspaceItemCountTests(PostgresIntegrationFixture fixture)
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task CountsTheItemsOnEveryBoard_InEachWorkspaceOfTheCaller()
    {
        using var owner = fixture.CreateClientForUser($"user_count_owner_{Guid.NewGuid():N}");
        var busy = await CreateWorkspaceAsync(owner, "Busy", WorkspacePublicity.Shared);
        var empty = await CreateWorkspaceAsync(owner, "Empty", WorkspacePublicity.Private);
        var boards = await CreateBoardsAsync(owner, busy);
        await CreateItemAsync(owner, busy, boards[0].Id);
        await CreateItemAsync(owner, busy, boards[0].Id);
        var archived = await CreateItemAsync(owner, busy, boards[1].Id);

        var memberId = TestUsers.Id($"user_count_member_{Guid.NewGuid():N}");
        using var member = fixture.CreateClientForUser(memberId);
        await fixture.AddCollaboratorAsync(owner, busy, memberId, WorkspacePermission.Read, Ct);

        Assert.Equal(new() { [busy] = 3, [empty] = 0 }, await CountsAsync(owner));
        Assert.Equal(new() { [busy] = 3 }, await CountsAsync(member));

        // Not cached, so the next answer is up to date. An archived item is no longer on a board.
        (await owner.PostAsJsonAsync("/api/archive", new ArchiveItemRequest { WorkspaceId = busy, ItemId = archived }, Ct))
            .EnsureSuccessStatusCode();
        Assert.Equal(new() { [busy] = 2 }, await CountsAsync(member));
    }

    [Fact]
    public async Task NeedsASignedInUser()
    {
        using var anonymous = fixture.Factory.CreateClient();

        var response = await anonymous.GetAsync("/api/workspace/item-counts", Ct);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    private static async Task<Dictionary<Guid, int>> CountsAsync(HttpClient client)
    {
        var counts = await client.GetFromJsonAsync<List<WorkspaceItemCountDto>>("/api/workspace/item-counts", Ct);
        Assert.NotNull(counts);
        return counts.ToDictionary(c => c.WorkspaceId, c => c.ItemCount);
    }

    private static async Task<Guid> CreateWorkspaceAsync(HttpClient client, string name, WorkspacePublicity publicity)
    {
        var response = await client.PostAsJsonAsync(
            "/api/workspace", new CreateWorkspaceRequest { Name = name, Publicity = publicity }, Ct);
        response.EnsureSuccessStatusCode();
        var workspace = await response.Content.ReadFromJsonAsync<WorkspaceDto>(Ct);
        Assert.NotNull(workspace);
        return workspace.Id;
    }

    private static async Task<List<BoardDto>> CreateBoardsAsync(HttpClient client, Guid workspaceId)
    {
        var response = await client.PostAsJsonAsync(
            "/api/board/template", new CreateBoardTemplateRequest { WorkspaceId = workspaceId, TemplateId = "three" }, Ct);
        response.EnsureSuccessStatusCode();
        var boards = await response.Content.ReadFromJsonAsync<List<BoardDto>>(Ct);
        Assert.NotNull(boards);
        return boards;
    }

    private static async Task<Guid> CreateItemAsync(HttpClient client, Guid workspaceId, Guid boardId)
    {
        var id = Guid.CreateVersion7();
        (await client.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = id,
            Name = "Counted",
            WorkspaceId = workspaceId,
            BoardId = boardId,
        }, Ct)).EnsureSuccessStatusCode();
        return id;
    }
}
