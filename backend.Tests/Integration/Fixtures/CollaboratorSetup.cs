using System.Net.Http.Json;
using backend.Features;
using backend.Models;

namespace backend.Tests.Integration.Fixtures;

/// <summary>
/// People get into a workspace only through an invite link, so tests add a collaborator the way the app does: the
/// owner creates a link, the user joins with it, and the owner raises the permission when the test needs more than
/// read. With activity logging on, that writes an invite, a join and a permission change to the log.
/// </summary>
public static class CollaboratorSetup
{
    /// <returns>The response of the step that failed, or of the last step.</returns>
    public static async Task<HttpResponseMessage> InviteAndJoinAsync(
        this PostgresIntegrationFixture fixture,
        HttpClient ownerClient,
        Guid workspaceId,
        Guid userId,
        WorkspacePermission permission = WorkspacePermission.Read,
        CancellationToken ct = default)
    {
        var created = await ownerClient.PostAsync($"/api/workspaceinvite?workspaceId={workspaceId}", null, ct);
        if (!created.IsSuccessStatusCode)
            return created;
        var invite = (await created.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>(ct))!;

        using var userClient = fixture.CreateClientForUser(userId);
        var joined = await userClient.PostAsJsonAsync(
            "/api/workspaceinvite/join",
            new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash },
            ct);
        if (!joined.IsSuccessStatusCode || permission == WorkspacePermission.Read)
            return joined;

        return await ownerClient.PatchAsJsonAsync(
            $"/api/workspaceaccess?workspaceId={workspaceId}&userId={userId}",
            new PatchWorkspaceAccessRequest { Permission = permission },
            ct);
    }

    public static async Task AddCollaboratorAsync(
        this PostgresIntegrationFixture fixture,
        HttpClient ownerClient,
        Guid workspaceId,
        Guid userId,
        WorkspacePermission permission = WorkspacePermission.Read,
        CancellationToken ct = default) =>
        (await fixture.InviteAndJoinAsync(ownerClient, workspaceId, userId, permission, ct)).EnsureSuccessStatusCode();
}
