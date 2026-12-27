using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using backend.Data;
using backend.Models;
using backend.Services;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using backend.Util;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using backend.Features;

namespace backend.Tests.Integration.Endpoints;

[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class WorkspaceInviteFlowTests(PostgresIntegrationFixture fixture)
{
    private HttpClient CreateOwnerClient() =>
        fixture.CreateClientForUser($"user_integration_owner_{Guid.NewGuid():N}");

    private static async Task<WorkspaceDto> CreateSharedWorkspaceAsync(HttpClient ownerClient)
    {
        var workspaceName = $"Invite Flow {Guid.NewGuid():N}"[..32];

        var createResponse = await ownerClient.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = workspaceName,
        });
        createResponse.EnsureSuccessStatusCode();

        var workspace = await createResponse.Content.ReadFromJsonAsync<WorkspaceDto>();
        Assert.NotNull(workspace);

        var patchResponse = await ownerClient.PatchAsJsonAsync(
            $"/api/workspace/{workspace.Id}",
            new PatchWorkspaceRequest
            {
                Name = workspaceName,
                Publicity = WorkspacePublicity.Shared,
            });
        patchResponse.EnsureSuccessStatusCode();

        var sharedWorkspace = await patchResponse.Content.ReadFromJsonAsync<WorkspaceDto>();
        Assert.NotNull(sharedWorkspace);
        Assert.Equal(WorkspacePublicity.Shared, sharedWorkspace.Publicity);
        return sharedWorkspace;
    }

    private static async Task<WorkspaceInviteCreatedDto> CreateInviteAsync(
        HttpClient ownerClient,
        Guid workspaceId)
    {
        var inviteResponse = await ownerClient.PostAsJsonAsync(
            $"/api/workspaceinvite?workspaceId={workspaceId}",
            new { });
        Assert.Equal(HttpStatusCode.Created, inviteResponse.StatusCode);

        var invite = await inviteResponse.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>();
        Assert.NotNull(invite);
        return invite;
    }

    [Fact]
    public async Task GetWorkspaceInvites_ReturnsCreatedInvite()
    {
        using var ownerClient = CreateOwnerClient();
        var workspace = await CreateSharedWorkspaceAsync(ownerClient);
        var invite = await CreateInviteAsync(ownerClient, workspace.Id);

        var listResponse = await ownerClient.GetAsync($"/api/workspaceinvite?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, listResponse.StatusCode);

        var invites = await listResponse.Content.ReadFromJsonAsync<List<WorkspaceInviteDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(invites);
        Assert.Contains(invites, i => i.Id == invite.Id);
    }

    [Fact]
    public async Task DeleteInvite_RemovesInviteFromList()
    {
        using var ownerClient = CreateOwnerClient();
        var workspace = await CreateSharedWorkspaceAsync(ownerClient);
        var invite = await CreateInviteAsync(ownerClient, workspace.Id);

        var deleteResponse = await ownerClient.DeleteAsync($"/api/workspaceinvite?workspaceId={workspace.Id}&inviteId={invite.Id}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);

        var listResponse = await ownerClient.GetAsync($"/api/workspaceinvite?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        listResponse.EnsureSuccessStatusCode();

        var invites = await listResponse.Content.ReadFromJsonAsync<List<WorkspaceInviteDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(invites);
        Assert.DoesNotContain(invites, i => i.Id == invite.Id);
    }

    [Fact]
    public async Task ReadOnlyCollaborator_CannotManageInvites()
    {
        using var ownerClient = CreateOwnerClient();
        var workspace = await CreateSharedWorkspaceAsync(ownerClient);
        var readerUserId = TestUsers.Id($"user_integration_reader_{Guid.NewGuid():N}");

        await fixture.AddCollaboratorAsync(ownerClient, workspace.Id, readerUserId, ct: TestContext.Current.CancellationToken);

        using var readerClient = fixture.CreateClientForUser(readerUserId);

        var getResponse = await readerClient.GetAsync($"/api/workspaceinvite?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Forbidden, getResponse.StatusCode);

        var createResponse = await readerClient.PostAsJsonAsync($"/api/workspaceinvite?workspaceId={workspace.Id}", new { }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Forbidden, createResponse.StatusCode);

        var invite = await CreateInviteAsync(ownerClient, workspace.Id);
        var deleteResponse = await readerClient.DeleteAsync($"/api/workspaceinvite?workspaceId={workspace.Id}&inviteId={invite.Id}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Forbidden, deleteResponse.StatusCode);
    }

    [Fact]
    public async Task JoinWorkspace_WithWrongHash_ReturnsNotFound()
    {
        using var ownerClient = CreateOwnerClient();
        var workspace = await CreateSharedWorkspaceAsync(ownerClient);
        var invite = await CreateInviteAsync(ownerClient, workspace.Id);
        var joinerUserId = TestUsers.Id($"user_integration_joiner_{Guid.NewGuid():N}");
        using var joinerClient = fixture.CreateClientForUser(joinerUserId);

        var joinResponse = await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest
            {
                Id = invite.Id,
                Hash = InviteToken.GenerateToken(),
            }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NotFound, joinResponse.StatusCode);
    }

    [Fact]
    public async Task JoinWorkspace_SecondAttempt_ReturnsExistingAccess()
    {
        using var ownerClient = CreateOwnerClient();
        var workspace = await CreateSharedWorkspaceAsync(ownerClient);
        var invite = await CreateInviteAsync(ownerClient, workspace.Id);
        var joinerUserId = TestUsers.Id($"user_integration_joiner_{Guid.NewGuid():N}");
        using var joinerClient = fixture.CreateClientForUser(joinerUserId);

        var firstJoin = await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest
            {
                Id = invite.Id,
                Hash = invite.Hash,
            }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, firstJoin.StatusCode);

        var secondJoin = await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest
            {
                Id = invite.Id,
                Hash = invite.Hash,
            }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, secondJoin.StatusCode);
        var access = await secondJoin.Content.ReadFromJsonAsync<WorkspaceAccessDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(workspace.Id, access!.WorkspaceId);
        Assert.Equal(joinerUserId, access.UserId);
    }

    [Fact]
    public async Task JoinWorkspace_UsedInviteByAnotherUser_ReturnsBadRequest()
    {
        using var ownerClient = CreateOwnerClient();
        var workspace = await CreateSharedWorkspaceAsync(ownerClient);
        var invite = await CreateInviteAsync(ownerClient, workspace.Id);
        using var firstClient = fixture.CreateClientForUser(NewJoinerId());
        var secondUserId = NewJoinerId();
        using var secondClient = fixture.CreateClientForUser(secondUserId);

        Assert.Equal(HttpStatusCode.Created, (await JoinAsync(firstClient, invite)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await JoinAsync(secondClient, invite)).StatusCode);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await secondClient.GetAsync($"/api/board?workspaceId={workspace.Id}", TestContext.Current.CancellationToken)).StatusCode);
    }

    [Fact]
    public async Task JoinWorkspace_RevokedInvite_ReturnsNotFound()
    {
        using var ownerClient = CreateOwnerClient();
        var workspace = await CreateSharedWorkspaceAsync(ownerClient);
        var invite = await CreateInviteAsync(ownerClient, workspace.Id);
        var joinerUserId = NewJoinerId();
        using var joinerClient = fixture.CreateClientForUser(joinerUserId);

        (await ownerClient.DeleteAsync($"/api/workspaceinvite?workspaceId={workspace.Id}&inviteId={invite.Id}", TestContext.Current.CancellationToken))
            .EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.NotFound, (await JoinAsync(joinerClient, invite)).StatusCode);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await joinerClient.GetAsync($"/api/board?workspaceId={workspace.Id}", TestContext.Current.CancellationToken)).StatusCode);
    }

    [Fact]
    public async Task JoinWorkspace_ExpiredInvite_ReturnsBadRequestAndKeepsLinkUnused()
    {
        using var ownerClient = CreateOwnerClient();
        var workspace = await CreateSharedWorkspaceAsync(ownerClient);
        var invite = await CreateInviteAsync(ownerClient, workspace.Id);
        using var joinerClient = fixture.CreateClientForUser(NewJoinerId());

        using (var scope = fixture.Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<DataContext>();
            await db.WorkspaceInvites
                .Where(i => i.Id == invite.Id)
                .ExecuteUpdateAsync(s => s.SetProperty(i => i.Expiration, DateTime.UtcNow.AddMinutes(-1)), cancellationToken: TestContext.Current.CancellationToken);
        }

        Assert.Equal(HttpStatusCode.BadRequest, (await JoinAsync(joinerClient, invite)).StatusCode);

        using (var scope = fixture.Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<DataContext>();
            var stored = await db.WorkspaceInvites.AsNoTracking().SingleAsync(i => i.Id == invite.Id, cancellationToken: TestContext.Current.CancellationToken);
            Assert.Null(stored.RedeemedAt);
        }
    }

    [Fact]
    public async Task CreateInvite_OnPrivateWorkspace_ReturnsBadRequest()
    {
        using var ownerClient = CreateOwnerClient();
        var workspaceName = $"Private Invite {Guid.NewGuid():N}"[..32];
        var createResponse = await ownerClient.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = workspaceName,
        }, cancellationToken: TestContext.Current.CancellationToken);
        createResponse.EnsureSuccessStatusCode();

        var workspace = await createResponse.Content.ReadFromJsonAsync<WorkspaceDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(workspace);

        var inviteResponse = await ownerClient.PostAsJsonAsync($"/api/workspaceinvite?workspaceId={workspace.Id}", new { }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.BadRequest, inviteResponse.StatusCode);
    }

    [Fact]
    public async Task SharedToPrivateTransition_RemovesInvites()
    {
        using var ownerClient = CreateOwnerClient();
        var workspace = await CreateSharedWorkspaceAsync(ownerClient);
        var invite = await CreateInviteAsync(ownerClient, workspace.Id);
        var joinerUserId = TestUsers.Id($"user_integration_joiner_{Guid.NewGuid():N}");
        using var joinerClient = fixture.CreateClientForUser(joinerUserId);

        var patchResponse = await ownerClient.PatchAsJsonAsync($"/api/workspace/{workspace.Id}", new PatchWorkspaceRequest
            {
                Name = workspace.Name,
                Publicity = WorkspacePublicity.Private,
            }, cancellationToken: TestContext.Current.CancellationToken);
        patchResponse.EnsureSuccessStatusCode();

        var listResponse = await ownerClient.GetAsync($"/api/workspaceinvite?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        listResponse.EnsureSuccessStatusCode();

        var invites = await listResponse.Content.ReadFromJsonAsync<List<WorkspaceInviteDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(invites);
        Assert.DoesNotContain(invites, i => i.Id == invite.Id);

        var joinResponse = await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest
            {
                Id = invite.Id,
                Hash = invite.Hash,
            }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NotFound, joinResponse.StatusCode);
    }

    [Fact]
    public async Task JoinWorkspace_WhileItIsMadePrivate_IsRefused()
    {
        var ct = TestContext.Current.CancellationToken;
        using var ownerClient = CreateOwnerClient();
        var workspace = await CreateSharedWorkspaceAsync(ownerClient);
        var invite = await CreateInviteAsync(ownerClient, workspace.Id);
        var joinerId = NewJoinerId();
        using var joinerClient = fixture.CreateClientForUser(joinerId);
        // The update WorkspacePublicityService starts with.
        await using var makingPrivate = await fixture.HoldTransactionAsync(
            """UPDATE "Workspaces" SET "Publicity" = 0 WHERE "Id" = $1""", workspace.Id);

        var join = JoinAsync(joinerClient, invite);
        await makingPrivate.WaitUntilItBlocksAsync(join);
        await makingPrivate.CommitAsync();

        Assert.Equal(HttpStatusCode.BadRequest, (await join).StatusCode);
        Assert.False(await HasAccessRowAsync(workspace.Id, joinerId, ct));
    }

    /// <summary>The join locks the workspace row, so any change to that row aborts it once. It must then start over.</summary>
    [Fact]
    public async Task JoinWorkspace_WhileItIsRenamed_Succeeds()
    {
        var ct = TestContext.Current.CancellationToken;
        using var ownerClient = CreateOwnerClient();
        var workspace = await CreateSharedWorkspaceAsync(ownerClient);
        var invite = await CreateInviteAsync(ownerClient, workspace.Id);
        var joinerId = NewJoinerId();
        using var joinerClient = fixture.CreateClientForUser(joinerId);
        await using var renaming = await fixture.HoldTransactionAsync(
            """UPDATE "Workspaces" SET "UpdatedAt" = now() WHERE "Id" = $1""", workspace.Id);

        var join = JoinAsync(joinerClient, invite);
        await renaming.WaitUntilItBlocksAsync(join);
        await renaming.CommitAsync();

        Assert.Equal(HttpStatusCode.Created, (await join).StatusCode);
        Assert.True(await HasAccessRowAsync(workspace.Id, joinerId, ct));
    }

    [Fact]
    public async Task MakingAWorkspacePrivate_WhileSomeoneJoins_IsRefused()
    {
        var ct = TestContext.Current.CancellationToken;
        using var ownerClient = CreateOwnerClient();
        var workspace = await CreateSharedWorkspaceAsync(ownerClient);
        var joinerId = await fixture.CreateAccountAsync("user_integration_joiner");
        // The lock and the row of JoinWorkspace.
        await using var join = await fixture.HoldTransactionAsync(
            """
            WITH locked AS (SELECT "Id" FROM "Workspaces" WHERE "Id" = $1 FOR SHARE)
            INSERT INTO "WorkspaceAccesses" ("UserId", "WorkspaceId", "Permission", "EmailInterval")
            SELECT $2, "Id", 0, 0 FROM locked
            """,
            workspace.Id, joinerId);

        var makingPrivate = SetPublicityAsync(ownerClient, workspace.Id, WorkspacePublicity.Private);
        await join.WaitUntilItBlocksAsync(makingPrivate);
        await join.CommitAsync();

        var response = await makingPrivate;
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Contains(WorkspacePublicityService.WorkspaceHasMembersCode, await response.Content.ReadAsStringAsync(ct));
        Assert.True(await HasAccessRowAsync(workspace.Id, joinerId, ct));
    }

    /// <summary>The two real requests at once: whoever wins, no collaborator is left in a private workspace.</summary>
    [Fact]
    public async Task JoiningAndMakingPrivate_AtTheSameTime_NeverBothSucceed()
    {
        using var ownerClient = CreateOwnerClient();
        for (var i = 0; i < 10; i++)
        {
            var workspace = await CreateSharedWorkspaceAsync(ownerClient);
            var invite = await CreateInviteAsync(ownerClient, workspace.Id);
            var joinerId = await fixture.CreateAccountAsync("user_integration_joiner");
            using var joinerClient = fixture.CreateClientForUser(joinerId);

            var responses = await Task.WhenAll(
                JoinAsync(joinerClient, invite),
                SetPublicityAsync(ownerClient, workspace.Id, WorkspacePublicity.Private));

            var (joined, madePrivate) = (responses[0], responses[1]);
            Assert.NotEqual(joined.IsSuccessStatusCode, madePrivate.IsSuccessStatusCode);
            Assert.True((int)joined.StatusCode < 500 && (int)madePrivate.StatusCode < 500);
            Assert.Equal(
                joined.IsSuccessStatusCode,
                await HasAccessRowAsync(workspace.Id, joinerId, TestContext.Current.CancellationToken));
        }
    }

    private async Task<bool> HasAccessRowAsync(Guid workspaceId, Guid userId, CancellationToken ct)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<DataContext>().WorkspaceAccesses
            .AnyAsync(a => a.WorkspaceId == workspaceId && a.UserId == userId, ct);
    }

    private static Task<HttpResponseMessage> SetPublicityAsync(
        HttpClient client, Guid workspaceId, WorkspacePublicity publicity) =>
        client.PutAsJsonAsync(
            $"/api/workspace/{workspaceId}/publicity",
            new ChangeWorkspacePublicityRequest { Publicity = publicity },
            TestContext.Current.CancellationToken);

    private static async Task<HttpResponseMessage> JoinAsync(
        HttpClient client,
        WorkspaceInviteCreatedDto invite)
    {
        return await client.PostAsJsonAsync(
            "/api/workspaceinvite/join",
            new JoinWorkspaceInviteRequest
            {
                Id = invite.Id,
                Hash = invite.Hash,
            });
    }

    private static Guid NewJoinerId() => TestUsers.Id($"user_integration_joiner_{Guid.NewGuid():N}");

    [Fact]
    public async Task JoinWorkspace_HasNoSeatLimit()
    {
        using var ownerClient = CreateOwnerClient();
        var workspace = await CreateSharedWorkspaceAsync(ownerClient);
        var joiners = Enumerable.Range(0, 5).Select(_ => NewJoinerId()).ToList();

        foreach (var joiner in joiners)
            Assert.Equal(HttpStatusCode.Created, (await fixture.InviteAndJoinAsync(ownerClient, workspace.Id, joiner)).StatusCode);

        var access = await ownerClient.GetFromJsonAsync<List<WorkspaceAccessDto>>($"/api/workspaceaccess?workspaceId={workspace.Id}", cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(access);
        Assert.All(joiners, joiner => Assert.Contains(access, row => row.UserId == joiner));
    }
}
