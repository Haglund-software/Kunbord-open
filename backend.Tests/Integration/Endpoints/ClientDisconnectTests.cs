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
