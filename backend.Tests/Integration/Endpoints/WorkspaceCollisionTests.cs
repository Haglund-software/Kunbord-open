using System.Net;
using System.Net.Http.Json;
using backend.Features;
using backend.Models;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Xunit;

namespace backend.Tests.Integration.Endpoints;

/// <summary>
/// Two changes to someone's workspaces, or to the boards in one, at the same moment. The one that loses the race starts
/// over and is answered as if it had come second.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class WorkspaceCollisionTests(PostgresIntegrationFixture fixture)
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task TwoWorkspacesCreatedAtOnce_AreBothCreated()
    {
        using var owner = NewClient("create");

        var statuses = await AtOnceAsync(owner, () => CreateAsync(owner, "First"), () => CreateAsync(owner, "Second"));

        Assert.Equal([HttpStatusCode.Created, HttpStatusCode.Created], statuses);
        Assert.Equal(["First", "Second"], await WorkspaceNamesAsync(owner));
    }

    [Fact]
    public async Task TwoWorkspacesWithTheSameNameCreatedAtOnce_OnlyOneIsCreated()
    {
        using var owner = NewClient("same_name");

        var statuses = await AtOnceAsync(owner, () => CreateAsync(owner, "Same"), () => CreateAsync(owner, "Same"));

        Assert.Equal([HttpStatusCode.Created, HttpStatusCode.Conflict], statuses);
        Assert.Equal(["Same"], await WorkspaceNamesAsync(owner));
    }

    /// <summary>More than can all win within the retries, so some may be asked to try again.</summary>
    [Fact]
    public async Task ManyWorkspacesCreatedAtOnce_AreEachCreatedOrAConflict()
    {
        using var owner = NewClient("many");
        var names = Enumerable.Range(0, 12).Select(i => $"Workspace {i:00}").ToList();

        var responses = await Task.WhenAll(names.Select(name => CreateAsync(owner, name)));

        Assert.All(responses, r => Assert.True(r.StatusCode is HttpStatusCode.Created or HttpStatusCode.Conflict, $"{r.StatusCode}"));
        var created = names.Where((_, i) => responses[i].StatusCode == HttpStatusCode.Created).ToList();
        Assert.NotEmpty(created);
        Assert.Equal(created, await WorkspaceNamesAsync(owner));
    }

    [Fact]
    public async Task ANewUsersFirstLoadInTwoTabs_CreatesOneWorkspace()
    {
        using var owner = NewClient("two_tabs");

        var statuses = await AtOnceAsync(owner, () => owner.GetAsync("/api/workspace", Ct), () => owner.GetAsync("/api/workspace", Ct));

        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.OK], statuses);
        Assert.Single(await WorkspaceNamesAsync(owner));
    }

    [Theory]
    [InlineData("New A", "New B", HttpStatusCode.OK)]
    [InlineData("Same", "Same", HttpStatusCode.Conflict)]
    public async Task TwoWorkspacesRenamedAtOnce_NeverShareAName(string nameA, string nameB, HttpStatusCode second)
    {
        using var owner = NewClient("rename");
        var a = await CreatedAsync(owner, "A");
        var b = await CreatedAsync(owner, "B");

        var statuses = await AtOnceAsync(owner, () => RenameAsync(owner, a, nameA), () => RenameAsync(owner, b, nameB));

        Assert.Equal([HttpStatusCode.OK, second], statuses);
        Assert.Distinct(await WorkspaceNamesAsync(owner));
    }

    [Fact]
    public async Task ARename_OfAWorkspaceThatIsJustChanged_StartsOver()
    {
        using var owner = NewClient("rename_same");
        var workspaceId = await CreatedAsync(owner, "Old");

        await using var other = await fixture.HoldTransactionAsync(
            """UPDATE "Workspaces" SET "UpdatedAt" = now() WHERE "Id" = $1""", workspaceId);
        var rename = RenameAsync(owner, workspaceId, "New");
        await other.WaitUntilItBlocksAsync(rename);
        await other.CommitAsync();

        Assert.Equal(HttpStatusCode.OK, (await rename).StatusCode);
        Assert.Equal(["New"], await WorkspaceNamesAsync(owner));
    }

    [Fact]
    public async Task ADeleteThatDeadlocks_IsAConflict()
    {
        using var owner = NewClient("delete");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        await CreatedAsync(owner, "Other");
        var item = await owner.AddItemAsync(workspaceId, boards[0]);

        // The delete waits for the item, and this waits for the workspace. PostgreSQL stops the delete, because this one
        // gives it plenty of time to notice first.
        await using var other = await fixture.HoldTransactionAsync("SET LOCAL deadlock_timeout = '1min'");
        await other.ExecuteAsync("""SELECT 1 FROM "Items" WHERE "Id" = $1 FOR UPDATE""", item);
        var delete = owner.DeleteAsync($"/api/workspace/{workspaceId}", Ct);
        await other.WaitUntilItBlocksAsync(delete);
        await other.ExecuteAsync("""SELECT 1 FROM "Workspaces" WHERE "Id" = $1 FOR UPDATE""", workspaceId);

        Assert.Equal(HttpStatusCode.Conflict, (await delete).StatusCode);
    }

    [Fact]
    public async Task TwoBoardsCreatedAtOnce_AreBothAddedAtTheEnd()
    {
        using var owner = NewClient("boards");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var (a, b) = (Guid.CreateVersion7(), Guid.CreateVersion7());

        var statuses = await AtOnceAsync(owner,
            () => CreateBoardAsync(owner, workspaceId, a), () => CreateBoardAsync(owner, workspaceId, b));

        Assert.Equal([HttpStatusCode.Created, HttpStatusCode.Created], statuses);
        var now = await BoardIdsAsync(owner, workspaceId);
        Assert.Equal(boards, now.Take(3));
        Assert.Equal(new[] { a, b }.Order(), now.Skip(3).Order());
    }

    /// <summary>The same create sent twice, such as by a retry. Both are answered with the one board.</summary>
    [Fact]
    public async Task TheSameBoardCreatedTwiceAtOnce_IsCreatedOnce()
    {
        using var owner = NewClient("same_board");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var id = Guid.CreateVersion7();

        var responses = await Task.WhenAll(
            CreateBoardAsync(owner, workspaceId, id), CreateBoardAsync(owner, workspaceId, id));

        foreach (var response in responses)
        {
            Assert.True(response.StatusCode is HttpStatusCode.Created or HttpStatusCode.OK, $"{response.StatusCode}");
            Assert.Equal(id, (await response.Content.ReadFromJsonAsync<BoardDto>(Ct))!.Id);
        }
        Assert.Equal([.. boards, id], await BoardIdsAsync(owner, workspaceId));
    }

    [Fact]
    public async Task TwoBoardsDeletedAtOnce_AreBothDeleted()
    {
        using var owner = NewClient("delete_boards");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();

        var statuses = await AtOnceAsync(owner,
            () => DeleteBoardAsync(owner, workspaceId, boards[0]), () => DeleteBoardAsync(owner, workspaceId, boards[2]));

        Assert.Equal([HttpStatusCode.NoContent, HttpStatusCode.NoContent], statuses);
        Assert.Equal([boards[1]], await BoardIdsAsync(owner, workspaceId));
    }

    [Fact]
    public async Task ABoardTemplate_ForAWorkspaceWhoseSettingsAreJustChanged_StartsOver()
    {
        using var owner = NewClient("template");
        var workspaceId = await CreatedAsync(owner, "Template");

        await using var other = await fixture.HoldTransactionAsync(
            """UPDATE "WorkspaceSettings" SET "UpdatedAt" = now() WHERE "WorkspaceId" = $1""", workspaceId);
        var template = owner.PostAsJsonAsync("/api/board/template",
            new CreateBoardTemplateRequest { WorkspaceId = workspaceId, TemplateId = "three" }, Ct);
        await other.WaitUntilItBlocksAsync(template);
        await other.CommitAsync();

        Assert.Equal(HttpStatusCode.OK, (await template).StatusCode);
        // Read back, since a name that the retry encrypted a second time would still be encrypted here.
        Assert.Equal(["To do", "In Progress", "Completed"], (await BoardsAsync(owner, workspaceId)).Select(b => b.Name));
    }

    /// <summary>
    /// Sends two requests that commit at the same moment (<see cref="CommitTogether"/>), and returns how they were
    /// answered, the lowest status first.
    /// </summary>
    private static async Task<IEnumerable<HttpStatusCode>> AtOnceAsync(
        HttpClient client, Func<Task<HttpResponseMessage>> first, Func<Task<HttpResponseMessage>> second)
    {
        client.DefaultRequestHeaders.Add(CommitTogether.HeaderName, Guid.NewGuid().ToString());
        var responses = await Task.WhenAll(first(), second());
        client.DefaultRequestHeaders.Remove(CommitTogether.HeaderName);
        return responses.Select(r => r.StatusCode).Order();
    }

    private static Task<HttpResponseMessage> CreateAsync(HttpClient client, string name) =>
        client.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest { Name = name }, Ct);

    private static async Task<Guid> CreatedAsync(HttpClient client, string name)
    {
        var response = await CreateAsync(client, name);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<WorkspaceDto>(Ct))!.Id;
    }

    private static Task<HttpResponseMessage> RenameAsync(HttpClient client, Guid workspaceId, string name) =>
        client.PatchAsJsonAsync($"/api/workspace/{workspaceId}/name", new RenameWorkspaceRequest { Name = name }, Ct);

    private static async Task<IEnumerable<string>> WorkspaceNamesAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<List<WorkspaceDto>>("/api/workspace", Ct))!.Select(w => w.Name).Order();

    private static Task<HttpResponseMessage> CreateBoardAsync(HttpClient client, Guid workspaceId, Guid boardId) =>
        client.PostAsJsonAsync(
            "/api/board", new CreateBoardRequest { Id = boardId, WorkspaceId = workspaceId, Name = "Board" }, Ct);

    private static Task<HttpResponseMessage> DeleteBoardAsync(HttpClient client, Guid workspaceId, Guid boardId) =>
        client.DeleteAsync($"/api/board/{boardId}?workspaceId={workspaceId}", Ct);

    private static async Task<IEnumerable<Guid>> BoardIdsAsync(HttpClient client, Guid workspaceId) =>
        (await BoardsAsync(client, workspaceId)).Select(b => b.Id);

    private static async Task<List<BoardHeaderDto>> BoardsAsync(HttpClient client, Guid workspaceId) =>
        (await client.GetFromJsonAsync<List<BoardHeaderDto>>($"/api/board/names?workspaceId={workspaceId}", Ct))!;

    private HttpClient NewClient(string test) =>
        fixture.CreateClientForUser(TestUsers.Id($"user_workspace_collision_{test}_{Guid.NewGuid():N}"));
}
