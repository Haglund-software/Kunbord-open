using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using backend.Features;
using backend.Models;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace backend.Tests.Integration.Endpoints;

/// <summary>
/// <c>PATCH api/item/bulk</c>: names, descriptions and places of several items in one request. Its events are in
/// <see cref="BoardChangesEventTests"/> and its counters in <see cref="ItemCountersTests"/>.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class ItemBulkPatchTests(PostgresIntegrationFixture fixture)
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task ChangesNamesDescriptionsAndOrder_InOneRequest()
    {
        using var owner = NewClient("all");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        // "Stays" shows that the moves run in the order given: the other way around, it would end up between C and A.
        var items = await AddItemsAsync(owner, workspaceId, boards[0], "Stays", "A", "B", "C");
        var other = await AddItemsAsync(owner, workspaceId, boards[1], "D");

        await PatchedAsync(owner, workspaceId,
            new BulkItemPatch { Id = items["C"], Name = " C2 ", TargetBoardId = boards[0] },
            // After one that moved earlier in the list.
            new BulkItemPatch
            {
                Id = items["A"],
                Description = "New text",
                TargetBoardId = boards[0],
                AfterItemId = items["C"],
            },
            new BulkItemPatch { Id = items["B"], TargetBoardId = boards[1], AfterItemId = other["D"] },
            new BulkItemPatch { Id = other["D"], Name = "D2", Description = "" });

        Assert.Equal(
            [(items["C"], "C2", "About C"), (items["A"], "A", "New text"), (items["Stays"], "Stays", "About Stays")],
            await ItemsAsync(owner, workspaceId, boards[0]));
        Assert.Equal(
            [(other["D"], "D2", ""), (items["B"], "B", "About B")],
            await ItemsAsync(owner, workspaceId, boards[1]));
    }

    /// <summary>How the frontend moves the selected cards: each after the one before it.</summary>
    [Fact]
    public async Task MovesItemsFromSeveralBoardsTogether()
    {
        using var owner = NewClient("group");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var first = await AddItemsAsync(owner, workspaceId, boards[0], "A", "B", "C", "D");
        var second = await AddItemsAsync(owner, workspaceId, boards[1], "W", "X", "Y", "Z");
        Guid[] group = [first["B"], first["C"], second["W"], second["Z"]];

        await PatchedAsync(owner, workspaceId, [.. group.Select((id, i) => new BulkItemPatch
        {
            Id = id, TargetBoardId = boards[1], AfterItemId = i == 0 ? second["X"] : group[i - 1],
        })]);

        Assert.Equal(["A", "D"], await NamesAsync(boards[0]));
        Assert.Equal(["X", "B", "C", "W", "Z", "Y"], await NamesAsync(boards[1]));

        async Task<List<string>> NamesAsync(Guid boardId) =>
            [.. (await owner.GetBoardItemsAsync(workspaceId, boardId)).Select(i => i.Name)];
    }

    [Fact]
    public async Task LeavesWhatIsNotGivenAsItIs()
    {
        using var owner = NewClient("partial");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var items = await AddItemsAsync(owner, workspaceId, boards[0], "A", "B");
        (await owner.PatchAsJsonAsync($"/api/item/{items["B"]}",
            new UpdateItemRequest { WorkspaceId = workspaceId, Priority = ItemPriority.High }, Ct)).EnsureSuccessStatusCode();

        await PatchedAsync(owner, workspaceId,
            new BulkItemPatch { Id = items["B"], Name = "B2" }, new BulkItemPatch { Id = items["A"] });

        Assert.Equal(
            [(items["A"], "A", "About A"), (items["B"], "B2", "About B")],
            await ItemsAsync(owner, workspaceId, boards[0]));
        Assert.Equal(ItemPriority.High, (await owner.GetBoardItemsAsync(workspaceId, boards[0]))[1].Priority);
    }

    [Fact]
    public async Task ChangesNothing_WhenOneItemCantBeChanged()
    {
        using var owner = NewClient("none");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var (otherWorkspaceId, otherBoards) = await owner.CreateBoardsAsync();
        var items = await AddItemsAsync(owner, workspaceId, boards[0], "A", "B");
        var elsewhere = await AddItemsAsync(owner, otherWorkspaceId, otherBoards[0], "Elsewhere");
        var before = await ItemsAsync(owner, workspaceId, boards[0]);
        var sent = fixture.Factory.Services.GetRequiredService<SentRealtimeEvents>();
        var sentBefore = sent.For(workspaceId).Count;
        // Fine by itself, and done before the one that fails.
        var good = new BulkItemPatch { Id = items["B"], Name = "Lost", TargetBoardId = boards[0] };

        await FailsAsync(HttpStatusCode.NotFound, new BulkItemPatch { Id = Guid.NewGuid(), Name = "Unknown" });
        await FailsAsync(HttpStatusCode.NotFound, new BulkItemPatch { Id = elsewhere["Elsewhere"], Name = "Not here" });
        await FailsAsync(HttpStatusCode.BadRequest, new BulkItemPatch { Id = items["A"], Name = "  " });
        await FailsAsync(HttpStatusCode.BadRequest, new BulkItemPatch { Id = items["A"], TargetBoardId = Guid.NewGuid() });
        await FailsAsync(HttpStatusCode.BadRequest, new BulkItemPatch { Id = items["A"], TargetBoardId = otherBoards[0] });
        // That item is on another board.
        await FailsAsync(HttpStatusCode.BadRequest,
            new BulkItemPatch { Id = items["A"], TargetBoardId = boards[1], AfterItemId = items["B"] });

        Assert.Equal(before, await ItemsAsync(owner, workspaceId, boards[0]));
        Assert.Equal(
            [(elsewhere["Elsewhere"], "Elsewhere", "About Elsewhere")],
            await ItemsAsync(owner, otherWorkspaceId, otherBoards[0]));
        Assert.Equal(sentBefore, sent.For(workspaceId).Count);

        async Task FailsAsync(HttpStatusCode expected, BulkItemPatch bad) =>
            Assert.Equal(expected, (await owner.BulkPatchItemsAsync(workspaceId, good, bad)).StatusCode);
    }

    [Fact]
    public async Task RefusesRequestsThatMakeNoSense()
    {
        using var owner = NewClient("invalid");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var id = (await AddItemsAsync(owner, workspaceId, boards[0], "A"))["A"];

        await RefusedAsync();
        await RefusedAsync(new BulkItemPatch { Id = id, Name = "One" }, new BulkItemPatch { Id = id, Name = "Two" });
        await RefusedAsync(new BulkItemPatch { Id = id, TargetBoardId = boards[0], AfterItemId = id });
        await RefusedAsync(new BulkItemPatch { Id = id, AfterItemId = Guid.NewGuid() });
        await RefusedAsync(new BulkItemPatch { Id = id, Name = new string('x', 41) });
        await RefusedAsync(new BulkItemPatch { Id = id, Description = new string('x', 201) });
        await RefusedAsync(new BulkItemPatch { Id = id, Name = "Fine" }, null!);
        await RefusedAsync([.. Enumerable.Range(0, 101).Select(_ => new BulkItemPatch { Id = Guid.NewGuid() })]);

        Assert.Equal([(id, "A", "About A")], await ItemsAsync(owner, workspaceId, boards[0]));

        async Task RefusedAsync(params BulkItemPatch[] items) =>
            Assert.Equal(HttpStatusCode.BadRequest, (await owner.BulkPatchItemsAsync(workspaceId, items)).StatusCode);
    }

    [Fact]
    public async Task NeedsEditPermission()
    {
        using var owner = NewClient("owner");
        var (workspaceId, boards) = await owner.CreateBoardsAsync(WorkspacePublicity.Shared);
        var id = (await AddItemsAsync(owner, workspaceId, boards[0], "A"))["A"];
        var readerId = TestUsers.Id($"user_bulk_patch_reader_{Guid.NewGuid():N}");
        using var reader = fixture.CreateClientForUser(readerId);
        await fixture.AddCollaboratorAsync(owner, workspaceId, readerId, WorkspacePermission.Read, Ct);
        using var stranger = NewClient("stranger");
        var patch = new BulkItemPatch { Id = id, Name = "Denied" };

        Assert.Equal(HttpStatusCode.Forbidden, (await reader.BulkPatchItemsAsync(workspaceId, patch)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.BulkPatchItemsAsync(workspaceId, patch)).StatusCode);
        Assert.Equal([(id, "A", "About A")], await ItemsAsync(owner, workspaceId, boards[0]));
    }

    [Fact]
    public async Task LogsEachEditedItem_AndTheMovesOnce()
    {
        using var owner = NewClient("log");
        var (workspaceId, boards) = await owner.CreateBoardsAsync(WorkspacePublicity.Shared);
        var items = await AddItemsAsync(owner, workspaceId, boards[0], "A", "B", "C");
        (await owner.PatchAsJsonAsync($"/api/workspacesettings/logging?workspaceId={workspaceId}",
            new PatchLoggingRequest { LogRetentionDays = 7 }, Ct)).EnsureSuccessStatusCode();
        BulkItemPatch[] patches =
        [
            new() { Id = items["C"], Name = "C2", Description = "New text", TargetBoardId = boards[1] },
            new() { Id = items["B"], TargetBoardId = boards[1] },
            // Nothing to log: that is its name already.
            new() { Id = items["A"], Name = "A" },
        ];

        await PatchedAsync(owner, workspaceId, patches);

        var log = await LogAsync();
        var edit = Assert.Single(log, e => IsAction(e, WorkspaceLogAction.ItemUpdated));
        Assert.Equal(items["C"], edit.GetProperty("entityId").GetGuid());
        var changes = edit.GetProperty("payload").GetProperty("changes");
        Assert.Equal(["C", "C2"], Strings(changes.GetProperty("name")));
        Assert.True(changes.GetProperty("descriptionChanged").GetBoolean());
        var move = Assert.Single(log, e => IsAction(e, WorkspaceLogAction.ItemsMoved)).GetProperty("payload");
        Assert.Equal(2, move.GetProperty("count").GetInt32());
        Assert.Equal(["C2", "B"], Strings(move.GetProperty("names")));
        Assert.Equal(await BoardNameAsync(boards[1]), move.GetProperty("toBoard").GetString());

        // To two boards: the entry can't name one.
        await PatchedAsync(owner, workspaceId,
            new BulkItemPatch { Id = items["C"], TargetBoardId = boards[0] },
            new BulkItemPatch { Id = items["B"], TargetBoardId = boards[2] });
        var latest = (await LogAsync()).First(e => IsAction(e, WorkspaceLogAction.ItemsMoved)).GetProperty("payload");
        Assert.False(latest.TryGetProperty("toBoard", out _));

        async Task<List<JsonElement>> LogAsync() =>
            [.. (await JsonAsync(owner, $"/api/workspacelogs?workspaceId={workspaceId}&limit=50")).GetProperty("items").EnumerateArray()];

        async Task<string?> BoardNameAsync(Guid id) =>
            (await JsonAsync(owner, $"/api/board/names?workspaceId={workspaceId}")).EnumerateArray()
            .Single(b => b.GetProperty("id").GetGuid() == id).GetProperty("name").GetString();

        static bool IsAction(JsonElement entry, WorkspaceLogAction action) =>
            entry.GetProperty("action").GetString() == action.ToString();

        static IEnumerable<string?> Strings(JsonElement array) => array.EnumerateArray().Select(e => e.GetString());
    }

    private HttpClient NewClient(string test) =>
        fixture.CreateClientForUser(TestUsers.Id($"user_bulk_patch_{test}_{Guid.NewGuid():N}"));

    /// <summary>Items in this order on the board, as "About &lt;name&gt;". Returns their ids by name.</summary>
    private static async Task<Dictionary<string, Guid>> AddItemsAsync(
        HttpClient owner, Guid workspaceId, Guid boardId, params string[] names)
    {
        Dictionary<string, Guid> ids = [];
        // Each new item goes on top.
        foreach (var name in names.Reverse())
            ids[name] = await owner.AddItemAsync(workspaceId, boardId, name, $"About {name}");
        return ids;
    }

    private static async Task PatchedAsync(HttpClient client, Guid workspaceId, params BulkItemPatch[] items) =>
        Assert.Equal(HttpStatusCode.NoContent, (await client.BulkPatchItemsAsync(workspaceId, items)).StatusCode);

    private static async Task<List<(Guid Id, string Name, string Description)>> ItemsAsync(
        HttpClient client, Guid workspaceId, Guid boardId) =>
        (await client.GetBoardItemsAsync(workspaceId, boardId)).ConvertAll(i => (i.Id, i.Name, i.Description));

    private static async Task<JsonElement> JsonAsync(HttpClient client, string url)
    {
        var response = await client.GetAsync(url, Ct);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>(Ct);
    }
}
