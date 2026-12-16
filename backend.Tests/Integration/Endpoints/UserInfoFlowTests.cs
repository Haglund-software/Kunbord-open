using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using backend.Models;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Xunit;
using backend.Features;

namespace backend.Tests.Integration.Endpoints;

[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class UserInfoFlowTests(PostgresIntegrationFixture fixture)
{
    private static readonly Guid GrayColorId = Guid.Parse("019e44cf-98c1-786e-bec3-891b90db4a60");

    private static string UniqueUsername(string prefix)
    {
        var value = $"{prefix}_{Guid.NewGuid():N}";
        return value.Length <= 40 ? value : value[..40];
    }

    private static async Task<string> ReadErrorCodeAsync(HttpResponseMessage response)
    {
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        return body.GetProperty("code").GetString() ?? string.Empty;
    }

    private static async Task<(WorkspaceDto Workspace, WorkspaceInviteCreatedDto Invite)> CreateSharedWorkspaceWithInviteAsync(
        HttpClient ownerClient)
    {
        var workspaceName = $"Profile Flow {Guid.NewGuid():N}"[..32];
        var createResponse = await ownerClient.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = workspaceName,
        });
        createResponse.EnsureSuccessStatusCode();
        var workspace = await createResponse.Content.ReadFromJsonAsync<WorkspaceDto>();
        Assert.NotNull(workspace);

        await ownerClient.PatchAsJsonAsync(
            $"/api/workspace/{workspace.Id}",
            new PatchWorkspaceRequest
            {
                Name = workspaceName,
                Publicity = WorkspacePublicity.Shared,
            });

        var inviteResponse = await ownerClient.PostAsJsonAsync(
            $"/api/workspaceinvite?workspaceId={workspace.Id}",
            new { });
        inviteResponse.EnsureSuccessStatusCode();
        var invite = await inviteResponse.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>();
        Assert.NotNull(invite);

        return (workspace, invite);
    }

    [Fact]
    public async Task PutUserInfo_ThenGetUserInfo_ReturnsProfile()
    {
        var userId = TestUsers.Id($"user_profile_{Guid.NewGuid():N}");
        using var client = fixture.CreateClientForUser(userId);

        // The name from sign-up (the test sign-in uses the test user's name), under the account's own id.
        var before = await client.GetFromJsonAsync<UserInfoDto>("/api/user/info", TestContext.Current.CancellationToken);
        Assert.NotNull(before);
        Assert.Equal(userId, before.Id);
        Assert.Equal(TestUsers.NameOf(userId), before.Username);

        var username = UniqueUsername("alice");
        var putResponse = await client.PutAsJsonAsync("/api/user/info", new PutUserInfoRequest
        {
            Username = username,
        }, cancellationToken: TestContext.Current.CancellationToken);
        putResponse.EnsureSuccessStatusCode();

        var profile = await putResponse.Content.ReadFromJsonAsync<UserInfoDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(profile);
        Assert.Equal(username, profile.Username);

        var getAfter = await client.GetAsync("/api/user/info", TestContext.Current.CancellationToken);
        getAfter.EnsureSuccessStatusCode();
        var fetched = await getAfter.Content.ReadFromJsonAsync<UserInfoDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(fetched);
        Assert.Equal(profile.Id, fetched.Id);
        Assert.Equal(username, fetched.Username);
    }

    [Fact]
    public async Task JoinWorkspace_ThenPutProfile_AppearsInAccessList()
    {
        var ownerId = TestUsers.Id($"user_owner_{Guid.NewGuid():N}");
        var joinerId = TestUsers.Id($"user_joiner_{Guid.NewGuid():N}");
        using var ownerClient = fixture.CreateClientForUser(ownerId);
        using var joinerClient = fixture.CreateClientForUser(joinerId);

        var (workspace, invite) = await CreateSharedWorkspaceWithInviteAsync(ownerClient);

        var joinResponse = await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, cancellationToken: TestContext.Current.CancellationToken);
        joinResponse.EnsureSuccessStatusCode();

        var username = UniqueUsername("bob");
        var putResponse = await joinerClient.PutAsJsonAsync("/api/user/info", new PutUserInfoRequest
        {
            Username = username,
        }, cancellationToken: TestContext.Current.CancellationToken);
        putResponse.EnsureSuccessStatusCode();

        var accessResponse = await ownerClient.GetAsync($"/api/workspaceaccess?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        accessResponse.EnsureSuccessStatusCode();
        var accessList = await accessResponse.Content.ReadFromJsonAsync<List<WorkspaceAccessDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(accessList);

        var joinerAccess = accessList.Single(a => a.UserId == joinerId);
        Assert.Equal(username, joinerAccess.Username);
    }

    [Fact]
    public async Task GetUserInfo_CrossUser_WithoutSharedWorkspace_ReturnsNotFound()
    {
        var viewerId = TestUsers.Id($"user_viewer_{Guid.NewGuid():N}");
        var strangerId = TestUsers.Id($"user_stranger_{Guid.NewGuid():N}");
        using var viewerClient = fixture.CreateClientForUser(viewerId);
        using var strangerClient = fixture.CreateClientForUser(strangerId);

        await strangerClient.PutAsJsonAsync("/api/user/info", new PutUserInfoRequest
        {
            Username = UniqueUsername("stranger"),
        }, cancellationToken: TestContext.Current.CancellationToken);

        var response = await viewerClient.GetAsync($"/api/user/info?userId={strangerId}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("not_found", await ReadErrorCodeAsync(response));
    }

    [Fact]
    public async Task GetUserInfo_CrossUser_WithSharedWorkspace_ReturnsProfile()
    {
        var ownerId = TestUsers.Id($"user_owner_{Guid.NewGuid():N}");
        var joinerId = TestUsers.Id($"user_joiner_{Guid.NewGuid():N}");
        using var ownerClient = fixture.CreateClientForUser(ownerId);
        using var joinerClient = fixture.CreateClientForUser(joinerId);

        var (_, invite) = await CreateSharedWorkspaceWithInviteAsync(ownerClient);

        await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, cancellationToken: TestContext.Current.CancellationToken);

        var username = UniqueUsername("bob");
        await joinerClient.PutAsJsonAsync("/api/user/info", new PutUserInfoRequest
        {
            Username = username,
        }, cancellationToken: TestContext.Current.CancellationToken);

        var response = await ownerClient.GetAsync($"/api/user/info?userId={joinerId}", TestContext.Current.CancellationToken);
        response.EnsureSuccessStatusCode();
        var profile = await response.Content.ReadFromJsonAsync<UserInfoDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(profile);
        Assert.Equal(username, profile.Username);
    }

    [Fact]
    public async Task GetUserInfo_CrossUser_RightAfterJoining_ReturnsTheSignUpName()
    {
        var ownerId = TestUsers.Id($"user_owner_{Guid.NewGuid():N}");
        var joinerId = TestUsers.Id($"user_joiner_{Guid.NewGuid():N}");
        using var ownerClient = fixture.CreateClientForUser(ownerId);
        using var joinerClient = fixture.CreateClientForUser(joinerId);

        var (_, invite) = await CreateSharedWorkspaceWithInviteAsync(ownerClient);

        await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, cancellationToken: TestContext.Current.CancellationToken);

        var profile = await ownerClient.GetFromJsonAsync<UserInfoDto>($"/api/user/info?userId={joinerId}", TestContext.Current.CancellationToken);
        Assert.NotNull(profile);
        Assert.Equal(joinerId, profile.Id);
        Assert.Equal(TestUsers.NameOf(joinerId), profile.Username);
    }

    [Fact]
    public async Task PutUserInfo_DuplicateUsername_ReturnsBadRequest()
    {
        var firstUserId = TestUsers.Id($"user_first_{Guid.NewGuid():N}");
        var secondUserId = TestUsers.Id($"user_second_{Guid.NewGuid():N}");
        using var firstClient = fixture.CreateClientForUser(firstUserId);
        using var secondClient = fixture.CreateClientForUser(secondUserId);

        var username = $"taken_{Guid.NewGuid():N}"[..20];
        var firstPut = await firstClient.PutAsJsonAsync("/api/user/info", new PutUserInfoRequest
        {
            Username = username,
        }, cancellationToken: TestContext.Current.CancellationToken);
        firstPut.EnsureSuccessStatusCode();

        var secondPut = await secondClient.PutAsJsonAsync("/api/user/info", new PutUserInfoRequest
        {
            Username = username,
        }, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, secondPut.StatusCode);
        Assert.Equal("username_taken", await ReadErrorCodeAsync(secondPut));
    }

    [Fact]
    public async Task PutUserInfo_UsernameTooLong_ReturnsBadRequest()
    {
        var userId = TestUsers.Id($"user_longname_{Guid.NewGuid():N}");
        using var client = fixture.CreateClientForUser(userId);

        var response = await client.PutAsJsonAsync("/api/user/info", new PutUserInfoRequest
        {
            Username = new string('a', 256),
        }, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task PutUserInfo_AfterProfileUpdate_ReflectsInWorkspaceAccessList()
    {
        var ownerId = TestUsers.Id($"user_owner_{Guid.NewGuid():N}");
        var joinerId = TestUsers.Id($"user_joiner_{Guid.NewGuid():N}");
        using var ownerClient = fixture.CreateClientForUser(ownerId);
        using var joinerClient = fixture.CreateClientForUser(joinerId);

        var (workspace, invite) = await CreateSharedWorkspaceWithInviteAsync(ownerClient);

        await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, cancellationToken: TestContext.Current.CancellationToken);

        var initialUsername = UniqueUsername("bob");
        var updatedUsername = UniqueUsername("robert");
        await joinerClient.PutAsJsonAsync("/api/user/info", new PutUserInfoRequest
        {
            Username = initialUsername,
        }, cancellationToken: TestContext.Current.CancellationToken);

        await ownerClient.GetAsync($"/api/workspaceaccess?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);

        var updateResponse = await joinerClient.PutAsJsonAsync("/api/user/info", new PutUserInfoRequest
        {
            Username = updatedUsername,
            AvatarColorId = GrayColorId,
        }, cancellationToken: TestContext.Current.CancellationToken);
        updateResponse.EnsureSuccessStatusCode();

        var accessResponse = await ownerClient.GetAsync($"/api/workspaceaccess?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        accessResponse.EnsureSuccessStatusCode();
        var accessList = await accessResponse.Content.ReadFromJsonAsync<List<WorkspaceAccessDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(accessList);

        var joinerAccess = accessList.Single(a => a.UserId == joinerId);
        Assert.Equal(updatedUsername, joinerAccess.Username);
        Assert.NotNull(joinerAccess.AvatarColor);
        Assert.Equal(GrayColorId, joinerAccess.AvatarColor!.Id);
        Assert.Equal("#7f8c8d", joinerAccess.AvatarColor.HexCode);
    }

    [Fact]
    public async Task PutUserInfo_WithValidAvatarColor_ReturnsColorInProfileAndAccessList()
    {
        var ownerId = TestUsers.Id($"user_owner_{Guid.NewGuid():N}");
        var joinerId = TestUsers.Id($"user_joiner_{Guid.NewGuid():N}");
        using var ownerClient = fixture.CreateClientForUser(ownerId);
        using var joinerClient = fixture.CreateClientForUser(joinerId);

        var (workspace, invite) = await CreateSharedWorkspaceWithInviteAsync(ownerClient);

        await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, cancellationToken: TestContext.Current.CancellationToken);

        var username = UniqueUsername("color_user");
        var putResponse = await joinerClient.PutAsJsonAsync("/api/user/info", new PutUserInfoRequest
        {
            Username = username,
            AvatarColorId = GrayColorId,
        }, cancellationToken: TestContext.Current.CancellationToken);
        putResponse.EnsureSuccessStatusCode();

        var profile = await putResponse.Content.ReadFromJsonAsync<UserInfoDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(profile);
        Assert.NotNull(profile.AvatarColor);
        Assert.Equal(GrayColorId, profile.AvatarColor!.Id);
        Assert.Equal("Gray", profile.AvatarColor.Name);

        var getResponse = await joinerClient.GetAsync("/api/user/info", TestContext.Current.CancellationToken);
        getResponse.EnsureSuccessStatusCode();
        var fetched = await getResponse.Content.ReadFromJsonAsync<UserInfoDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(fetched?.AvatarColor);
        Assert.Equal(GrayColorId, fetched.AvatarColor!.Id);

        var accessResponse = await ownerClient.GetAsync($"/api/workspaceaccess?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        accessResponse.EnsureSuccessStatusCode();
        var accessList = await accessResponse.Content.ReadFromJsonAsync<List<WorkspaceAccessDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(accessList);

        var joinerAccess = accessList.Single(a => a.UserId == joinerId);
        Assert.NotNull(joinerAccess.AvatarColor);
        Assert.Equal(GrayColorId, joinerAccess.AvatarColor!.Id);
    }

    [Fact]
    public async Task PutUserInfo_InvalidAvatarColor_ReturnsBadRequest()
    {
        var userId = TestUsers.Id($"user_bad_color_{Guid.NewGuid():N}");
        using var client = fixture.CreateClientForUser(userId);

        var response = await client.PutAsJsonAsync("/api/user/info", new PutUserInfoRequest
        {
            Username = UniqueUsername("bad_color"),
            AvatarColorId = Guid.NewGuid(),
        }, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("invalid_avatar_color", await ReadErrorCodeAsync(response));
    }

    [Fact]
    public async Task GetUserInfo_AfterUserRemovedFromWorkspace_ReturnsNotFound()
    {
        var ownerId = TestUsers.Id($"user_owner_{Guid.NewGuid():N}");
        var joinerId = TestUsers.Id($"user_joiner_{Guid.NewGuid():N}");
        using var ownerClient = fixture.CreateClientForUser(ownerId);
        using var joinerClient = fixture.CreateClientForUser(joinerId);

        var (workspace, invite) = await CreateSharedWorkspaceWithInviteAsync(ownerClient);

        await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, cancellationToken: TestContext.Current.CancellationToken);

        await joinerClient.PutAsJsonAsync("/api/user/info", new PutUserInfoRequest
        {
            Username = UniqueUsername("bob"),
        }, cancellationToken: TestContext.Current.CancellationToken);

        var beforeRemoval = await ownerClient.GetAsync($"/api/user/info?userId={joinerId}", TestContext.Current.CancellationToken);
        beforeRemoval.EnsureSuccessStatusCode();

        var removeResponse = await ownerClient.DeleteAsync($"/api/workspaceaccess?workspaceId={workspace.Id}&userId={joinerId}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NoContent, removeResponse.StatusCode);

        var afterRemoval = await ownerClient.GetAsync($"/api/user/info?userId={joinerId}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NotFound, afterRemoval.StatusCode);
        Assert.Equal("not_found", await ReadErrorCodeAsync(afterRemoval));
    }
}
