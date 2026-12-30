using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using backend.Features;
using backend.Models;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Xunit;

namespace backend.Tests.Integration.Endpoints;

/// <summary>The board list without items (<c>api/board/names</c>), and the items of one board at a time.</summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class BoardReadTests(PostgresIntegrationFixture fixture)
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Names_AreInBoardOrder_WithWhatAColumnShows_AndNoItems()
    {
        var (_, owner) = NewUser("owner");
        using var _ = owner;
        var (workspaceId, boards) = await CreateWorkspaceAsync(owner);
        await AddItemAsync(owner, workspaceId, boards[0], "Item");
        (await owner.PatchAsJsonAsync($"/api/board/{boards[0]}",
            new UpdateBoardRequest { WorkspaceId = workspaceId, Name = "Moved", Description = "Now last" }, Ct))
            .EnsureSuccessStatusCode();
        (await owner.PutAsJsonAsync($"/api/board/move/{boards[0]}",
            new MoveBoardRequest { WorkspaceId = workspaceId, AfterBoardId = boards[2] }, Ct)).EnsureSuccessStatusCode();

        var names = await JsonAsync(owner, NamesUrl(workspaceId));

        Assert.Equal([boards[1], boards[2], boards[0]], Ids(names));
        var last = names[2];
        Assert.Equal("Moved", last.GetProperty("name").GetString());
        Assert.Equal("Now last", last.GetProperty("description").GetString());
        Assert.Equal(boards[2], last.GetProperty("previousBoard").GetGuid());
        Assert.StartsWith("#", last.GetProperty("boardColor").GetProperty("hexCode").GetString());
        Assert.All(names.EnumerateArray(), b => Assert.False(b.TryGetProperty("items", out JsonElement _)));
    }

    [Fact]
    public async Task Items_AreOneBoardsItems_InOrder()
    {
        var (_, owner) = NewUser("owner");
        using var _ = owner;
        var (workspaceId, boards) = await CreateWorkspaceAsync(owner);
        // Each new item goes on top.
        var c = await AddItemAsync(owner, workspaceId, boards[0], "C");
        var b = await AddItemAsync(owner, workspaceId, boards[0], "B");
        var a = await AddItemAsync(owner, workspaceId, boards[0], "A");
        var other = await AddItemAsync(owner, workspaceId, boards[1], "Other");
        (await owner.PutAsJsonAsync($"/api/item/{a}/move",
            new MoveUserItemRequest { WorkspaceId = workspaceId, TargetBoardId = boards[0], AfterItemId = b }, Ct))
            .EnsureSuccessStatusCode();

        var first = await JsonAsync(owner, ItemsUrl(workspaceId, boards[0]));

        Assert.Equal([b, a, c], Ids(first));
        Assert.Equal("A", first[1].GetProperty("name").GetString());
        Assert.Equal("About A", first[1].GetProperty("description").GetString());
        Assert.Equal(b, first[1].GetProperty("previousItem").GetGuid());
        Assert.Equal([other], Ids(await JsonAsync(owner, ItemsUrl(workspaceId, boards[1]))));
        Assert.Empty(Ids(await JsonAsync(owner, ItemsUrl(workspaceId, boards[2]))));
    }

    [Fact]
    public async Task NamesAndItems_AddUpToTheOldBoardsResponse()
    {
        var (_, owner) = NewUser("owner");
        using var _ = owner;
        var (workspaceId, boards) = await CreateWorkspaceAsync(owner);
        foreach (var board in boards)
            foreach (var name in new[] { "One", "Two" })
                await AddItemAsync(owner, workspaceId, board, name);

        var old = await JsonAsync(owner, $"/api/board?workspaceId={workspaceId}");
        var names = await JsonAsync(owner, NamesUrl(workspaceId));

        Assert.Equal(boards, Ids(old));
        Assert.Equal(boards, Ids(names));
        for (var i = 0; i < boards.Count; i++)
        {
            foreach (var property in names[i].EnumerateObject())
                Assert.Equal(old[i].GetProperty(property.Name).GetRawText(), property.Value.GetRawText());
            var items = await JsonAsync(owner, ItemsUrl(workspaceId, boards[i]));
            Assert.Equal(2, items.GetArrayLength());
            Assert.Equal(old[i].GetProperty("items").GetRawText(), items.GetRawText());
        }
    }

    [Fact]
    public async Task Items_AreNotFound_ForABoardOutsideTheWorkspace()
    {
        var (_, owner) = NewUser("owner");
        using var _ = owner;
        var (workspaceId, _) = await CreateWorkspaceAsync(owner);
        var (otherWorkspaceId, otherBoards) = await CreateWorkspaceAsync(owner);
        await AddItemAsync(owner, otherWorkspaceId, otherBoards[0], "Elsewhere");

        // The caller may read both workspaces, but the board has to be in the one they name.
        Assert.Equal(HttpStatusCode.NotFound, await StatusAsync(owner, ItemsUrl(workspaceId, otherBoards[0])));
        Assert.Equal(HttpStatusCode.NotFound, await StatusAsync(owner, ItemsUrl(workspaceId, Guid.NewGuid())));
    }

    [Fact]
    public async Task NamesAndItems_NeedAccessToTheWorkspace()
    {
        var (_, owner) = NewUser("owner");
        var (readerId, reader) = NewUser("reader");
        var (_, stranger) = NewUser("stranger");
        using var _ = owner;
        using var __ = reader;
        using var ___ = stranger;
        using var anonymous = fixture.Factory.CreateClient();
        var (workspaceId, boards) = await CreateWorkspaceAsync(owner, WorkspacePublicity.Shared);
        await fixture.AddCollaboratorAsync(owner, workspaceId, readerId, ct: Ct);

        foreach (var url in new[] { NamesUrl(workspaceId), ItemsUrl(workspaceId, boards[0]) })
        {
            Assert.Equal(HttpStatusCode.OK, await StatusAsync(reader, url));
            Assert.Equal(HttpStatusCode.NotFound, await StatusAsync(stranger, url));
            Assert.Equal(HttpStatusCode.Unauthorized, await StatusAsync(anonymous, url));
        }
    }

    [Fact]
    public async Task Items_ShowNoAssignee_OnceTheWorkspaceIsPrivate()
    {
        var (ownerId, owner) = NewUser("owner");
        using var _ = owner;
        var (workspaceId, boards) = await CreateWorkspaceAsync(owner, WorkspacePublicity.Shared);
        await AddItemAsync(owner, workspaceId, boards[0], "Mine", ownerId);

        var shared = (await JsonAsync(owner, ItemsUrl(workspaceId, boards[0])))[0];
        Assert.Equal(ownerId, shared.GetProperty("assigneeUserId").GetGuid());

        (await owner.PutAsJsonAsync($"/api/workspace/{workspaceId}/publicity",
            new ChangeWorkspacePublicityRequest { Publicity = WorkspacePublicity.Private }, Ct)).EnsureSuccessStatusCode();

        var item = (await JsonAsync(owner, ItemsUrl(workspaceId, boards[0])))[0];
        Assert.Equal(JsonValueKind.Null, item.GetProperty("assigneeUserId").ValueKind);
        Assert.False(item.GetProperty("assigneeIsFormer").GetBoolean());
    }

    private static string NamesUrl(Guid workspaceId) => $"/api/board/names?workspaceId={workspaceId}";

    private static string ItemsUrl(Guid workspaceId, Guid boardId) =>
        $"/api/board/{boardId}/items?workspaceId={workspaceId}";

    private (Guid Id, HttpClient Client) NewUser(string role)
    {
        var id = TestUsers.Id($"user_board_read_{role}_{Guid.NewGuid():N}");
        return (id, fixture.CreateClientForUser(id));
    }

    /// <summary>A workspace with the three template boards, whose ids come back in board order.</summary>
    private static async Task<(Guid WorkspaceId, List<Guid> BoardIds)> CreateWorkspaceAsync(
        HttpClient owner, WorkspacePublicity publicity = WorkspacePublicity.Private)
    {
        var created = await owner.PostAsJsonAsync("/api/workspace",
            new CreateWorkspaceRequest { Name = $"Reads {Guid.NewGuid():N}"[..24], Publicity = publicity }, Ct);
        created.EnsureSuccessStatusCode();
        var workspaceId = (await created.Content.ReadFromJsonAsync<JsonElement>(Ct)).GetProperty("id").GetGuid();

        var template = await owner.PostAsJsonAsync("/api/board/template",
            new CreateBoardTemplateRequest { WorkspaceId = workspaceId, TemplateId = "three" }, Ct);
        template.EnsureSuccessStatusCode();
        return (workspaceId, Ids(await template.Content.ReadFromJsonAsync<JsonElement>(Ct)));
    }

    private static async Task<Guid> AddItemAsync(
        HttpClient client, Guid workspaceId, Guid boardId, string name, Guid? assigneeUserId = null)
    {
        var id = Guid.CreateVersion7();
        (await client.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = id,
            Name = name,
            Description = $"About {name}",
            WorkspaceId = workspaceId,
            BoardId = boardId,
            AssigneeUserId = assigneeUserId,
        }, Ct)).EnsureSuccessStatusCode();
        return id;
    }

    private static List<Guid> Ids(JsonElement list) =>
        [.. list.EnumerateArray().Select(entry => entry.GetProperty("id").GetGuid())];

    private static async Task<HttpStatusCode> StatusAsync(HttpClient client, string url) =>
        (await client.GetAsync(url, Ct)).StatusCode;

    private static async Task<JsonElement> JsonAsync(HttpClient client, string url)
    {
        var response = await client.GetAsync(url, Ct);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>(Ct);
    }
}
