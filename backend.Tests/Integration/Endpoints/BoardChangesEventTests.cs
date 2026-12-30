using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using backend.Features;
using backend.Models;
using backend.SignalR;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace backend.Tests.Integration.Endpoints;

/// <summary>
/// Every write that changes items names the boards they are on in <c>BoardChanges</c>. Only one that also changes the boards
/// themselves, the categories or the archive sends <c>BoardData</c>.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class BoardChangesEventTests(PostgresIntegrationFixture fixture)
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private SentRealtimeEvents Sent => fixture.Factory.Services.GetRequiredService<SentRealtimeEvents>();

    [Fact]
    public async Task OneItem_NamesItsBoard_AndBothBoardsWhenItMoves()
    {
        using var owner = NewClient("single");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var item = Guid.CreateVersion7();

        await AssertItemsChangedAsync(workspaceId, [boards[0]], () => owner.PostAsJsonAsync("/api/item",
            new CreateItemRequest { Id = item, Name = "Item", WorkspaceId = workspaceId, BoardId = boards[0] }, Ct));
        await owner.AddItemAsync(workspaceId, boards[0]);

        await AssertItemsChangedAsync(workspaceId, [boards[0]], () => owner.PatchItemAsync(item,
            new UpdateItemRequest { WorkspaceId = workspaceId, Name = "Renamed" }));
        await AssertItemsChangedAsync(workspaceId, [boards[0]], () => owner.MoveItemAsync(workspaceId, item, boards[0]));
        await AssertItemsChangedAsync(workspaceId, [boards[0], boards[1]], () => owner.MoveItemAsync(workspaceId, item, boards[1]));
        await AssertItemsChangedAsync(workspaceId, [boards[1], boards[2]], () => owner.PatchItemAsync(item,
            new UpdateItemRequest { WorkspaceId = workspaceId, Name = "Again", TargetBoardId = boards[2] }));
    }

    [Fact]
    public async Task BulkChanges_NameEveryBoardWithOneOfTheItems()
    {
        using var owner = NewClient("bulk");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        List<Guid> items =
        [
            await owner.AddItemAsync(workspaceId, boards[0]),
            await owner.AddItemAsync(workspaceId, boards[0]),
            await owner.AddItemAsync(workspaceId, boards[1]),
        ];
        var category = await owner.AddCategoryAsync(workspaceId);

        await AssertItemsChangedAsync(workspaceId, [boards[0], boards[1]], () => owner.PutAsJsonAsync("/api/item/category/bulk",
            new BulkChangeCategoryRequest { WorkspaceId = workspaceId, ItemIds = items, CategoryId = category }, Ct));
        await AssertItemsChangedAsync(workspaceId, [boards[0]], () => owner.PutAsJsonAsync("/api/item/prio/bulk",
            new BulkChangePrio { WorkspaceId = workspaceId, ItemIds = items[..2], NewPriority = ItemPriority.High }, Ct));
        await AssertItemsChangedAsync(workspaceId, [boards[1], boards[2]], () => owner.PutAsJsonAsync("/api/item/move/bulk",
            new BulkMoveRequest
            {
                WorkspaceId = workspaceId,
                Moves = [new BulkMoveItem { ItemId = items[2], TargetBoardId = boards[2] }],
            }, Ct));
    }

    [Fact]
    public async Task ABulkPatch_NamesTheBoardsOfItsItems_AndWhereTheyWent()
    {
        using var owner = NewClient("bulk_patch");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var first = await owner.AddItemAsync(workspaceId, boards[0]);
        var second = await owner.AddItemAsync(workspaceId, boards[1]);

        await AssertItemsChangedAsync(workspaceId, [boards[0], boards[1]], () => owner.BulkPatchItemsAsync(workspaceId,
            new BulkItemPatch { Id = first, Name = "Renamed" }, new BulkItemPatch { Id = second, Description = "New text" }));
        await AssertItemsChangedAsync(workspaceId, [boards[0], boards[1], boards[2]], () => owner.BulkPatchItemsAsync(workspaceId,
            new BulkItemPatch { Id = first, Name = "Again" }, new BulkItemPatch { Id = second, TargetBoardId = boards[2] }));
    }

    [Fact]
    public async Task ArchivingAndRestoring_NameTheBoards_AndChangesInsideTheArchiveNone()
    {
        using var owner = NewClient("archive");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var a = await owner.AddItemAsync(workspaceId, boards[0]);
        var b = await owner.AddItemAsync(workspaceId, boards[0]);
        var c = await owner.AddItemAsync(workspaceId, boards[1]);
        var archivedOnly = Guid.CreateVersion7();

        await AssertChangedAsync(workspaceId, [boards[0]], () => owner.PostAsJsonAsync("/api/archive",
            new ArchiveItemRequest { WorkspaceId = workspaceId, ItemId = a }, Ct));
        await AssertChangedAsync(workspaceId, [boards[0], boards[1]], () => owner.PostAsJsonAsync("/api/archive/bulk",
            new ArchiveItemsRequest { WorkspaceId = workspaceId, ItemIds = [b, c] }, Ct));
        await AssertChangedAsync(workspaceId, [boards[2]], () => owner.PostAsJsonAsync("/api/archive/restore",
            new RestoreArchivedItemsRequest { WorkspaceId = workspaceId, BoardId = boards[2], ItemIds = [a, b] }, Ct));
        await AssertChangedAsync(workspaceId, [boards[2]], () =>
            owner.DeleteAsync($"/api/board/{boards[2]}/items?workspaceId={workspaceId}", Ct));

        await AssertChangedAsync(workspaceId, [], () => owner.PostAsJsonAsync("/api/archive/items",
            new CreateArchivedItemRequest { Id = archivedOnly, WorkspaceId = workspaceId, Name = "Archived" }, Ct));
        await AssertChangedAsync(workspaceId, [], () => owner.SendAsync(
            new HttpRequestMessage(HttpMethod.Delete, "/api/archive/bulk")
            {
                Content = JsonContent.Create(
                    new DeleteArchivedItemsRequest { WorkspaceId = workspaceId, ItemIds = [archivedOnly] }),
            }, Ct));
    }

    [Fact]
    public async Task ChangesToTheBoardsThemselves_NameNoBoard()
    {
        using var owner = NewClient("boards");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        await owner.AddItemAsync(workspaceId, boards[0]);

        await AssertChangedAsync(workspaceId, [], () => owner.PostAsJsonAsync("/api/board",
            new CreateBoardRequest { WorkspaceId = workspaceId, Name = "Fourth" }, Ct));
        await AssertChangedAsync(workspaceId, [], () => owner.PatchAsJsonAsync($"/api/board/{boards[0]}",
            new UpdateBoardRequest { WorkspaceId = workspaceId, Name = "Renamed" }, Ct));
        await AssertChangedAsync(workspaceId, [], () => owner.PutAsJsonAsync($"/api/board/move/{boards[0]}",
            new MoveBoardRequest { WorkspaceId = workspaceId, AfterBoardId = boards[1] }, Ct));
        await AssertChangedAsync(workspaceId, [], () =>
            owner.DeleteAsync($"/api/board/{boards[2]}?workspaceId={workspaceId}", Ct));
    }

    [Fact]
    public async Task ACategory_NamesTheBoardsThatUsedIt_OnlyWhenItIsDeleted()
    {
        using var owner = NewClient("category");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var category = Guid.Empty;

        await AssertChangedAsync(workspaceId, [], async () =>
        {
            var created = await owner.PostAsJsonAsync(
                $"/api/category?workspaceId={workspaceId}", new CategoryRequest { Name = "Bug" }, Ct);
            category = (await created.Content.ReadFromJsonAsync<CategoryDto>(Ct))!.Id;
            return created;
        });
        await owner.AddItemAsync(workspaceId, boards[0], categoryId: category);
        await owner.AddItemAsync(workspaceId, boards[1]);
        await owner.AddItemAsync(workspaceId, boards[2], categoryId: category);

        await AssertChangedAsync(workspaceId, [], () => owner.PatchAsJsonAsync(
            $"/api/category/{category}?workspaceId={workspaceId}", new CategoryRequest { Name = "Bugs" }, Ct));
        await AssertChangedAsync(workspaceId, [boards[0], boards[2]], () =>
            owner.DeleteAsync($"/api/category/{category}?workspaceId={workspaceId}", Ct));
    }

    [Fact]
    public async Task ADeletedAccount_NamesTheBoardsWithItemsAssignedToIt()
    {
        using var owner = NewClient("account");
        var (workspaceId, boards) = await owner.CreateBoardsAsync(WorkspacePublicity.Shared);
        var memberId = TestUsers.Id($"user_board_changes_member_{Guid.NewGuid():N}");
        using var member = fixture.CreateClientForUser(memberId);
        await fixture.AddCollaboratorAsync(owner, workspaceId, memberId, WorkspacePermission.Edit, Ct);
        await owner.AddItemAsync(workspaceId, boards[0]);
        await owner.AddItemAsync(workspaceId, boards[1], assigneeUserId: memberId);

        await AssertChangedAsync(workspaceId, [boards[1]], () => member.DeleteAsync("/api/user/me", Ct));
    }

    [Fact]
    public async Task AFailedChange_SendsNothing()
    {
        using var owner = NewClient("failed");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var item = await owner.AddItemAsync(workspaceId, boards[0]);
        var before = Sent.For(workspaceId).Count;

        Assert.Equal(HttpStatusCode.BadRequest, (await owner.MoveItemAsync(workspaceId, item, Guid.NewGuid())).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await owner.MoveItemAsync(workspaceId, Guid.NewGuid(), boards[1])).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PatchItemAsync(item,
            new UpdateItemRequest { WorkspaceId = workspaceId, Name = "Lost", TargetBoardId = Guid.NewGuid() })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await owner.PutAsJsonAsync("/api/item/prio/bulk", new BulkChangePrio
        {
            WorkspaceId = workspaceId,
            ItemIds = [item, Guid.NewGuid()],
            NewPriority = ItemPriority.High,
        }, Ct)).StatusCode);

        Assert.Equal(before, Sent.For(workspaceId).Count);
    }

    [Fact]
    public async Task AMove_NamesTheBoardTheItemReallyLeft_WhenSomeoneElseMovedItFirst()
    {
        using var owner = NewClient("move_race");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var item = await owner.AddItemAsync(workspaceId, boards[0]);

        await using var other = await MovedBySomeoneElseAsync(workspaceId, item, boards[1]);

        await AssertItemsChangedAsync(workspaceId, [boards[1], boards[2]], async () =>
        {
            var move = owner.MoveItemAsync(workspaceId, item, boards[2]);
            await other.WaitUntilItBlocksAsync(move);
            await other.CommitAsync();
            return await move;
        });
    }

    [Fact]
    public async Task ABulkPatch_NamesTheBoardTheItemReallyLeft_WhenSomeoneElseMovedItFirst()
    {
        using var owner = NewClient("bulk_patch_race");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var item = await owner.AddItemAsync(workspaceId, boards[0]);

        await using var other = await MovedBySomeoneElseAsync(workspaceId, item, boards[1]);

        await AssertItemsChangedAsync(workspaceId, [boards[1], boards[2]], async () =>
        {
            var patch = owner.BulkPatchItemsAsync(workspaceId, new BulkItemPatch { Id = item, TargetBoardId = boards[2] });
            await other.WaitUntilItBlocksAsync(patch);
            await other.CommitAsync();
            return await patch;
        });
    }

    [Fact]
    public async Task AnEdit_NamesTheBoardTheItemIsOn_WhenSomeoneElseMovedItFirst()
    {
        using var owner = NewClient("edit_race");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var item = await owner.AddItemAsync(workspaceId, boards[0]);

        await using var other = await MovedBySomeoneElseAsync(workspaceId, item, boards[1]);

        await AssertItemsChangedAsync(workspaceId, [boards[1]], async () =>
        {
            var edit = owner.PatchItemAsync(item,
                new UpdateItemRequest { WorkspaceId = workspaceId, Name = "Renamed" });
            await other.WaitUntilItBlocksAsync(edit);
            await other.CommitAsync();
            return await edit;
        });
    }

    [Fact]
    public async Task ADeletedCategory_NamesTheBoardTheItemIsOn_WhenSomeoneElseMovedItFirst()
    {
        using var owner = NewClient("category_race");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var category = await owner.AddCategoryAsync(workspaceId);
        var item = await owner.AddItemAsync(workspaceId, boards[0], categoryId: category);

        await using var other = await MovedBySomeoneElseAsync(workspaceId, item, boards[1]);

        await AssertChangedAsync(workspaceId, [boards[1]], async () =>
        {
            var deletion = owner.DeleteAsync($"/api/category/{category}?workspaceId={workspaceId}", Ct);
            await other.WaitUntilItBlocksAsync(deletion);
            await other.CommitAsync();
            return await deletion;
        });
    }

    [Fact]
    public async Task ACategoryDelete_TriesAgain_WhenItCollidesWithAMove()
    {
        using var owner = NewClient("category_collision");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var category = await owner.AddCategoryAsync(workspaceId);
        var item = await owner.AddItemAsync(workspaceId, boards[0], categoryId: category);

        await using var move = await HoldRowAsync("Items", item);

        await AssertChangedAsync(workspaceId, [boards[1]], async () =>
        {
            var deletion = owner.DeleteAsync($"/api/category/{category}?workspaceId={workspaceId}", Ct);
            await move.WaitUntilItBlocksAsync(deletion);
            // Now each waits for the other: the delete for the item, and the move for the category.
            await move.ExecuteAsync("SELECT public.move_private_item($1, $2, $3)", item, boards[1], workspaceId);
            await move.CommitAsync();
            return await deletion;
        });
    }

    [Fact]
    public async Task AnEdit_TriesAgain_WhenItCollides()
    {
        using var owner = NewClient("edit_collision");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var category = await owner.AddCategoryAsync(workspaceId);
        var item = await owner.AddItemAsync(workspaceId, boards[0]);

        await using var other = await HoldRowAsync("Categories", category);

        await AssertItemsChangedAsync(workspaceId, [boards[0]], async () =>
        {
            var edit = owner.PatchItemAsync(item,
                new UpdateItemRequest { WorkspaceId = workspaceId, CategoryId = category });
            await other.WaitUntilItBlocksAsync(edit);
            // Now each waits for the other: the edit for the category, and this for the item.
            await other.ExecuteAsync("""SELECT 1 FROM "Items" WHERE "Id" = $1 FOR UPDATE""", item);
            await other.CommitAsync();
            return await edit;
        });
    }

    [Fact]
    public async Task ADeletedAccount_NamesTheBoardTheItemIsOn_WhenSomeoneElseMovedItFirst()
    {
        using var owner = NewClient("account_race");
        var (workspaceId, boards) = await owner.CreateBoardsAsync(WorkspacePublicity.Shared);
        var memberId = TestUsers.Id($"user_board_changes_leaving_{Guid.NewGuid():N}");
        using var member = fixture.CreateClientForUser(memberId);
        await fixture.AddCollaboratorAsync(owner, workspaceId, memberId, WorkspacePermission.Edit, Ct);
        var item = await owner.AddItemAsync(workspaceId, boards[0], assigneeUserId: memberId);

        await using var other = await MovedBySomeoneElseAsync(workspaceId, item, boards[1]);

        await AssertChangedAsync(workspaceId, [boards[1]], async () =>
        {
            var deletion = member.DeleteAsync("/api/user/me", Ct);
            await other.WaitUntilItBlocksAsync(deletion);
            await other.CommitAsync();
            return await deletion;
        });
    }

    /// <summary>
    /// Runs a successful request and checks that it sent one <c>BoardData</c>, and one <c>BoardChanges</c> with exactly
    /// these boards, or none when <paramref name="boardIds"/> is empty.
    /// </summary>
    private Task AssertChangedAsync(
        Guid workspaceId, IReadOnlyCollection<Guid> boardIds, Func<Task<HttpResponseMessage>> request) =>
        AssertSentAsync(workspaceId, boardIds, boardData: 1, request);

    /// <summary>The same for a request that changes only items: it sends no <c>BoardData</c>.</summary>
    private Task AssertItemsChangedAsync(
        Guid workspaceId, IReadOnlyCollection<Guid> boardIds, Func<Task<HttpResponseMessage>> request) =>
        AssertSentAsync(workspaceId, boardIds, boardData: 0, request);

    private async Task AssertSentAsync(
        Guid workspaceId, IReadOnlyCollection<Guid> boardIds, int boardData, Func<Task<HttpResponseMessage>> request)
    {
        var before = Sent.For(workspaceId).Count;

        var response = await request();
        Assert.True(response.IsSuccessStatusCode, $"{response.StatusCode}: {await response.Content.ReadAsStringAsync(Ct)}");

        var events = Sent.For(workspaceId).Skip(before).ToList();
        Assert.Equal(boardData, events.Count(e => e.Topic == WorkspaceRealtimeTopic.BoardData));
        var changes = events.Select(e => e.BoardIds).OfType<IReadOnlyList<Guid>>().Where(ids => ids.Count > 0).ToList();
        if (boardIds.Count == 0)
            Assert.Empty(changes);
        else
            Assert.Equal(boardIds.ToHashSet(), Assert.Single(changes).ToHashSet());
    }

    /// <summary>A move by another request that has run but not committed yet.</summary>
    private Task<HeldTransaction> MovedBySomeoneElseAsync(Guid workspaceId, Guid itemId, Guid targetBoardId) =>
        fixture.HoldTransactionAsync("SELECT public.move_private_item($1, $2, $3)", itemId, targetBoardId, workspaceId);

    /// <summary>
    /// Another request that has this row to itself. When it and the tested request wait for each other, PostgreSQL stops the
    /// tested one, because this one gives it plenty of time to notice first.
    /// </summary>
    private async Task<HeldTransaction> HoldRowAsync(string table, Guid id)
    {
        var held = await fixture.HoldTransactionAsync("SET LOCAL deadlock_timeout = '1min'");
        await held.ExecuteAsync($"""SELECT 1 FROM "{table}" WHERE "Id" = $1 FOR UPDATE""", id);
        return held;
    }

    private HttpClient NewClient(string test) =>
        fixture.CreateClientForUser(TestUsers.Id($"user_board_changes_{test}_{Guid.NewGuid():N}"));
}
