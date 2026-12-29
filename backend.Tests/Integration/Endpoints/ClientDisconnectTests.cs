using System.Net.Http.Json;
using System.Text.Json;
using backend.Features;
using backend.Models;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Xunit;

namespace backend.Tests.Integration.Endpoints;

/// <summary>
/// A change that is saved must reach the caches also when the client is gone by then. Otherwise others keep seeing the old
/// state until the cache expires, such as someone who was removed from a workspace.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class ClientDisconnectTests(PostgresIntegrationFixture fixture)
{
    private static readonly Guid GrayColorId = Guid.Parse("019e44cf-98c1-786e-bec3-891b90db4a60");

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task EveryWorkspaceChange_IsSeen_WhenTheClientLeavesRightAfterIt()
    {
        var (_, owner) = NewUser("owner");
        var (memberId, member) = NewUser("member");
        using var _ = owner;
        using var __ = member;
        await owner.GetAsync("/api/workspace", Ct);

        await ChangeAsync(owner, HttpMethod.Post, "/api/workspace",
            new CreateWorkspaceRequest { Name = "First", Publicity = WorkspacePublicity.Shared },
            seenAs: true, async () => (await WorkspacesAsync(owner)).ContainsKey("First"));
        var id = (await WorkspacesAsync(owner))["First"].GetProperty("id").GetGuid();

        await ChangeAsync(owner, HttpMethod.Post, $"/api/workspaceinvite?workspaceId={id}", null,
            seenAs: 1, async () => (await InvitesAsync()).Count);
        var openInvite = (await InvitesAsync()).Single().GetProperty("id").GetGuid();
        await ChangeAsync(owner, HttpMethod.Delete, $"/api/workspaceinvite?workspaceId={id}&inviteId={openInvite}", null,
            seenAs: 0, async () => (await InvitesAsync()).Count);

        await JoinAsync();
        await ChangeAsync(owner, HttpMethod.Patch, $"/api/workspaceaccess?workspaceId={id}&userId={memberId}",
            new { permission = "edit" }, seenAs: "edit", () => MembersAccessAsync("First"));
        await ChangeAsync(owner, HttpMethod.Patch, $"/api/workspace/{id}/name", new RenameWorkspaceRequest { Name = "Second" },
            seenAs: "edit", () => MembersAccessAsync("Second"));
        await ChangeAsync(owner, HttpMethod.Patch, $"/api/workspacesettings/logging?workspaceId={id}",
            new PatchLoggingRequest { LogRetentionDays = 7 }, seenAs: 7, LogRetentionAsync);
        await ChangeAsync(owner, HttpMethod.Delete, $"/api/workspaceaccess?workspaceId={id}&userId={memberId}", null,
            seenAs: null, () => MembersAccessAsync("Second"));

        await JoinAsync();
        await ChangeAsync(member, HttpMethod.Delete, $"/api/workspaceaccess/me?workspaceId={id}", null,
            seenAs: null, () => MembersAccessAsync("Second"));

        await ChangeAsync(owner, HttpMethod.Put, $"/api/workspace/{id}/publicity",
            new { publicity = "private" }, seenAs: "private",
            async () => (await WorkspacesAsync(owner))["Second"].GetProperty("publicity").GetString());
        await ChangeAsync(owner, HttpMethod.Delete, $"/api/workspace/{id}", null,
            seenAs: false, async () => (await WorkspacesAsync(owner)).ContainsKey("Second"));

        async Task JoinAsync()
        {
            var invite = await JsonAsync(await owner.PostAsync($"/api/workspaceinvite?workspaceId={id}", null, Ct));
            var name = (await WorkspacesAsync(owner)).Single(w => w.Value.GetProperty("id").GetGuid() == id).Key;
            await ChangeAsync(member, HttpMethod.Post, "/api/workspaceinvite/join",
                new { id = invite.GetProperty("id").GetGuid(), hash = invite.GetProperty("hash").GetString() },
                seenAs: "read", () => MembersAccessAsync(name));
        }

        async Task<List<JsonElement>> InvitesAsync() =>
            [.. (await JsonAsync(await owner.GetAsync($"/api/workspaceinvite?workspaceId={id}", Ct))).EnumerateArray()];

        async Task<string?> MembersAccessAsync(string name) =>
            (await WorkspacesAsync(member)).TryGetValue(name, out var workspace)
                ? workspace.GetProperty("access").GetString()
                : null;

        async Task<int> LogRetentionAsync() =>
            (await JsonAsync(await owner.GetAsync($"/api/workspacesettings?workspaceId={id}", Ct)))
            .GetProperty("logRetentionDays").GetInt32();
    }

    [Fact]
    public async Task EveryBoardAndCategoryChange_IsSeen_WhenTheClientLeavesRightAfterIt()
    {
        var (_, owner) = NewUser("owner");
        var (memberId, member) = NewUser("member");
        using var _ = owner;
        using var __ = member;
        var id = await CreateSharedWorkspaceAsync(owner, memberId);

        await ChangeAsync(owner, HttpMethod.Post, "/api/board", new CreateBoardRequest { WorkspaceId = id, Name = "First" },
            seenAs: true, () => HasBoardAsync("First"));
        // With boards already there, a template only marks the onboarding as done.
        var template = new CreateBoardTemplateRequest { WorkspaceId = id, TemplateId = "three" };
        await ChangeAsync(owner, HttpMethod.Post, "/api/board/template", template, seenAs: true, async () =>
            (await JsonAsync(await owner.GetAsync($"/api/workspacesettings?workspaceId={id}", Ct)))
            .GetProperty("completedOnboarding").GetBoolean());
        await ChangeAsync(owner, HttpMethod.Post, "/api/board", new CreateBoardRequest { WorkspaceId = id, Name = "Last" },
            seenAs: true, () => HasBoardAsync("Last"));
        var boards = await BoardsAsync(member, id);
        var (first, last) = (boards["First"].Id, boards["Last"].Id);
        await ChangeAsync(owner, HttpMethod.Patch, $"/api/board/{first}",
            new UpdateBoardRequest { WorkspaceId = id, Name = "Renamed" }, seenAs: true, () => HasBoardAsync("Renamed"));
        await ChangeAsync(owner, HttpMethod.Put, $"/api/board/move/{first}",
            new MoveBoardRequest { WorkspaceId = id, AfterBoardId = last },
            seenAs: last, async () => (await BoardsAsync(member, id))["Renamed"].PreviousBoard);
        await ChangeAsync(owner, HttpMethod.Delete, $"/api/board/{first}?workspaceId={id}", null,
            seenAs: false, () => HasBoardAsync("Renamed"));
        await ChangeAsync(owner, HttpMethod.Delete, $"/api/board/{last}?workspaceId={id}", null,
            seenAs: false, () => HasBoardAsync("Last"));
        await ChangeAsync(owner, HttpMethod.Post, "/api/board/template", template,
            seenAs: 3, async () => (await BoardsAsync(member, id)).Count);

        var categories = $"/api/category?workspaceId={id}";
        await ChangeAsync(owner, HttpMethod.Post, categories, new CategoryRequest { Name = "Bugs" },
            seenAs: "Bugs", CategoryAsync);
        var category = (await JsonAsync(await owner.GetAsync(categories, Ct)))[0].GetProperty("id").GetGuid();
        await ChangeAsync(owner, HttpMethod.Patch, $"/api/category/{category}?workspaceId={id}",
            new CategoryRequest { Name = "Defects" }, seenAs: "Defects", CategoryAsync);
        await ChangeAsync(owner, HttpMethod.Delete, $"/api/category/{category}?workspaceId={id}", null,
            seenAs: null, CategoryAsync);

        async Task<bool> HasBoardAsync(string name) => (await BoardsAsync(member, id)).ContainsKey(name);

        async Task<string?> CategoryAsync() =>
            (await JsonAsync(await member.GetAsync(categories, Ct))).EnumerateArray()
            .Select(c => c.GetProperty("name").GetString()).SingleOrDefault();
    }

    [Fact]
    public async Task EveryItemChange_IsSeen_WhenTheClientLeavesRightAfterIt()
    {
        var (_, owner) = NewUser("owner");
        var (memberId, member) = NewUser("member");
        using var _ = owner;
        using var __ = member;
        var id = await CreateSharedWorkspaceAsync(owner, memberId);
        (await owner.PostAsJsonAsync("/api/board", new CreateBoardRequest { WorkspaceId = id, Name = "A" }, Ct))
            .EnsureSuccessStatusCode();
        (await owner.PostAsJsonAsync("/api/board", new CreateBoardRequest { WorkspaceId = id, Name = "B" }, Ct))
            .EnsureSuccessStatusCode();
        var boards = await BoardsAsync(member, id);
        var (a, b) = (boards["A"].Id, boards["B"].Id);
        var item = Guid.CreateVersion7();

        await ChangeAsync(owner, HttpMethod.Post, "/api/item",
            new CreateItemRequest { Id = item, Name = "Item", WorkspaceId = id, BoardId = a }, seenAs: (1, 0), ItemCountsAsync);
        await ChangeAsync(owner, HttpMethod.Put, $"/api/item/{item}/move",
            new MoveUserItemRequest { WorkspaceId = id, TargetBoardId = b }, seenAs: (0, 1), ItemCountsAsync);
        await ChangeAsync(owner, HttpMethod.Patch, $"/api/item/{item}",
            new UpdateItemRequest { WorkspaceId = id, TargetBoardId = a }, seenAs: (1, 0), ItemCountsAsync);
        await ChangeAsync(owner, HttpMethod.Put, "/api/item/move/bulk",
            new BulkMoveRequest { WorkspaceId = id, Moves = [new BulkMoveItem { ItemId = item, TargetBoardId = b }] },
            seenAs: (0, 1), ItemCountsAsync);
        await ChangeAsync(owner, HttpMethod.Patch, "/api/item/bulk",
            new BulkPatchItemRequest { WorkspaceId = id, Items = [new BulkItemPatch { Id = item, TargetBoardId = a }] },
            seenAs: (1, 0), ItemCountsAsync);

        var categories = $"/api/category?workspaceId={id}";
        (await owner.PostAsJsonAsync(categories, new CategoryRequest { Name = "Bugs" }, Ct)).EnsureSuccessStatusCode();
        var category = (await JsonAsync(await owner.GetAsync(categories, Ct)))[0].GetProperty("id").GetGuid();
        await ChangeAsync(owner, HttpMethod.Post, "/api/item",
            new CreateItemRequest { Id = Guid.CreateVersion7(), Name = "Bug", WorkspaceId = id, BoardId = a, CategoryId = category },
            seenAs: 1, CategoryCountAsync);
        await ChangeAsync(owner, HttpMethod.Patch, $"/api/item/{item}",
            new UpdateItemRequest { WorkspaceId = id, CategoryId = category }, seenAs: 2, CategoryCountAsync);
        await ChangeAsync(owner, HttpMethod.Put, "/api/item/category/bulk",
            new BulkChangeCategoryRequest { WorkspaceId = id, ItemIds = [item], CategoryId = Guid.Empty },
            seenAs: 1, CategoryCountAsync);

        // Not a cache, but it also comes after the save: the assignee is told.
        await ChangeAsync(owner, HttpMethod.Patch, $"/api/item/{item}",
            new UpdateItemRequest { WorkspaceId = id, AssigneeUserId = memberId, AssigneeUserIdSpecified = true },
            seenAs: 1, async () =>
                (await member.GetFromJsonAsync<NotificationListDto>("/api/notifications", Ct))!.Items
                .Count(n => n.Kind == NotificationKind.ItemAssigned));

        async Task<int> CategoryCountAsync() =>
            (await JsonAsync(await member.GetAsync(categories, Ct)))[0].GetProperty("itemCount").GetInt32();

        async Task<(int A, int B)> ItemCountsAsync()
        {
            var now = await BoardsAsync(member, id);
            return (now["A"].ItemCount, now["B"].ItemCount);
        }
    }

    [Fact]
    public async Task ChangesToYourOwnProfile_AreSeen_WhenYouLeaveRightAfterThem()
    {
        var (ownerId, owner) = NewUser("owner");
        var (memberId, member) = NewUser("member");
        using var _ = owner;
        using var __ = member;
        var id = await CreateSharedWorkspaceAsync(owner, memberId);
        var name = $"n{Guid.NewGuid():N}"[..20];

        // With a color, because that is looked up as well when the profile is saved.
        await ChangeAsync(owner, HttpMethod.Put, "/api/user/info",
            new PutUserInfoRequest { Username = name, AvatarColorId = GrayColorId },
            seenAs: (name, name, name), async () => (
                (await JsonAsync(await member.GetAsync($"/api/user/info?userId={ownerId}", Ct)))
                    .GetProperty("username").GetString()!,
                await NameInAsync($"/api/workspaceaccess?workspaceId={id}", "userId"),
                await NameInAsync("/api/user/all", "id")));
        await ChangeAsync(owner, HttpMethod.Patch, "/api/userpreferences",
            new PatchUserPreferencesRequest { AnimationsEnabled = false }, seenAs: false, async () =>
                (await JsonAsync(await owner.GetAsync("/api/userpreferences", Ct)))
                .GetProperty("animationsEnabled").GetBoolean());

        async Task<string> NameInAsync(string list, string idProperty) =>
            (await JsonAsync(await member.GetAsync(list, Ct))).EnumerateArray()
            .Single(row => row.GetProperty(idProperty).GetGuid() == ownerId).GetProperty("username").GetString()!;
    }

    private async Task<Guid> CreateSharedWorkspaceAsync(HttpClient owner, Guid memberId)
    {
        var id = (await JsonAsync(await owner.PostAsJsonAsync(
            "/api/workspace",
            new CreateWorkspaceRequest { Name = "Shared", Publicity = WorkspacePublicity.Shared }, Ct)))
            .GetProperty("id").GetGuid();
        await fixture.AddCollaboratorAsync(owner, id, memberId, ct: Ct);
        return id;
    }

    /// <summary>The boards by name, from the cached details.</summary>
    private static async Task<Dictionary<string, BoardSummaryDto>> BoardsAsync(HttpClient client, Guid workspaceId) =>
        (await client.GetFromJsonAsync<List<BoardSummaryDto>>($"/api/board/details?workspaceId={workspaceId}", Ct))!
        .ToDictionary(b => b.Name);

    /// <summary>
    /// Sends the change and disconnects as soon as it is saved. <paramref name="read"/> goes through the cache, first to fill
    /// it, and then until it gives <paramref name="seenAs"/>, because the server goes on after the client is gone.
    /// </summary>
    private static async Task ChangeAsync<T>(
        HttpClient client, HttpMethod method, string uri, object? body, T seenAs, Func<Task<T>> read)
    {
        Assert.NotEqual(seenAs, await read());

        using var request = new HttpRequestMessage(method, uri);
        if (body is not null) request.Content = JsonContent.Create(body);
        request.Headers.Add(DisconnectAfterCommit.HeaderName, "1");
        await Assert.ThrowsAnyAsync<Exception>(() => client.SendAsync(request, Ct));

        var seen = await read();
        for (var attempt = 0; attempt < 100 && !Equals(seen, seenAs); attempt++)
        {
            await Task.Delay(20, Ct);
            seen = await read();
        }
        Assert.True(Equals(seen, seenAs), $"{method} {uri}: still shows {seen}, not {seenAs}.");
    }

    private (Guid Id, HttpClient Client) NewUser(string role)
    {
        var id = TestUsers.Id($"user_disconnect_{role}_{Guid.NewGuid():N}");
        return (id, fixture.CreateClientForUser(id));
    }

    private static async Task<Dictionary<string, JsonElement>> WorkspacesAsync(HttpClient client) =>
        (await JsonAsync(await client.GetAsync("/api/workspace", Ct))).EnumerateArray()
        .ToDictionary(w => w.GetProperty("name").GetString()!);

    private static async Task<JsonElement> JsonAsync(HttpResponseMessage response)
    {
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>(Ct);
    }
}
