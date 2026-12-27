using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using backend.Authorization;
using backend.Data;
using backend.Features;
using backend.Models;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace backend.Tests.Integration.Endpoints;

/// <summary>Who may see and change roles, permissions and the AI switch of the whole Kunbord, and what they do.</summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class InstancePermissionsTests(PostgresIntegrationFixture fixture) : IAsyncLifetime
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public ValueTask InitializeAsync() => ValueTask.CompletedTask;

    public async ValueTask DisposeAsync() => await fixture.ResetInstanceAsync();

    [Fact]
    public async Task TheOwner_ChangesAUsersPermissions_OneAtATime()
    {
        using var owner = await SignInAsync(InstanceRoles.Owner);
        using var user = await SignInAsync(InstanceRoles.Member, ai: false, workspaces: true);

        var changed = await ReadAsync<InstancePermissionsDto>(await PatchAsync(owner, user, ai: true));

        Assert.Equal(new InstancePermissionsDto(user.Id, true, true, true), changed);
        Assert.Equal(changed, await PermissionsOfAsync(owner, user));
        await AssertSessionAsync(user, InstanceRoles.Member, ai: true, workspaces: true);

        await ReadAsync<InstancePermissionsDto>(await PatchAsync(owner, user, workspaces: false));
        await AssertSessionAsync(user, InstanceRoles.Member, ai: true, workspaces: false);
    }

    [Fact]
    public async Task AnAdmin_ChangesUsers_ButNotAdminsThemselvesOrTheOwner()
    {
        using var owner = await SignInAsync(InstanceRoles.Owner);
        using var admin = await SignInAsync(InstanceRoles.Admin, ai: false, workspaces: false);
        using var otherAdmin = await SignInAsync(InstanceRoles.Admin, ai: false, workspaces: false);
        using var user = await SignInAsync(InstanceRoles.Member, ai: false, workspaces: false);

        Assert.Equal(HttpStatusCode.OK, (await PatchAsync(admin, user, ai: true)).StatusCode);
        foreach (var target in new[] { admin, otherAdmin, owner })
            await AssertRefusedAsync(await PatchAsync(admin, target, ai: true, workspaces: true));

        await AssertSessionAsync(admin, InstanceRoles.Admin, ai: false, workspaces: false);
        await AssertSessionAsync(otherAdmin, InstanceRoles.Admin, ai: false, workspaces: false);
        Assert.False((await PermissionsOfAsync(admin, admin)).CanChange);
        Assert.False((await PermissionsOfAsync(admin, otherAdmin)).CanChange);
        Assert.False((await PermissionsOfAsync(admin, owner)).CanChange);
        Assert.True((await PermissionsOfAsync(admin, user)).CanChange);

        // The Owner may change an Admin's.
        Assert.Equal(HttpStatusCode.OK, (await PatchAsync(owner, admin, ai: true)).StatusCode);
        await AssertSessionAsync(admin, InstanceRoles.Admin, ai: true, workspaces: false);
    }

    [Fact]
    public async Task AUser_CanNeitherSeeNorChangeAnything()
    {
        using var user = await SignInAsync(InstanceRoles.Member, ai: false);
        using var other = await SignInAsync(InstanceRoles.Member);

        await AssertRefusedAsync(await user.Client.GetAsync("/api/instance/permissions", Ct));
        await AssertRefusedAsync(await PatchAsync(user, user, ai: true));
        await AssertRefusedAsync(await PatchAsync(user, other, workspaces: false));
        await AssertRefusedAsync(await PutRoleAsync(user, user, InstanceRoles.Admin));
        await AssertRefusedAsync(await PutAiAsync(user, false));
        await AssertSessionAsync(user, InstanceRoles.Member, ai: false, workspaces: true);
    }

    [Fact]
    public async Task WithoutSession_EverythingIsUnauthorized()
    {
        using var user = await SignInAsync(InstanceRoles.Member);
        using var visitor = new SignedIn(fixture.Factory.CreateClient(), Guid.Empty);

        foreach (var response in new[]
                 {
                     await visitor.Client.GetAsync("/api/instance/permissions", Ct),
                     await PatchAsync(visitor, user, ai: true),
                     await PutRoleAsync(visitor, user, InstanceRoles.Admin),
                     await PutAiAsync(visitor, false),
                 })
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task TheOwner_MayAlwaysDoEverything_AndIsNeverChanged()
    {
        using var owner = await SignInAsync(InstanceRoles.Owner, ai: false, workspaces: false);

        await AssertSessionAsync(owner, InstanceRoles.Owner, ai: true, workspaces: true);
        Assert.Equal(new InstancePermissionsDto(owner.Id, true, true, false), await PermissionsOfAsync(owner, owner));
        await AssertRefusedAsync(await PatchAsync(owner, owner, ai: false));
        await AssertRefusedAsync(await PutRoleAsync(owner, owner, InstanceRoles.Member));
        await AssertSessionAsync(owner, InstanceRoles.Owner, ai: true, workspaces: true);
    }

    [Fact]
    public async Task TheOwner_MakesAnAdmin_AndAUserAgain_AndTheListFollows()
    {
        using var owner = await SignInAsync(InstanceRoles.Owner);
        using var user = await SignInAsync(InstanceRoles.Member, ai: false, workspaces: true);
        await ListedRoleAsync(owner, user); // cached from here on

        // Twice: making an Admin an Admin changes nothing.
        for (var i = 0; i < 2; i++)
            Assert.Equal(
                new InstanceRoleDto(user.Id, InstanceRoles.Admin),
                await ReadAsync<InstanceRoleDto>(await PutRoleAsync(owner, user, InstanceRoles.Admin)));
        await AssertSessionAsync(user, InstanceRoles.Admin, ai: false, workspaces: true);
        Assert.Equal(InstanceRoles.Admin, await ListedRoleAsync(owner, user));
        Assert.Equal(HttpStatusCode.OK, (await user.Client.GetAsync("/api/instance/permissions", Ct)).StatusCode);

        await ReadAsync<InstanceRoleDto>(await PutRoleAsync(owner, user, InstanceRoles.Member));
        await AssertSessionAsync(user, InstanceRoles.Member, ai: false, workspaces: true);
        Assert.Equal(InstanceRoles.Member, await ListedRoleAsync(owner, user));
        await AssertRefusedAsync(await user.Client.GetAsync("/api/instance/permissions", Ct));
    }

    /// <summary>Accounts without a role row count as Members, and a test user has none until it is given a role.</summary>
    [Fact]
    public async Task AnAccountWithoutARoleRow_IsAMember_AndCanBeMadeAdmin()
    {
        using var owner = await SignInAsync(InstanceRoles.Owner);
        var id = TestUsers.Id($"user_instance_{Guid.NewGuid():N}");
        using var user = new SignedIn(fixture.CreateClientForUser(id), id);

        await AssertSessionAsync(user, InstanceRoles.Member, ai: true, workspaces: true);
        Assert.True((await PermissionsOfAsync(owner, user)).CanChange);

        await ReadAsync<InstanceRoleDto>(await PutRoleAsync(owner, user, InstanceRoles.Admin));
        await AssertSessionAsync(user, InstanceRoles.Admin, ai: true, workspaces: true);
    }

    /// <summary>Two clicks, or two tabs: each is saved or told to try again, and the account ends with one role.</summary>
    [Fact]
    public async Task RoleChangesAtTheSameTime_LeaveOneRole()
    {
        using var owner = await SignInAsync(InstanceRoles.Owner);
        using var user = await SignInAsync(InstanceRoles.Member);

        var responses = await Task.WhenAll(Enumerable.Range(0, 6).Select(i =>
            PutRoleAsync(owner, user, i % 2 == 0 ? InstanceRoles.Admin : InstanceRoles.Member)));

        Assert.All(responses, r => Assert.Contains(r.StatusCode, new[] { HttpStatusCode.OK, HttpStatusCode.Conflict }));
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();
        Assert.Equal(1, await context.UserRoles.CountAsync(r => r.UserId == user.Id, Ct));
    }

    [Fact]
    public async Task AnAdmin_CannotChangeRoles()
    {
        using var admin = await SignInAsync(InstanceRoles.Admin);
        using var otherAdmin = await SignInAsync(InstanceRoles.Admin);
        using var user = await SignInAsync(InstanceRoles.Member);

        await AssertRefusedAsync(await PutRoleAsync(admin, user, InstanceRoles.Admin));
        await AssertRefusedAsync(await PutRoleAsync(admin, otherAdmin, InstanceRoles.Member));
        await AssertSessionAsync(otherAdmin, InstanceRoles.Admin, ai: true, workspaces: true);
    }

    [Theory]
    [InlineData(InstanceRoles.Owner)]
    [InlineData("admin")]
    [InlineData("")]
    public async Task ARoleThatCannotBeGiven_IsRefused(string role)
    {
        using var owner = await SignInAsync(InstanceRoles.Owner);
        using var user = await SignInAsync(InstanceRoles.Member);

        Assert.Equal(HttpStatusCode.BadRequest, (await PutRoleAsync(owner, user, role)).StatusCode);
        await AssertSessionAsync(user, InstanceRoles.Member, ai: true, workspaces: true);
    }

    [Fact]
    public async Task EmptyRequests_AndUnknownUsers_AreRefused()
    {
        using var owner = await SignInAsync(InstanceRoles.Owner);
        using var user = await SignInAsync(InstanceRoles.Member);
        using var nobody = new SignedIn(fixture.Factory.CreateClient(), Guid.NewGuid());

        Assert.Equal(HttpStatusCode.BadRequest, (await PatchAsync(owner, user)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await PatchAsync(owner, nobody, ai: true)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await PutRoleAsync(owner, nobody, InstanceRoles.Admin)).StatusCode);
        // Not read as "turn it off".
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await owner.Client.PutAsJsonAsync("/api/instance/ai", new { }, Ct)).StatusCode);
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await owner.Client.PutAsJsonAsync("/api/instance/ai", new { enabled = (bool?)null }, Ct)).StatusCode);
        await AssertSessionAsync(owner, InstanceRoles.Owner, ai: true, workspaces: true);
    }

    [Theory]
    [InlineData(InstanceRoles.Owner)]
    [InlineData(InstanceRoles.Admin)]
    public async Task TheOwnerAndAdmins_TurnAiOffAndOn_ForEveryone(string role)
    {
        using var manager = await SignInAsync(role);
        using var user = await SignInAsync(InstanceRoles.Member);

        Assert.Equal(new InstanceAiDto(false), await ReadAsync<InstanceAiDto>(await PutAiAsync(manager, false)));
        // The permission stays: it applies again when AI is back on.
        await AssertSessionAsync(user, InstanceRoles.Member, ai: true, workspaces: true, aiEnabled: false);

        await ReadAsync<InstanceAiDto>(await PutAiAsync(manager, true));
        await AssertSessionAsync(user, InstanceRoles.Member, ai: true, workspaces: true);
    }

    [Fact]
    public async Task ANewAccount_StartsWithoutAi_ButMayCreateWorkspaces()
    {
        using var owner = await SignInAsync(InstanceRoles.Owner);
        using var visitor = fixture.Factory.CreateClient();
        var response = await visitor.PostAsJsonAsync(
            "/api/auth/register",
            new
            {
                email = $"new_{Guid.NewGuid():N}@example.com",
                password = "correct horse battery",
                username = $"new_{Guid.NewGuid():N}"[..24],
            },
            Ct);
        var registered = await ReadAsync<RegisterResponse>(response, HttpStatusCode.Created);

        await AssertSessionAsync(
            new SignedIn(visitor, registered.UserId), InstanceRoles.Member, ai: false, workspaces: true);
    }

    [Fact]
    public async Task WithoutThePermission_NoWorkspaceIsCreated_ExceptTheAutomaticOne()
    {
        using var user = await SignInAsync(InstanceRoles.Member, workspaces: false);

        // The first load gives someone without any workspace a private one.
        var own = Assert.Single((await user.Client.GetFromJsonAsync<List<WorkspaceDto>>("/api/workspace", Ct))!);
        Assert.Equal(WorkspacePublicity.Private, own.Publicity);

        var refused = await CreateWorkspaceAsync(user);
        await AssertRefusedAsync(refused, WorkspaceEndpoints.CreationNotAllowedCode);
        Assert.Single((await user.Client.GetFromJsonAsync<List<WorkspaceDto>>("/api/workspace", Ct))!);

        await fixture.SetPermissionsAsync(user.Id, ai: false, workspaces: true, Ct);
        Assert.Equal(HttpStatusCode.Created, (await CreateWorkspaceAsync(user)).StatusCode);
    }

    /// <summary>
    /// Identity writes every column of the account when it saves, for example to count a wrong password. Such a save
    /// that loaded the account before the change must fail, not put the old permission back.
    /// </summary>
    [Fact]
    public async Task AnAccountSaveFromBeforeTheChange_DoesNotUndoIt()
    {
        using var owner = await SignInAsync(InstanceRoles.Owner);
        using var user = await SignInAsync(InstanceRoles.Member, ai: true);
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<User>>();
        var loadedBefore = await users.FindByIdAsync(user.Id.ToString());
        Assert.NotNull(loadedBefore);

        Assert.Equal(HttpStatusCode.OK, (await PatchAsync(owner, user, ai: false)).StatusCode);

        Assert.False((await users.UpdateAsync(loadedBefore)).Succeeded);
        await AssertSessionAsync(user, InstanceRoles.Member, ai: false, workspaces: true);
    }

    private sealed record SignedIn(HttpClient Client, Guid Id) : IDisposable
    {
        public void Dispose() => Client.Dispose();
    }

    private async Task<SignedIn> SignInAsync(string role, bool ai = true, bool workspaces = true)
    {
        var id = TestUsers.Id($"user_instance_{Guid.NewGuid():N}");
        var client = fixture.CreateClientForUser(id);
        // The first request creates the account.
        (await client.GetAsync("/api/user/me", Ct)).EnsureSuccessStatusCode();
        await fixture.SetInstanceRoleAsync(id, role, Ct);
        await fixture.SetPermissionsAsync(id, ai, workspaces, Ct);
        return new SignedIn(client, id);
    }

    private static Task<HttpResponseMessage> PatchAsync(
        SignedIn caller, SignedIn target, bool? ai = null, bool? workspaces = null) =>
        caller.Client.PatchAsJsonAsync(
            "/api/instance/permissions",
            new PatchInstancePermissionsRequest { UserId = target.Id, CanUseAi = ai, CanCreateWorkspaces = workspaces },
            Ct);

    private static Task<HttpResponseMessage> PutRoleAsync(SignedIn caller, SignedIn target, string role) =>
        caller.Client.PutAsJsonAsync(
            "/api/instance/role", new PutInstanceRoleRequest { UserId = target.Id, Role = role }, Ct);

    private static Task<HttpResponseMessage> PutAiAsync(SignedIn caller, bool enabled) =>
        caller.Client.PutAsJsonAsync("/api/instance/ai", new PutInstanceAiRequest { Enabled = enabled }, Ct);

    private static Task<HttpResponseMessage> CreateWorkspaceAsync(SignedIn caller) =>
        caller.Client.PostAsJsonAsync(
            "/api/workspace", new CreateWorkspaceRequest { Name = $"W {Guid.NewGuid():N}"[..20] }, Ct);

    private static async Task<InstancePermissionsDto> PermissionsOfAsync(SignedIn caller, SignedIn target)
    {
        var all = await caller.Client.GetFromJsonAsync<List<InstancePermissionsDto>>("/api/instance/permissions", Ct);
        return Assert.Single(all!, p => p.UserId == target.Id);
    }

    private static async Task<string> ListedRoleAsync(SignedIn caller, SignedIn target)
    {
        var all = await caller.Client.GetFromJsonAsync<List<UserListEntryDto>>("/api/user/all", Ct);
        return Assert.Single(all!, u => u.Id == target.Id).Role;
    }

    private static async Task AssertSessionAsync(
        SignedIn caller, string role, bool ai, bool workspaces, bool aiEnabled = true)
    {
        var session = (await caller.Client.GetFromJsonAsync<SessionDto>("/api/auth/session", Ct))!;
        Assert.Equal(
            (role, ai, workspaces, aiEnabled),
            (session.Role, session.CanUseAi, session.CanCreateWorkspaces, session.AiEnabled));
    }

    private static async Task AssertRefusedAsync(
        HttpResponseMessage response, string code = InstanceEndpoints.NotAllowedCode)
    {
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(Ct);
        Assert.Equal(code, body.GetProperty("code").GetString());
    }

    private static async Task<T> ReadAsync<T>(
        HttpResponseMessage response, HttpStatusCode expected = HttpStatusCode.OK)
    {
        Assert.Equal(expected, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<T>(Ct))!;
    }
}
