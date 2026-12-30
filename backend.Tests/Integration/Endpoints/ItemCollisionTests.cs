using System.Net;
using System.Net.Http.Json;
using backend.Data;
using backend.Features;
using backend.Models;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace backend.Tests.Integration.Endpoints;

/// <summary>
/// Two people changing the same items at the same moment. The one that loses the race starts over and is answered as if
/// it had come second.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class ItemCollisionTests(PostgresIntegrationFixture fixture)
{
    private const string MoveSql = "SELECT public.move_private_item($1, $2, $3)";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData("move", false)]
    [InlineData("move", true)]
    [InlineData("edit", false)]
    [InlineData("edit", true)]
    [InlineData("bulk edit", false)]
    [InlineData("bulk edit", true)]
    [InlineData("bulk move", false)]
    [InlineData("bulk move", true)]
    public async Task TwoMovesToTheTopOfABoard_BothSucceed(string request, bool boardHasItems)
    {
        using var owner = NewClient("top");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var mine = await owner.AddItemAsync(workspaceId, boards[0]);
        var theirs = await owner.AddItemAsync(workspaceId, boards[1]);
        List<Guid> expected = [mine, theirs];
        if (boardHasItems)
            expected.Add(await owner.AddItemAsync(workspaceId, boards[2]));

        await using var other = await fixture.HoldTransactionAsync(MoveSql, theirs, boards[2], workspaceId);
        var move = request switch
        {
            "move" => owner.MoveItemAsync(workspaceId, mine, boards[2]),
            "edit" => owner.PatchItemAsync(mine, new UpdateItemRequest { WorkspaceId = workspaceId, TargetBoardId = boards[2] }),
            "bulk edit" => owner.BulkPatchItemsAsync(workspaceId, new BulkItemPatch { Id = mine, TargetBoardId = boards[2] }),
            _ => BulkMoveAsync(owner, workspaceId, new BulkMoveItem { ItemId = mine, TargetBoardId = boards[2] }),
        };
        await SecondAsync(other, move, HttpStatusCode.OK, HttpStatusCode.NoContent);

        Assert.Equal(expected, (await owner.GetBoardItemsAsync(workspaceId, boards[2])).Select(i => i.Id));
        Assert.Empty(await owner.GetBoardItemsAsync(workspaceId, boards[0]));
    }

    [Fact]
    public async Task AnEdit_OfAnItemThatIsJustArchived_FindsNoItem()
    {
        using var owner = NewClient("archived");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var item = await owner.AddItemAsync(workspaceId, boards[0]);

        await using var other = await fixture.HoldTransactionAsync("""DELETE FROM "Items" WHERE "Id" = $1""", item);

        await SecondAsync(other, RenameAsync(owner, workspaceId, item), HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task TwoEditsAtOnce_AreBothCounted()
    {
        using var owner = NewClient("count");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var item = await owner.AddItemAsync(workspaceId, boards[0]);

        await using var other = await fixture.HoldTransactionAsync(
            """UPDATE "Items" SET "Priority" = 2, "EditCount" = "EditCount" + 1 WHERE "Id" = $1""", item);
        await SecondAsync(other, RenameAsync(owner, workspaceId, item), HttpStatusCode.OK);

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var saved = await scope.ServiceProvider.GetRequiredService<DataContext>().Items
            .AsNoTracking()
            .SingleAsync(i => i.Id == item, Ct);
        Assert.Equal((2, 2), (saved.EditCount, (int)saved.Priority));
    }

    [Fact]
    public async Task AnEdit_AnswersWithWhereTheItemIsNow()
    {
        using var owner = NewClient("answer");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var item = await owner.AddItemAsync(workspaceId, boards[0]);

        await using var other = await fixture.HoldTransactionAsync(MoveSql, item, boards[1], workspaceId);
        var response = await SecondAsync(other, RenameAsync(owner, workspaceId, item), HttpStatusCode.OK);

        var answer = await response.Content.ReadFromJsonAsync<ItemDto>(Ct);
        Assert.Equal((boards[1], "Renamed"), (answer!.BoardId, answer.Name));

        // The same when the edit itself moves it, from below another item to the top of a board.
        await owner.AddItemAsync(workspaceId, boards[1]);
        response = await owner.PatchItemAsync(
            item, new UpdateItemRequest { WorkspaceId = workspaceId, TargetBoardId = boards[2] });
        answer = await response.Content.ReadFromJsonAsync<ItemDto>(Ct);
        Assert.Equal((boards[2], null), (answer!.BoardId, answer.PreviousItem));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task AMove_ToABoardThatIsJustDeleted_IsRefused(bool asAnEdit)
    {
        using var owner = NewClient("deleted_board");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var item = await owner.AddItemAsync(workspaceId, boards[0]);

        await using var other = await fixture.HoldTransactionAsync("""DELETE FROM "Boards" WHERE "Id" = $1""", boards[2]);
        await SecondAsync(other,
            asAnEdit
                ? owner.PatchItemAsync(item,
                    new UpdateItemRequest { WorkspaceId = workspaceId, Name = "Lost", TargetBoardId = boards[2] })
                : owner.MoveItemAsync(workspaceId, item, boards[2]),
            HttpStatusCode.BadRequest);

        Assert.Equal("Item", Assert.Single(await owner.GetBoardItemsAsync(workspaceId, boards[0])).Name);
    }

    /// <summary>
    /// Only a move that the database function refuses is the client's mistake. Without the function, every move is ours.
    /// </summary>
    [Fact]
    public async Task ADatabaseError_IsNotBlamedOnTheMove()
    {
        using var owner = NewClient("error");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var item = await owner.AddItemAsync(workspaceId, boards[0]);

        await RenameFunctionAsync("move_private_item", "move_private_item_gone");
        try
        {
            HttpResponseMessage[] responses =
            [
                await owner.MoveItemAsync(workspaceId, item, boards[1]),
                await owner.PatchItemAsync(item, new UpdateItemRequest { WorkspaceId = workspaceId, TargetBoardId = boards[1] }),
                await owner.BulkPatchItemsAsync(workspaceId, new BulkItemPatch { Id = item, TargetBoardId = boards[1] }),
                await BulkMoveAsync(owner, workspaceId, new BulkMoveItem { ItemId = item, TargetBoardId = boards[1] }),
            ];
            Assert.All(responses, r => Assert.Equal(HttpStatusCode.InternalServerError, r.StatusCode));
        }
        finally
        {
            await RenameFunctionAsync("move_private_item_gone", "move_private_item");
        }
    }

    [Fact]
    public async Task ABulkMove_WithANullInTheList_IsRefused()
    {
        using var owner = NewClient("null");
        var (workspaceId, _) = await owner.CreateBoardsAsync();

        Assert.Equal(HttpStatusCode.BadRequest, (await BulkMoveAsync(owner, workspaceId, null!)).StatusCode);
    }

    /// <summary>Lets the other transaction finish once the request waits for it, and checks how the request is answered.</summary>
    private static async Task<HttpResponseMessage> SecondAsync(
        HeldTransaction other, Task<HttpResponseMessage> request, params HttpStatusCode[] expected)
    {
        await other.WaitUntilItBlocksAsync(request);
        await other.CommitAsync();
        var response = await request;
        Assert.Contains(response.StatusCode, expected);
        return response;
    }

    private static Task<HttpResponseMessage> RenameAsync(HttpClient client, Guid workspaceId, Guid itemId) =>
        client.PatchItemAsync(itemId, new UpdateItemRequest { WorkspaceId = workspaceId, Name = "Renamed" });

    private static Task<HttpResponseMessage> BulkMoveAsync(HttpClient client, Guid workspaceId, BulkMoveItem move) =>
        client.PutAsJsonAsync("/api/item/move/bulk", new BulkMoveRequest { WorkspaceId = workspaceId, Moves = [move] }, Ct);

    private async Task RenameFunctionAsync(string from, string to)
    {
        await using var rename = await fixture.HoldTransactionAsync($"ALTER FUNCTION public.{from} RENAME TO {to}");
        await rename.CommitAsync();
    }

    private HttpClient NewClient(string test) =>
        fixture.CreateClientForUser(TestUsers.Id($"user_item_collision_{test}_{Guid.NewGuid():N}"));
}
