using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using backend.Authorization;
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
/// The list of every account. It is cached, and the test sign-in creates its users straight in the database, so a
/// test saves a user's profile through the API before it expects them in the list.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class UserListTests(PostgresIntegrationFixture fixture)
{
    private static readonly Guid GrayColorId = Guid.Parse("019e44cf-98c1-786e-bec3-891b90db4a60");

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task All_ShowsTheNameAndColorOfSomeoneWhoSharesNoWorkspace()
    {
        var strangerId = NewUserId();
        using var viewer = fixture.CreateClientForUser(NewUserId());
        using var stranger = fixture.CreateClientForUser(strangerId);
        var username = UniqueUsername("stranger");
        await SaveAsync(stranger, username, GrayColorId);

        var listed = Assert.Single(await ListAsync(viewer), u => u.Id == strangerId);

        Assert.Equal(username, listed.Username);
        Assert.Equal(GrayColorId, listed.AvatarColor?.Id);
    }

    [Fact]
    public async Task All_HoldsOnlyTheProfileAndRole()
    {
        using var client = fixture.CreateClientForUser(NewUserId());
        await SaveAsync(client, UniqueUsername("fields"));

        var users = await client.GetFromJsonAsync<JsonElement>("/api/user/all", Ct);

        Assert.NotEqual(0, users.GetArrayLength());
        Assert.All(users.EnumerateArray(), user => Assert.Equal(
            ["avatarColor", "id", "role", "username"],
            user.EnumerateObject().Select(p => p.Name).Order(StringComparer.Ordinal)));
    }

    [Fact]
    public async Task All_IsSortedByName_IgnoringCase()
    {
        using var first = fixture.CreateClientForUser(NewUserId());
        using var second = fixture.CreateClientForUser(NewUserId());
        var shared = Guid.NewGuid().ToString("N")[..12];
        await SaveAsync(second, $"{shared}_B");
        await SaveAsync(first, $"{shared}_a");

        var names = (await ListAsync(first)).Select(u => u.Username).Where(n => n.StartsWith(shared));

        Assert.Equal([$"{shared}_a", $"{shared}_B"], names);
    }

    [Fact]
    public async Task All_FollowsARename_AndADeletedAccount()
    {
        var userId = NewUserId();
        using var viewer = fixture.CreateClientForUser(NewUserId());
        using var client = fixture.CreateClientForUser(userId);
        await SaveAsync(client, UniqueUsername("before"));
        Assert.Contains(await ListAsync(viewer), u => u.Id == userId);

        var renamed = UniqueUsername("after");
        await SaveAsync(client, renamed);
        Assert.Equal(renamed, Assert.Single(await ListAsync(viewer), u => u.Id == userId).Username);

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync("/api/user/me", Ct)).StatusCode);
        Assert.DoesNotContain(await ListAsync(viewer), u => u.Id == userId);
    }

    [Fact]
    public async Task All_ShowsANewAccountAtOnce()
    {
        using var viewer = fixture.CreateClientForUser(NewUserId());
        await ListAsync(viewer);

        var username = UniqueUsername("signup");
        var registered = await RegisterAsync(username);

        Assert.Equal(username, Assert.Single(await ListAsync(viewer), u => u.Id == registered.UserId).Username);
    }

    [Fact]
    public async Task All_ShowsWhoTheOwnerIs_First()
    {
        // The tests share one database, so take the role from whoever holds it: the next sign-up becomes the Owner.
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            await scope.ServiceProvider.GetRequiredService<DataContext>().UserRoles
                .Where(r => r.RoleId == InstanceRoles.OwnerId)
                .ExecuteDeleteAsync(Ct);
        }

        // Named so that sorting by name alone would put the Owner after the member.
        var owner = await RegisterAsync(UniqueUsername("zz_owner"));
        var member = await RegisterAsync(UniqueUsername("aa_member"));
        Assert.Equal(InstanceRoles.Owner, owner.Role);

        using var viewer = fixture.CreateClientForUser(NewUserId());
        var users = await ListAsync(viewer);

        Assert.Equal(owner.UserId, users[0].Id);
        Assert.Equal(InstanceRoles.Owner, users[0].Role);
        Assert.All(users.Skip(1), u => Assert.Equal(InstanceRoles.Member, u.Role));
        Assert.Contains(users, u => u.Id == member.UserId);
    }

    [Fact]
    public async Task All_WithoutSession_IsUnauthorized()
    {
        using var client = fixture.Factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/user/all", Ct)).StatusCode);
    }

    private static Guid NewUserId() => TestUsers.Id($"user_list_{Guid.NewGuid():N}");

    private static string UniqueUsername(string prefix) => $"{prefix}_{Guid.NewGuid():N}"[..24];

    private static async Task<List<UserListEntryDto>> ListAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<List<UserListEntryDto>>("/api/user/all", Ct))!;

    /// <summary>A real sign-up, from a client that is thrown away.</summary>
    private async Task<RegisterResponse> RegisterAsync(string username)
    {
        using var visitor = fixture.Factory.CreateClient();
        var response = await visitor.PostAsJsonAsync(
            "/api/auth/register",
            new { email = $"list_{Guid.NewGuid():N}@example.com", password = "correct horse battery", username },
            Ct);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<RegisterResponse>(Ct))!;
    }

    private static async Task SaveAsync(HttpClient client, string username, Guid? avatarColorId = null)
    {
        var response = await client.PutAsJsonAsync(
            "/api/user/info",
            new PutUserInfoRequest { Username = username, AvatarColorId = avatarColorId },
            Ct);
        response.EnsureSuccessStatusCode();
    }
}
