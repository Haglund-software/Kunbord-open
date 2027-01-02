using System.Net;
using System.Net.Http.Json;
using backend.Data;
using backend.Features;
using backend.Models;
using backend.Tests.Integration.Fixtures;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace backend.Tests.Integration.Endpoints;

/// <summary>JSON can hold any number for a priority, so every request that sets one refuses those that don't exist.</summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class ItemPriorityTests(PostgresIntegrationFixture fixture)
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData(-1)]
    [InlineData(6)]
    [InlineData(99)]
    public async Task APriorityThatDoesNotExist_IsABadRequest_AndNothingIsSaved(int number)
    {
        var priority = (ItemPriority)number;
        using var client = fixture.CreateClientForUser($"user_priority_{Guid.NewGuid():N}");
        var workspace = await ReadAsync<WorkspaceDto>(await client.PostAsJsonAsync(
            "/api/workspace", new CreateWorkspaceRequest { Name = "Priorities" }, Ct));
        var boards = await ReadAsync<List<BoardDto>>(await client.PostAsJsonAsync(
            "/api/board/template", new CreateBoardTemplateRequest { WorkspaceId = workspace.Id, TemplateId = "three" }, Ct));
        var item = Guid.NewGuid();
        (await CreateAsync(item, ItemPriority.Highest)).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.BadRequest, (await CreateAsync(Guid.NewGuid(), priority)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PatchAsJsonAsync($"/api/item/{item}", new UpdateItemRequest
        {
            WorkspaceId = workspace.Id,
            Name = "Renamed",
            Priority = priority,
        }, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync("/api/item/prio/bulk", new BulkChangePrio
        {
            WorkspaceId = workspace.Id,
            ItemIds = [item],
            NewPriority = priority,
        }, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/archive/items", new CreateArchivedItemRequest
        {
            Id = Guid.NewGuid(),
            WorkspaceId = workspace.Id,
            Name = "Archived",
            Priority = priority,
        }, Ct)).StatusCode);

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();
        var saved = await context.Items.AsNoTracking().SingleAsync(i => i.Board.WorkspaceId == workspace.Id, Ct);
        Assert.Equal((item, ItemPriority.Highest, 0), (saved.Id, saved.Priority, saved.EditCount));
        Assert.False(await context.ArchivedItems.AnyAsync(i => i.Archive.WorkspaceId == workspace.Id, Ct));

        Task<HttpResponseMessage> CreateAsync(Guid id, ItemPriority value) =>
            client.PostAsJsonAsync("/api/item", new CreateItemRequest
            {
                Id = id,
                Name = "Item",
                WorkspaceId = workspace.Id,
                BoardId = boards[0].Id,
                Priority = value,
            }, Ct);
    }

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response)
    {
        response.EnsureSuccessStatusCode();
        var body = await response.Content.ReadFromJsonAsync<T>(Ct);
        Assert.NotNull(body);
        return body;
    }
}
