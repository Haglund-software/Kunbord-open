using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using backend.Data;
using backend.Features;
using backend.Models;
using backend.Services;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace backend.Tests.Integration.Endpoints;

/// <summary>Usernames are stored encrypted, and they still have to be unique.</summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class UserProfileEncryptionTests(PostgresIntegrationFixture fixture)
{
    [Fact]
    public async Task StoredUsername_IsEncrypted_AndTheApiStillReturnsItReadable()
    {
        var ct = TestContext.Current.CancellationToken;
        var userId = NewUserId();
        using var client = fixture.CreateClientForUser(userId);
        var username = UniqueUsername("stored");

        (await SaveAsync(client, username)).EnsureSuccessStatusCode();

        using var scope = fixture.Factory.Services.CreateScope();
        var crypto = scope.ServiceProvider.GetRequiredService<ICryptoService>();
        var row = await scope.ServiceProvider.GetRequiredService<DataContext>().Users
            .AsNoTracking()
            .SingleAsync(u => u.Id == userId, ct);

        Assert.NotEqual(username, row.DisplayName);
        Assert.Equal(CryptoService.WrappedKeySize, row.DataKey.Length);
        Assert.Equal(crypto.HashUsername(username), row.DisplayNameHash);
        Assert.Equal(username, crypto.Decrypt(row.DisplayName, row.DataKey));

        var profile = await client.GetFromJsonAsync<UserInfoDto>("/api/user/info", ct);
        Assert.Equal(username, profile!.Username);
    }

    [Fact]
    public async Task SavingAgain_KeepsTheDataKey()
    {
        var ct = TestContext.Current.CancellationToken;
        var userId = NewUserId();
        using var client = fixture.CreateClientForUser(userId);
        var username = UniqueUsername("again");

        (await SaveAsync(client, username)).EnsureSuccessStatusCode();
        var keyBefore = await DataKeyOfAsync(userId, ct);

        var renamed = UniqueUsername("renamed");
        (await SaveAsync(client, renamed)).EnsureSuccessStatusCode();

        Assert.Equal(keyBefore, await DataKeyOfAsync(userId, ct));
        var profile = await client.GetFromJsonAsync<UserInfoDto>("/api/user/info", ct);
        Assert.Equal(renamed, profile!.Username);
    }

    [Fact]
    public async Task SavingTheProfile_ChangesTheConcurrencyStamp_SoAStaleIdentitySaveFails()
    {
        var ct = TestContext.Current.CancellationToken;
        var userId = NewUserId();
        using var client = fixture.CreateClientForUser(userId);
        (await SaveAsync(client, UniqueUsername("stamp"))).EnsureSuccessStatusCode();

        // Identity loads the row before the profile changes, then saves it after.
        using var scope = fixture.Factory.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<Microsoft.AspNetCore.Identity.UserManager<User>>();
        var stale = (await users.FindByIdAsync(userId.ToString()))!;

        var renamed = UniqueUsername("fresh");
        (await SaveAsync(client, renamed)).EnsureSuccessStatusCode();

        var result = await users.UpdateAsync(stale);
        Assert.False(result.Succeeded);
        var profile = await client.GetFromJsonAsync<UserInfoDto>("/api/user/info", ct);
        Assert.Equal(renamed, profile!.Username);
    }

    [Fact]
    public async Task MemberList_ShowsReadableUsernames()
    {
        var ct = TestContext.Current.CancellationToken;
        using var ownerClient = fixture.CreateClientForUser(NewUserId());
        var workspaceId = await CreateSharedWorkspaceAsync(ownerClient);

        var memberId = NewUserId();
        using var memberClient = fixture.CreateClientForUser(memberId);
        var username = UniqueUsername("member");
        (await SaveAsync(memberClient, username)).EnsureSuccessStatusCode();
        await fixture.AddCollaboratorAsync(ownerClient, workspaceId, memberId, ct: ct);

        var members = await ownerClient.GetFromJsonAsync<List<WorkspaceAccessDto>>(
            $"/api/workspaceaccess?workspaceId={workspaceId}", ct);
        var member = Assert.Single(members!, m => m.UserId == memberId);
        Assert.Equal(username, member.Username);
    }

    [Fact]
    public async Task TwoPeopleClaimingTheSameUsernameAtOnce_OnlyOneGetsIt()
    {
        var ct = TestContext.Current.CancellationToken;

        for (var round = 0; round < 5; round++)
        {
            using var first = fixture.CreateClientForUser(NewUserId());
            using var second = fixture.CreateClientForUser(NewUserId());
            var username = UniqueUsername("race");

            var responses = await Task.WhenAll(
                SaveAsync(first, username),
                SaveAsync(second, username));

            Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK);
            var loser = Assert.Single(responses, r => r.StatusCode == HttpStatusCode.BadRequest);
            var body = await loser.Content.ReadFromJsonAsync<JsonElement>(ct);
            Assert.Equal("username_taken", body.GetProperty("code").GetString());
        }
    }

    [Fact]
    public async Task UsernamesDifferingOnlyInCase_AreDifferentUsernames()
    {
        using var first = fixture.CreateClientForUser(NewUserId());
        using var second = fixture.CreateClientForUser(NewUserId());
        var lower = UniqueUsername("case");

        (await SaveAsync(first, lower)).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.OK, (await SaveAsync(second, lower.ToUpperInvariant())).StatusCode);
    }

    [Theory]
    [InlineData(32, CryptoService.UsernameHashSize, "x", "x", "CK_AspNetUsers_DataKey_WrappedLength")]
    [InlineData(CryptoService.WrappedKeySize, 0, "x", "x", "CK_AspNetUsers_DisplayNameHash_Length")]
    [InlineData(CryptoService.WrappedKeySize, CryptoService.UsernameHashSize, "", "x", "CK_AspNetUsers_DisplayName_NotEmpty")]
    [InlineData(CryptoService.WrappedKeySize, CryptoService.UsernameHashSize, "x", "readable@test.invalid", DataContext.EmailEncryptedConstraint)]
    public async Task Database_RejectsAMalformedProfile(
        int keyLength, int hashLength, string displayName, string email, string constraint)
    {
        var ct = TestContext.Current.CancellationToken;
        using var scope = fixture.Factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();
        context.Users.Add(new User
        {
            Email = email,
            DataKey = new byte[keyLength],
            DisplayName = displayName,
            DisplayNameHash = new byte[hashLength],
        });

        var ex = await Assert.ThrowsAsync<DbUpdateException>(() => context.SaveChangesAsync(ct));

        Assert.Contains(constraint, ex.InnerException!.Message);
    }

    private async Task<byte[]> DataKeyOfAsync(Guid userId, CancellationToken ct)
    {
        using var scope = fixture.Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<DataContext>().Users
            .AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => u.DataKey)
            .SingleAsync(ct);
    }

    private static Guid NewUserId() => TestUsers.Id($"user_profile_crypto_{Guid.NewGuid():N}");

    private static string UniqueUsername(string prefix) => $"{prefix}_{Guid.NewGuid():N}"[..20];

    private static Task<HttpResponseMessage> SaveAsync(HttpClient client, string username) =>
        client.PutAsJsonAsync(
            "/api/user/info",
            new PutUserInfoRequest { Username = username },
            TestContext.Current.CancellationToken);

    private static async Task<Guid> CreateSharedWorkspaceAsync(HttpClient client)
    {
        var ct = TestContext.Current.CancellationToken;
        var response = await client.PostAsJsonAsync(
            "/api/workspace",
            new CreateWorkspaceRequest { Name = $"Profiles {Guid.NewGuid():N}"[..24] },
            ct);
        response.EnsureSuccessStatusCode();
        var workspace = (await response.Content.ReadFromJsonAsync<WorkspaceDto>(ct))!;

        (await client.PutAsJsonAsync(
            $"/api/workspace/{workspace.Id}/publicity",
            new ChangeWorkspacePublicityRequest { Publicity = WorkspacePublicity.Shared },
            ct)).EnsureSuccessStatusCode();
        return workspace.Id;
    }
}
