using System.Net;
using System.Net.Http.Json;
using backend.Models;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Xunit;
using backend.Features;

namespace backend.Tests.Integration.Endpoints;

/// <summary>
/// Any collaborator can leave a shared workspace on their own; the owner cannot leave their own workspace.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class WorkspaceLeaveTests(PostgresIntegrationFixture fixture)
{
    [Theory]
    [InlineData(WorkspacePermission.Read)]
    [InlineData(WorkspacePermission.Admin)]
    public async Task Collaborator_CanLeave_AndLosesAccess(WorkspacePermission permission)
    {
        var (ownerClient, workspace) = await CreateSharedWorkspaceAsync();
        var memberId = TestUsers.Id($"user_leave_member_{Guid.NewGuid():N}");
        using var memberClient = fixture.CreateClientForUser(memberId);
        await GrantAsync(ownerClient, workspace.Id, memberId, permission);

        Assert.Equal(HttpStatusCode.NoContent, (await Leave(memberClient, workspace.Id)).StatusCode);

        var access = await ownerClient.GetFromJsonAsync<List<WorkspaceAccessDto>>($"/api/workspaceaccess?workspaceId={workspace.Id}", cancellationToken: TestContext.Current.CancellationToken);
        Assert.DoesNotContain(access!, a => a.UserId == memberId);

        var memberWorkspaces = await memberClient.GetFromJsonAsync<List<WorkspaceDto>>("/api/workspace", cancellationToken: TestContext.Current.CancellationToken);
        Assert.DoesNotContain(memberWorkspaces!, w => w.Id == workspace.Id);

        Assert.Equal(
            HttpStatusCode.NotFound,
            (await memberClient.GetAsync($"/api/board?workspaceId={workspace.Id}", TestContext.Current.CancellationToken)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Leave(memberClient, workspace.Id)).StatusCode);
    }

    [Fact]
    public async Task Owner_CannotLeaveTheirOwnWorkspace()
    {
        var (ownerClient, workspace) = await CreateSharedWorkspaceAsync();

        Assert.Equal(HttpStatusCode.BadRequest, (await Leave(ownerClient, workspace.Id)).StatusCode);

        var ownerWorkspaces = await ownerClient.GetFromJsonAsync<List<WorkspaceDto>>("/api/workspace", cancellationToken: TestContext.Current.CancellationToken);
        Assert.Contains(ownerWorkspaces!, w => w.Id == workspace.Id);
    }

    [Fact]
    public async Task NonMember_GetsNotFound()
    {
        var (_, workspace) = await CreateSharedWorkspaceAsync();
        using var strangerClient = fixture.CreateClientForUser($"user_leave_stranger_{Guid.NewGuid():N}");

        Assert.Equal(HttpStatusCode.NotFound, (await Leave(strangerClient, workspace.Id)).StatusCode);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task DepartedAdmin_TheirOpenInvitesAreRevoked_AndRedeemedOnesHideTheirId(bool leaves)
    {
        var (ownerClient, workspace) = await CreateSharedWorkspaceAsync();
        var adminId = TestUsers.Id($"user_leave_admin_{Guid.NewGuid():N}");
        using var adminClient = fixture.CreateClientForUser(adminId);
        await GrantAsync(ownerClient, workspace.Id, adminId, WorkspacePermission.Admin);

        var redeemed = await CreateInviteAsync(adminClient, workspace.Id);
        var open = await CreateInviteAsync(adminClient, workspace.Id);
        var ownersInvite = await CreateInviteAsync(ownerClient, workspace.Id);
        using (var joinerClient = fixture.CreateClientForUser($"user_leave_joiner_{Guid.NewGuid():N}"))
        {
            (await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = redeemed.Id, Hash = redeemed.Hash }, cancellationToken: TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();
        }

        var departed = leaves
            ? await Leave(adminClient, workspace.Id)
            : await ownerClient.DeleteAsync($"/api/workspaceaccess?workspaceId={workspace.Id}&userId={adminId}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NoContent, departed.StatusCode);

        var response = await ownerClient.GetAsync($"/api/workspaceinvite?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        response.EnsureSuccessStatusCode();
        Assert.DoesNotContain(adminId.ToString(), await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));

        var invites = (await response.Content.ReadFromJsonAsync<List<WorkspaceInviteDto>>(cancellationToken: TestContext.Current.CancellationToken))!;
        Assert.DoesNotContain(invites, i => i.Id == open.Id);
        Assert.Null(Assert.Single(invites, i => i.Id == redeemed.Id).OwnerId);
        Assert.NotNull(Assert.Single(invites, i => i.Id == ownersInvite.Id).OwnerId);

        using var lateJoiner = fixture.CreateClientForUser($"user_leave_late_{Guid.NewGuid():N}");
        var lateJoin = await lateJoiner.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = open.Id, Hash = open.Hash }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.False(lateJoin.IsSuccessStatusCode);
    }

    private static async Task<WorkspaceInviteCreatedDto> CreateInviteAsync(HttpClient client, Guid workspaceId)
    {
        var response = await client.PostAsJsonAsync(
            $"/api/workspaceinvite?workspaceId={workspaceId}",
            new { });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>())!;
    }

    private static Task<HttpResponseMessage> Leave(HttpClient client, Guid workspaceId) =>
        client.DeleteAsync($"/api/workspaceaccess/me?workspaceId={workspaceId}");

    private Task GrantAsync(HttpClient ownerClient, Guid workspaceId, Guid userId, WorkspacePermission permission) =>
        fixture.AddCollaboratorAsync(ownerClient, workspaceId, userId, permission);

    private async Task<(HttpClient OwnerClient, WorkspaceDto Workspace)> CreateSharedWorkspaceAsync()
    {
        var ownerClient = fixture.CreateClientForUser($"user_leave_owner_{Guid.NewGuid():N}");

        var createResponse = await ownerClient.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = $"Leave {Guid.NewGuid():N}"[..24],
        });
        createResponse.EnsureSuccessStatusCode();
        var workspace = (await createResponse.Content.ReadFromJsonAsync<WorkspaceDto>())!;

        (await ownerClient.PutAsJsonAsync(
            $"/api/workspace/{workspace.Id}/publicity",
            new ChangeWorkspacePublicityRequest { Publicity = WorkspacePublicity.Shared })).EnsureSuccessStatusCode();

        return (ownerClient, workspace);
    }
}
