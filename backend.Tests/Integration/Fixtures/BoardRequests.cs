using System.Net.Http.Json;
using System.Text.Json;
using backend.Features;
using backend.Models;
using Xunit;

namespace backend.Tests.Integration.Fixtures;

/// <summary>A workspace with boards to test on, and the item requests that several test classes send.</summary>
public static class BoardRequests
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    /// <summary>A workspace with the three template boards, whose ids come back in board order.</summary>
    public static async Task<(Guid WorkspaceId, List<Guid> BoardIds)> CreateBoardsAsync(
        this HttpClient owner, WorkspacePublicity publicity = WorkspacePublicity.Private)
    {
        var created = await owner.PostAsJsonAsync("/api/workspace",
            new CreateWorkspaceRequest { Name = $"Boards {Guid.NewGuid():N}"[..24], Publicity = publicity }, Ct);
        created.EnsureSuccessStatusCode();
        var workspaceId = (await created.Content.ReadFromJsonAsync<JsonElement>(Ct)).GetProperty("id").GetGuid();

        var template = await owner.PostAsJsonAsync("/api/board/template",
            new CreateBoardTemplateRequest { WorkspaceId = workspaceId, TemplateId = "three" }, Ct);
        template.EnsureSuccessStatusCode();
        return (workspaceId, [.. (await template.Content.ReadFromJsonAsync<List<BoardDto>>(Ct))!.Select(b => b.Id)]);
    }

    /// <summary>Adds an item on top of the board.</summary>
    public static async Task<Guid> AddItemAsync(
        this HttpClient client, Guid workspaceId, Guid boardId, string name = "Item", string? description = null,
        Guid? categoryId = null, Guid? assigneeUserId = null)
    {
        var id = Guid.CreateVersion7();
        (await client.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = id,
            Name = name,
            Description = description,
            WorkspaceId = workspaceId,
            BoardId = boardId,
            CategoryId = categoryId,
            AssigneeUserId = assigneeUserId,
        }, Ct)).EnsureSuccessStatusCode();
        return id;
    }

    public static async Task<Guid> AddCategoryAsync(this HttpClient client, Guid workspaceId)
    {
        var created = await client.PostAsJsonAsync(
            $"/api/category?workspaceId={workspaceId}", new CategoryRequest { Name = "Category" }, Ct);
        created.EnsureSuccessStatusCode();
        return (await created.Content.ReadFromJsonAsync<CategoryDto>(Ct))!.Id;
    }

    /// <summary>Moves an item to the top of a board.</summary>
    public static Task<HttpResponseMessage> MoveItemAsync(
        this HttpClient client, Guid workspaceId, Guid itemId, Guid targetBoardId) =>
        client.PutAsJsonAsync($"/api/item/{itemId}/move",
            new MoveUserItemRequest { WorkspaceId = workspaceId, TargetBoardId = targetBoardId }, Ct);

    public static Task<HttpResponseMessage> PatchItemAsync(
        this HttpClient client, Guid itemId, UpdateItemRequest request) =>
        client.PatchAsJsonAsync($"/api/item/{itemId}", request, Ct);

    public static Task<HttpResponseMessage> BulkPatchItemsAsync(
        this HttpClient client, Guid workspaceId, params BulkItemPatch[] items) =>
        client.PatchAsJsonAsync("/api/item/bulk",
            new BulkPatchItemRequest { WorkspaceId = workspaceId, Items = [.. items] }, Ct);

    /// <summary>A board's items in order, after checking that each points at the one before it.</summary>
    public static async Task<List<ItemDto>> GetBoardItemsAsync(this HttpClient client, Guid workspaceId, Guid boardId)
    {
        var items = await client.GetFromJsonAsync<List<ItemDto>>(
            $"/api/board/{boardId}/items?workspaceId={workspaceId}", Ct);
        Assert.NotNull(items);
        Guid? previous = null;
        foreach (var item in items)
        {
            Assert.Equal(previous, item.PreviousItem);
            previous = item.Id;
        }
        return items;
    }
}
