using System.Net.Http.Json;
using backend.Data;
using backend.Features;
using backend.Models;
using backend.Tests.Integration.Fixtures;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace backend.Tests.Integration.Endpoints;

/// <summary>The statistics counters on an item. Nothing returns them yet, so the tests read the database.</summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class ItemCountersTests(PostgresIntegrationFixture fixture)
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Saving_CountsAnEdit_OnlyWhenSomethingChanged()
    {
        var board = await CreateBoardAsync();
        var item = await board.AddItemAsync("One");
        await AssertCountsAsync(item, edits: 0, moves: 0, boardChanges: 0);

        // Several fields in one save are one edit.
        await board.PatchAsync(item, new UpdateItemRequest { Name = "Two", Description = "Text", Priority = ItemPriority.High });
        await AssertCountsAsync(item, edits: 1, moves: 0, boardChanges: 0);

        await board.PatchAsync(item, new UpdateItemRequest { Name = "Two", Description = "Text", Priority = ItemPriority.High });
        await AssertCountsAsync(item, edits: 1, moves: 0, boardChanges: 0);
    }

    [Fact]
    public async Task BulkChanges_CountAnEdit_OnlyForTheItemsThatChange()
    {
        var board = await CreateBoardAsync();
        var changed = await board.AddItemAsync("Changed");
        var unchanged = await board.AddItemAsync("Already high");
        await board.PatchAsync(unchanged, new UpdateItemRequest { Priority = ItemPriority.High });

        await board.PutAsync("/api/item/prio/bulk", new BulkChangePrio
        {
            WorkspaceId = board.WorkspaceId,
            ItemIds = [changed, unchanged],
            NewPriority = ItemPriority.High,
        });
        await AssertCountsAsync(changed, edits: 1, moves: 0, boardChanges: 0);
        await AssertCountsAsync(unchanged, edits: 1, moves: 0, boardChanges: 0);

        var category = await board.AddCategoryAsync();
        await board.SetCategoryAsync(changed, category);
        await board.SetCategoryAsync(changed, category);
        await AssertCountsAsync(changed, edits: 2, moves: 0, boardChanges: 0);

        // Guid.Empty removes the category; the second time there is none to remove.
        await board.SetCategoryAsync(changed, Guid.Empty);
        await board.SetCategoryAsync(changed, Guid.Empty);
        await AssertCountsAsync(changed, edits: 3, moves: 0, boardChanges: 0);
    }

    [Fact]
    public async Task Moving_CountsTheMovedItem_AndBoardChangesSeparately()
    {
        var board = await CreateBoardAsync();
        var neighbor = await board.AddItemAsync("Neighbor");
        var item = await board.AddItemAsync("Moved");

        await board.MoveAsync(item, board.First);
        await AssertCountsAsync(item, edits: 0, moves: 0, boardChanges: 0); // Already on top.

        await board.MoveAsync(item, board.First, after: neighbor);
        await AssertCountsAsync(item, edits: 0, moves: 1, boardChanges: 0);

        await board.MoveAsync(item, board.Second);
        await board.MoveAsync(item, board.First);
        await AssertCountsAsync(item, edits: 0, moves: 3, boardChanges: 2);

        // The item menu moves with a save; a move alone is not an edit.
        await board.PatchAsync(item, new UpdateItemRequest { TargetBoardId = board.Second });
        await AssertCountsAsync(item, edits: 0, moves: 4, boardChanges: 3);
        await board.PatchAsync(item, new UpdateItemRequest { Name = "Renamed", TargetBoardId = board.First });
        await AssertCountsAsync(item, edits: 1, moves: 5, boardChanges: 4);

        await AssertCountsAsync(neighbor, edits: 0, moves: 0, boardChanges: 0);
    }

    [Fact]
    public async Task ABulkPatch_CountsEditsAndMoves_LikeOneItemAtATime()
    {
        var board = await CreateBoardAsync();
        var moved = await board.AddItemAsync("Moved");
        var edited = await board.AddItemAsync("Edited");

        await board.BulkPatchAsync(
            // The same name is no edit.
            new BulkItemPatch { Id = moved, Name = "Moved", TargetBoardId = board.Second },
            new BulkItemPatch { Id = edited, Name = "New", Description = "Text" });
        await AssertCountsAsync(moved, edits: 0, moves: 1, boardChanges: 1);
        await AssertCountsAsync(edited, edits: 1, moves: 0, boardChanges: 0);

        await board.BulkPatchAsync(new BulkItemPatch { Id = moved, Name = "Both", TargetBoardId = board.First, AfterItemId = edited });
        await AssertCountsAsync(moved, edits: 1, moves: 2, boardChanges: 2);
        await AssertCountsAsync(edited, edits: 1, moves: 0, boardChanges: 0);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ArchivingAndRestoring_KeepsTheCounts(bool bulk)
    {
        var board = await CreateBoardAsync();
        var item = await board.AddItemAsync("Archived");
        await board.PatchAsync(item, new UpdateItemRequest { Name = "Edited" });
        await board.MoveAsync(item, board.Second);

        if (bulk)
            await board.PostAsync("/api/archive/bulk", new ArchiveItemsRequest { WorkspaceId = board.WorkspaceId, ItemIds = [item] });
        else
            await board.PostAsync("/api/archive", new ArchiveItemRequest { WorkspaceId = board.WorkspaceId, ItemId = item });

        await board.PostAsync("/api/archive/restore", new RestoreArchivedItemsRequest
        {
            WorkspaceId = board.WorkspaceId,
            BoardId = board.First,
            ItemIds = [item],
        });

        await AssertCountsAsync(item, edits: 1, moves: 1, boardChanges: 1);
    }

    private async Task AssertCountsAsync(Guid itemId, int edits, int moves, int boardChanges)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var item = await scope.ServiceProvider.GetRequiredService<DataContext>().Items
            .AsNoTracking()
            .SingleAsync(i => i.Id == itemId, Ct);

        Assert.Equal((edits, moves, boardChanges), (item.EditCount, item.MovedCount, item.DifferentBoardCount));
    }

    private async Task<Boards> CreateBoardAsync()
    {
        var client = fixture.CreateClientForUser($"user_counters_{Guid.NewGuid():N}");
        var workspace = await ReadAsync<WorkspaceDto>(await client.PostAsJsonAsync(
            "/api/workspace", new CreateWorkspaceRequest { Name = "Counters" }, Ct));
        var boards = await ReadAsync<List<BoardDto>>(await client.PostAsJsonAsync(
            "/api/board/template", new CreateBoardTemplateRequest { WorkspaceId = workspace.Id, TemplateId = "three" }, Ct));

        return new Boards(client, workspace.Id, boards[0].Id, boards[1].Id);
    }

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response)
    {
        response.EnsureSuccessStatusCode();
        var body = await response.Content.ReadFromJsonAsync<T>(Ct);
        Assert.NotNull(body);
        return body;
    }

    /// <summary>A signed-in user's workspace with two boards. Every call fails the test unless it succeeds.</summary>
    private sealed record Boards(HttpClient Client, Guid WorkspaceId, Guid First, Guid Second)
    {
        public async Task<Guid> AddItemAsync(string name)
        {
            var id = Guid.NewGuid();
            await PostAsync("/api/item", new CreateItemRequest
            {
                Id = id,
                Name = name,
                Description = "",
                WorkspaceId = WorkspaceId,
                BoardId = First,
            });
            return id;
        }

        public async Task<Guid> AddCategoryAsync() =>
            (await ReadAsync<CategoryDto>(await Client.PostAsJsonAsync(
                $"/api/category?workspaceId={WorkspaceId}", new CategoryRequest { Name = "Category" }, Ct))).Id;

        public async Task PatchAsync(Guid itemId, UpdateItemRequest request)
        {
            request.WorkspaceId = WorkspaceId;
            (await Client.PatchAsJsonAsync($"/api/item/{itemId}", request, Ct)).EnsureSuccessStatusCode();
        }

        public async Task BulkPatchAsync(params BulkItemPatch[] items) =>
            (await Client.BulkPatchItemsAsync(WorkspaceId, items)).EnsureSuccessStatusCode();

        public Task MoveAsync(Guid itemId, Guid boardId, Guid? after = null) =>
            PutAsync($"/api/item/{itemId}/move", new MoveUserItemRequest
            {
                WorkspaceId = WorkspaceId,
                TargetBoardId = boardId,
                AfterItemId = after,
            });

        public Task SetCategoryAsync(Guid itemId, Guid categoryId) =>
            PutAsync("/api/item/category/bulk", new BulkChangeCategoryRequest
            {
                WorkspaceId = WorkspaceId,
                ItemIds = [itemId],
                CategoryId = categoryId,
            });

        public async Task PostAsync<T>(string url, T request) =>
            (await Client.PostAsJsonAsync(url, request, Ct)).EnsureSuccessStatusCode();

        public async Task PutAsync<T>(string url, T request) =>
            (await Client.PutAsJsonAsync(url, request, Ct)).EnsureSuccessStatusCode();
    }
}
