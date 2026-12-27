using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using backend.Data;
using backend.Features;
using backend.Models;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Xunit;

namespace backend.Tests.Integration.Endpoints;

/// <summary>
/// Everyone in a workspace has one access row, the owner too, and only Workspaces.OwnerId says who owns it. The owner's row
/// says Admin, which must never show.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class WorkspaceMembershipTests(PostgresIntegrationFixture fixture)
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task EveryNewWorkspace_HasItsOwnerAsItsOnlyMember()
    {
        var (ownerId, owner) = NewUser("owner");
        using var _ = owner;
        // The first load creates the default workspace.
        var defaultId = Assert.Single((await owner.GetFromJsonAsync<List<WorkspaceDto>>("/api/workspace", Ct))!).Id;
        var privateId = await CreateWorkspaceAsync(owner, WorkspacePublicity.Private);
        var sharedId = await CreateWorkspaceAsync(owner, WorkspacePublicity.Shared);

        foreach (var workspaceId in (Guid[])[defaultId, privateId, sharedId])
        {
            var row = Assert.Single(await AccessRowsAsync(workspaceId));
            Assert.Equal((ownerId, WorkspacePermission.Admin), (row.UserId, row.Permission));
        }
    }

    [Fact]
    public async Task TheDatabase_KeepsTheOwnerAMember()
    {
        var (ownerId, owner) = NewUser("owner");
        var (memberId, member) = NewUser("member");
        using var _ = owner;
        using var __ = member;
        var workspaceId = await CreateWorkspaceAsync(owner, WorkspacePublicity.Shared);
        await fixture.AddCollaboratorAsync(owner, workspaceId, memberId, ct: Ct);
        var strangerId = await fixture.CreateAccountAsync("user_membership_stranger");

        await AssertRefusedAsync(
            $"""DELETE FROM "WorkspaceAccesses" WHERE "WorkspaceId" = {workspaceId} AND "UserId" = {ownerId}""");
        await AssertRefusedAsync(
            $"""UPDATE "Workspaces" SET "OwnerId" = {strangerId} WHERE "Id" = {workspaceId}""");

        // To a member, it takes one update, and the previous owner stays as an admin.
        await ExecuteAsync($"""UPDATE "Workspaces" SET "OwnerId" = {memberId} WHERE "Id" = {workspaceId}""");
        Assert.Equal("owner", await ListedAccessAsync(member, workspaceId));
        Assert.Equal("admin", await ListedAccessAsync(owner, workspaceId));
        Assert.Equal(
            new Dictionary<Guid, string> { [memberId] = "owner", [ownerId] = "admin" },
            await MemberPermissionsAsync(member, workspaceId));

        async Task AssertRefusedAsync(FormattableString sql)
        {
            var refused = await Assert.ThrowsAsync<PostgresException>(() => ExecuteAsync(sql));
            Assert.Equal(
                (PostgresErrorCodes.ForeignKeyViolation, WorkspaceOwnerConstraint.Name),
                (refused.SqlState, refused.ConstraintName));
        }
    }

    [Fact]
    public async Task GoingPrivateAndSharedAgain_KeepsTheOwnersRow_ButTurnsTheirEmailsOff()
    {
        var (ownerId, owner) = NewUser("owner");
        using var _ = owner;
        var workspaceId = await CreateWorkspaceAsync(owner, WorkspacePublicity.Shared);
        (await owner.PatchAsJsonAsync(
            $"/api/workspaceaccess/me/email-notifications?workspaceId={workspaceId}", new { interval = "daily" }, Ct))
            .EnsureSuccessStatusCode();
        (await owner.PatchAsJsonAsync($"/api/userworkspacesettings/{workspaceId}", new { stripedBoards = false }, Ct))
            .EnsureSuccessStatusCode();
        var before = Assert.Single(await AccessRowsAsync(workspaceId));
        Assert.NotNull(before.LastNotificationEmailAt);

        await SetPublicityAsync(owner, workspaceId, WorkspacePublicity.Private);

        // A private workspace shows no people, so its owner isn't listed either.
        Assert.Empty(await MemberPermissionsAsync(owner, workspaceId));
        AssertKeptWithoutEmails(Assert.Single(await AccessRowsAsync(workspaceId)));

        await SetPublicityAsync(owner, workspaceId, WorkspacePublicity.Shared);

        Assert.Equal(new Dictionary<Guid, string> { [ownerId] = "owner" }, await MemberPermissionsAsync(owner, workspaceId));
        AssertKeptWithoutEmails(Assert.Single(await AccessRowsAsync(workspaceId)));
        var settings = await owner.GetFromJsonAsync<UserWorkspaceSettingsDto>($"/api/userworkspacesettings/{workspaceId}", Ct);
        Assert.False(settings!.StripedBoards);

        void AssertKeptWithoutEmails(WorkspaceAccess row)
        {
            Assert.Equal((ownerId, before.JoinedAt), (row.UserId, row.JoinedAt));
            Assert.Equal((EmailNotificationInterval.Off, null), (row.EmailInterval, row.LastNotificationEmailAt));
        }
    }

    /// <summary>Up to 0.2.0, joining at the moment the workspace was made private could leave such a row.</summary>
    [Fact]
    public async Task ARowLeftInAPrivateWorkspace_DoesNotLetThePersonInWhenItIsShared()
    {
        var (ownerId, owner) = NewUser("owner");
        using var _ = owner;
        var workspaceId = await CreateWorkspaceAsync(owner, WorkspacePublicity.Private);
        var leftoverId = await fixture.CreateAccountAsync("user_membership_leftover");
        using var leftover = fixture.CreateClientForUser(leftoverId);
        await ExecuteAsync($"""
            INSERT INTO "WorkspaceAccesses" ("UserId", "WorkspaceId", "Permission", "EmailInterval")
            VALUES ({leftoverId}, {workspaceId}, 3, 0)
            """);
        Assert.Empty(await MemberPermissionsAsync(owner, workspaceId));

        await SetPublicityAsync(owner, workspaceId, WorkspacePublicity.Shared);

        Assert.Equal(ownerId, Assert.Single(await AccessRowsAsync(workspaceId)).UserId);
        Assert.Equal(new Dictionary<Guid, string> { [ownerId] = "owner" }, await MemberPermissionsAsync(owner, workspaceId));
        Assert.Equal(HttpStatusCode.NotFound, (await leftover.GetAsync($"/api/board?workspaceId={workspaceId}", Ct)).StatusCode);
    }

    [Theory]
    [InlineData(WorkspacePublicity.Private)]
    [InlineData(WorkspacePublicity.Shared)]
    public async Task TheOwner_IsTheOwner_InEveryResponseAboutTheWorkspace(WorkspacePublicity publicity)
    {
        var (_, owner) = NewUser("owner");
        using var __ = owner;

        var created = await JsonAsync(await owner.PostAsJsonAsync(
            "/api/workspace", new CreateWorkspaceRequest { Name = "Created", Publicity = publicity }, Ct));
        var workspaceId = created.GetProperty("id").GetGuid();

        Assert.Equal("owner", created.GetProperty("access").GetString());
        Assert.Equal("owner", await ListedAccessAsync(owner, workspaceId));
        var renamed = await JsonAsync(await owner.PatchAsJsonAsync(
            $"/api/workspace/{workspaceId}/name", new RenameWorkspaceRequest { Name = "Renamed" }, Ct));
        Assert.Equal("owner", renamed.GetProperty("access").GetString());
        var changed = await SetPublicityAsync(owner, workspaceId, WorkspacePublicity.Shared);
        Assert.Equal("owner", changed.GetProperty("access").GetString());
    }

    [Fact]
    public async Task TheOwner_IsTheOwner_ForTheOtherMembersToo_AndIsNotCounted()
    {
        var (ownerId, owner) = NewUser("owner");
        var (adminId, admin) = NewUser("admin");
        using var _ = owner;
        using var __ = admin;
        var workspaceId = await CreateWorkspaceAsync(owner, WorkspacePublicity.Shared);
        await fixture.AddCollaboratorAsync(owner, workspaceId, adminId, WorkspacePermission.Admin, Ct);

        var expected = new Dictionary<Guid, string> { [ownerId] = "owner", [adminId] = "admin" };
        Assert.Equal(expected, await MemberPermissionsAsync(owner, workspaceId));
        Assert.Equal(expected, await MemberPermissionsAsync(admin, workspaceId));
        Assert.Equal("admin", await ListedAccessAsync(admin, workspaceId));
        foreach (var client in (HttpClient[])[owner, admin])
        {
            var workspaces = await client.GetFromJsonAsync<List<WorkspaceDto>>("/api/workspace", Ct);
            Assert.Equal(1, Assert.Single(workspaces!, w => w.Id == workspaceId).NumberOfMembers);
        }

        // Opening an invite link answers with the access they already have, and leaves the link unused.
        var invite = (await (await owner.PostAsync($"/api/workspaceinvite?workspaceId={workspaceId}", null, Ct))
            .Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>(Ct))!;
        foreach (var (client, permission) in ((HttpClient, string)[])[(owner, "owner"), (admin, "admin")])
        {
            var joined = await client.PostAsJsonAsync(
                "/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, Ct);
            Assert.Equal(HttpStatusCode.OK, joined.StatusCode);
            Assert.Equal(permission, (await JsonAsync(joined)).GetProperty("permission").GetString());
        }
    }

    private (Guid Id, HttpClient Client) NewUser(string role)
    {
        var id = TestUsers.Id($"user_membership_{role}_{Guid.NewGuid():N}");
        return (id, fixture.CreateClientForUser(id));
    }

    private static async Task<Guid> CreateWorkspaceAsync(HttpClient owner, WorkspacePublicity publicity) =>
        (await JsonAsync(await owner.PostAsJsonAsync(
            "/api/workspace",
            new CreateWorkspaceRequest { Name = $"Member {Guid.NewGuid():N}"[..24], Publicity = publicity }, Ct)))
        .GetProperty("id").GetGuid();

    private static async Task<JsonElement> SetPublicityAsync(
        HttpClient owner, Guid workspaceId, WorkspacePublicity publicity) =>
        await JsonAsync(await owner.PutAsJsonAsync(
            $"/api/workspace/{workspaceId}/publicity", new ChangeWorkspacePublicityRequest { Publicity = publicity }, Ct));

    /// <summary>The caller's access in their workspace list, as it is written in the response.</summary>
    private static async Task<string?> ListedAccessAsync(HttpClient client, Guid workspaceId) =>
        (await JsonAsync(await client.GetAsync("/api/workspace", Ct))).EnumerateArray()
        .Single(w => w.GetProperty("id").GetGuid() == workspaceId)
        .GetProperty("access").GetString();

    private static async Task<Dictionary<Guid, string>> MemberPermissionsAsync(HttpClient client, Guid workspaceId) =>
        (await JsonAsync(await client.GetAsync($"/api/workspaceaccess?workspaceId={workspaceId}", Ct))).EnumerateArray()
        .ToDictionary(row => row.GetProperty("userId").GetGuid(), row => row.GetProperty("permission").GetString()!);

    private static async Task<JsonElement> JsonAsync(HttpResponseMessage response)
    {
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>(Ct);
    }

    private async Task<List<WorkspaceAccess>> AccessRowsAsync(Guid workspaceId)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<DataContext>().WorkspaceAccesses
            .AsNoTracking()
            .Where(wa => wa.WorkspaceId == workspaceId)
            .ToListAsync(Ct);
    }

    private async Task ExecuteAsync(FormattableString sql)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<DataContext>().Database.ExecuteSqlAsync(sql, Ct);
    }
}
