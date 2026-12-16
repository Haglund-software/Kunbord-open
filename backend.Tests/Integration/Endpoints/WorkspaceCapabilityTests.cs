using System.Net;
using System.Net.Http.Json;
using backend.Data;
using backend.Models;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using backend.Features;

namespace backend.Tests.Integration.Endpoints;

[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class WorkspaceCapabilityTests(PostgresIntegrationFixture fixture)
{
    [Fact]
    public async Task SharedWorkspace_DeniesActionsBelowTheRequiredCapability()
    {
        var workspaceName = $"Cap {Guid.NewGuid():N}"[..24];
        var ownerUserId = TestUsers.Id($"user_capability_owner_{Guid.NewGuid():N}");
        using var ownerClient = fixture.CreateClientForUser(ownerUserId);

        var createResponse = await ownerClient.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = workspaceName,
        }, cancellationToken: TestContext.Current.CancellationToken);
        createResponse.EnsureSuccessStatusCode();
        var workspace = await createResponse.Content.ReadFromJsonAsync<WorkspaceDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(workspace);

        var templateResponse = await ownerClient.PostAsJsonAsync("/api/board/template", new CreateBoardTemplateRequest
        {
            WorkspaceId = workspace.Id,
            TemplateId = "three",
        }, cancellationToken: TestContext.Current.CancellationToken);
        templateResponse.EnsureSuccessStatusCode();
        var boards = await templateResponse.Content.ReadFromJsonAsync<List<BoardDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(boards);
        var boardId = boards[0].Id;

        var patchWorkspace = await ownerClient.PatchAsJsonAsync($"/api/workspace/{workspace.Id}", new PatchWorkspaceRequest
            {
                Name = workspaceName,
                Publicity = WorkspacePublicity.Shared,
            }, cancellationToken: TestContext.Current.CancellationToken);
        patchWorkspace.EnsureSuccessStatusCode();

        var itemId = Guid.NewGuid();
        var itemCreate = await ownerClient.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = itemId,
            Name = "Owner item",
            WorkspaceId = workspace.Id,
            BoardId = boardId,
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, itemCreate.StatusCode);

        var inviteResponse = await ownerClient.PostAsJsonAsync($"/api/workspaceinvite?workspaceId={workspace.Id}", new { }, cancellationToken: TestContext.Current.CancellationToken);
        inviteResponse.EnsureSuccessStatusCode();
        var invite = await inviteResponse.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(invite);

        var joinerUserId = TestUsers.Id($"user_capability_{Guid.NewGuid():N}");
        using var joinerClient = fixture.CreateClientForUser(joinerUserId);

        var joinResponse = await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, cancellationToken: TestContext.Current.CancellationToken);
        joinResponse.EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.Forbidden, (await PatchWorkspace(joinerClient, workspace.Id, workspaceName)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await joinerClient.DeleteAsync($"/api/workspace/{workspace.Id}", TestContext.Current.CancellationToken)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PatchPreferences(joinerClient, workspace.Id)).StatusCode);

        var promoteEdit = await Promote(ownerClient, workspace.Id, joinerUserId, WorkspacePermission.Edit);
        promoteEdit.EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.OK, (await PatchItem(joinerClient, workspace.Id, itemId)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PatchBoard(joinerClient, workspace.Id, boardId)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await CreateCategory(joinerClient, workspace.Id)).StatusCode);

        var promoteAdmin = await Promote(ownerClient, workspace.Id, joinerUserId, WorkspacePermission.Admin);
        promoteAdmin.EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.Forbidden, (await PatchWorkspace(joinerClient, workspace.Id, workspaceName)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PatchPreferences(joinerClient, workspace.Id)).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await joinerClient.DeleteAsync($"/api/workspaceaccess?workspaceId={workspace.Id}&userId={joinerUserId}", TestContext.Current.CancellationToken)).StatusCode);

        var demoteRead = await Promote(ownerClient, workspace.Id, joinerUserId, WorkspacePermission.Read);
        demoteRead.EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.Forbidden, (await PatchItem(joinerClient, workspace.Id, itemId)).StatusCode);
        Assert.Equal(
            HttpStatusCode.OK,
            (await joinerClient.GetAsync($"/api/board?workspaceId={workspace.Id}", TestContext.Current.CancellationToken)).StatusCode);

        var removeAccess = await ownerClient.DeleteAsync($"/api/workspaceaccess?workspaceId={workspace.Id}&userId={joinerUserId}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NoContent, removeAccess.StatusCode);

        Assert.Equal(
            HttpStatusCode.NotFound,
            (await joinerClient.GetAsync($"/api/board?workspaceId={workspace.Id}", TestContext.Current.CancellationToken)).StatusCode);
    }

    [Fact]
    public async Task PrivateWorkspace_IsNotFoundForOtherUsers()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_private_owner_{Guid.NewGuid():N}");
        using var strangerClient = fixture.CreateClientForUser($"user_private_stranger_{Guid.NewGuid():N}");

        var createResponse = await ownerClient.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = $"Private {Guid.NewGuid():N}"[..24],
        }, cancellationToken: TestContext.Current.CancellationToken);
        createResponse.EnsureSuccessStatusCode();
        var workspace = await createResponse.Content.ReadFromJsonAsync<WorkspaceDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(workspace);

        Assert.Equal(
            HttpStatusCode.NotFound,
            (await strangerClient.GetAsync($"/api/board?workspaceId={workspace.Id}", TestContext.Current.CancellationToken)).StatusCode);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await strangerClient.GetAsync($"/api/workspacesettings?workspaceId={workspace.Id}", TestContext.Current.CancellationToken)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await CreateCategory(strangerClient, workspace.Id)).StatusCode);
    }

    [Fact]
    public async Task SharedWorkspace_OnlyAdminsAndOwnersCanApplyTemplate()
    {
        var ownerUserId = TestUsers.Id($"user_template_owner_{Guid.NewGuid():N}");
        using var ownerClient = fixture.CreateClientForUser(ownerUserId);

        var createResponse = await ownerClient.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = $"Tpl {Guid.NewGuid():N}"[..24],
        }, cancellationToken: TestContext.Current.CancellationToken);
        createResponse.EnsureSuccessStatusCode();
        var workspace = await createResponse.Content.ReadFromJsonAsync<WorkspaceDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(workspace);

        (await ownerClient.PatchAsJsonAsync($"/api/workspace/{workspace.Id}", new PatchWorkspaceRequest
        {
            Name = workspace.Name,
            Publicity = WorkspacePublicity.Shared,
        }, cancellationToken: TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();

        var editUserId = TestUsers.Id($"user_template_edit_{Guid.NewGuid():N}");
        var adminUserId = TestUsers.Id($"user_template_admin_{Guid.NewGuid():N}");
        (await Grant(ownerClient, workspace.Id, editUserId, WorkspacePermission.Edit)).EnsureSuccessStatusCode();
        (await Grant(ownerClient, workspace.Id, adminUserId, WorkspacePermission.Admin)).EnsureSuccessStatusCode();
        using var editClient = fixture.CreateClientForUser(editUserId);
        using var adminClient = fixture.CreateClientForUser(adminUserId);

        var request = new CreateBoardTemplateRequest
        {
            WorkspaceId = workspace.Id,
            TemplateId = "three",
        };

        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await editClient.PostAsJsonAsync("/api/board/template", request, cancellationToken: TestContext.Current.CancellationToken)).StatusCode);

        var adminResponse = await adminClient.PostAsJsonAsync("/api/board/template", request, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, adminResponse.StatusCode);
    }

    [Fact]
    public async Task ReadOnlyMember_CannotEditInviteOrManage()
    {
        var ownerUserId = TestUsers.Id($"user_capability_owner_{Guid.NewGuid():N}");
        using var ownerClient = fixture.CreateClientForUser(ownerUserId);
        var (workspace, boardId, itemId) = await CreateSharedWorkspaceWithItemAsync(ownerClient);
        var readerUserId = TestUsers.Id($"user_capability_reader_{Guid.NewGuid():N}");
        (await Grant(ownerClient, workspace.Id, readerUserId, WorkspacePermission.Read)).EnsureSuccessStatusCode();
        using var readerClient = fixture.CreateClientForUser(readerUserId);

        // Can view.
        Assert.Equal(HttpStatusCode.OK, (await readerClient.GetAsync($"/api/board?workspaceId={workspace.Id}", TestContext.Current.CancellationToken)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await readerClient.GetAsync($"/api/workspaceaccess?workspaceId={workspace.Id}", TestContext.Current.CancellationToken)).StatusCode);

        // Cannot edit.
        Assert.Equal(HttpStatusCode.Forbidden, (await readerClient.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = Guid.NewGuid(),
            Name = "Reader item",
            WorkspaceId = workspace.Id,
            BoardId = boardId,
        }, cancellationToken: TestContext.Current.CancellationToken)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PatchItem(readerClient, workspace.Id, itemId)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PatchBoard(readerClient, workspace.Id, boardId)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await CreateCategory(readerClient, workspace.Id)).StatusCode);

        // Cannot invite or see admin data.
        Assert.Equal(HttpStatusCode.Forbidden, (await readerClient.PostAsJsonAsync($"/api/workspaceinvite?workspaceId={workspace.Id}", new { }, cancellationToken: TestContext.Current.CancellationToken)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await readerClient.GetAsync($"/api/workspaceinvite?workspaceId={workspace.Id}", TestContext.Current.CancellationToken)).StatusCode);

        // Cannot manage the workspace.
        Assert.Equal(HttpStatusCode.Forbidden, (await SetPublicity(readerClient, workspace.Id, WorkspacePublicity.Private)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PatchWorkspace(readerClient, workspace.Id, workspace.Name)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await readerClient.DeleteAsync($"/api/workspace/{workspace.Id}", TestContext.Current.CancellationToken)).StatusCode);
    }

    [Fact]
    public async Task Admin_CannotEscalateToAdminOrOwnerOrRemoveOwner()
    {
        var ownerUserId = TestUsers.Id($"user_capability_owner_{Guid.NewGuid():N}");
        using var ownerClient = fixture.CreateClientForUser(ownerUserId);
        var (workspace, _, _) = await CreateSharedWorkspaceWithItemAsync(ownerClient);
        var adminUserId = TestUsers.Id($"user_capability_admin_{Guid.NewGuid():N}");
        (await Grant(ownerClient, workspace.Id, adminUserId, WorkspacePermission.Admin)).EnsureSuccessStatusCode();
        using var adminClient = fixture.CreateClientForUser(adminUserId);

        var readUserId = TestUsers.Id($"user_capability_read_{Guid.NewGuid():N}");
        (await Grant(ownerClient, workspace.Id, readUserId, WorkspacePermission.Read)).EnsureSuccessStatusCode();
        var otherAdminUserId = TestUsers.Id($"user_capability_admin2_{Guid.NewGuid():N}");
        (await Grant(ownerClient, workspace.Id, otherAdminUserId, WorkspacePermission.Admin)).EnsureSuccessStatusCode();

        // Admins move read, edit and delete collaborators between those levels.
        Assert.Equal(HttpStatusCode.OK, (await Promote(adminClient, workspace.Id, readUserId, WorkspacePermission.Delete)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Promote(adminClient, workspace.Id, readUserId, WorkspacePermission.Read)).StatusCode);

        // Admins cannot grant admin, touch another admin, or change their own row.
        Assert.Equal(HttpStatusCode.Forbidden, (await Promote(adminClient, workspace.Id, readUserId, WorkspacePermission.Admin)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Promote(adminClient, workspace.Id, otherAdminUserId, WorkspacePermission.Read)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Promote(adminClient, workspace.Id, adminUserId, WorkspacePermission.Read)).StatusCode);

        // The owner row is never updatable, and removal stays owner-only.
        Assert.Equal(HttpStatusCode.BadRequest, (await Promote(adminClient, workspace.Id, ownerUserId, WorkspacePermission.Read)).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await adminClient.DeleteAsync($"/api/workspaceaccess?workspaceId={workspace.Id}&userId={readUserId}", TestContext.Current.CancellationToken)).StatusCode);

        // Nobody, not even the owner, can make a collaborator owner.
        Assert.Equal(HttpStatusCode.BadRequest, (await Promote(ownerClient, workspace.Id, adminUserId, WorkspacePermission.Owner)).StatusCode);

        // Workspace-level settings stay with the owner.
        Assert.Equal(HttpStatusCode.Forbidden, (await SetPublicity(adminClient, workspace.Id, WorkspacePublicity.Private)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await adminClient.DeleteAsync($"/api/workspace/{workspace.Id}", TestContext.Current.CancellationToken)).StatusCode);

        var access = await ownerClient.GetFromJsonAsync<List<WorkspaceAccessDto>>($"/api/workspaceaccess?workspaceId={workspace.Id}", cancellationToken: TestContext.Current.CancellationToken);
        Assert.Contains(access!, a => a.UserId == ownerUserId && a.Permission == WorkspacePermission.Owner);
        Assert.Contains(access!, a => a.UserId == adminUserId && a.Permission == WorkspacePermission.Admin);
        Assert.Contains(access!, a => a.UserId == otherAdminUserId && a.Permission == WorkspacePermission.Admin);
        Assert.Contains(access!, a => a.UserId == readUserId && a.Permission == WorkspacePermission.Read);
    }

    [Fact]
    public async Task InviteLink_GrantsReadForThirtyMinutes_WhateverTheRequestAsksFor()
    {
        var ct = TestContext.Current.CancellationToken;
        using var ownerClient = fixture.CreateClientForUser(TestUsers.Id($"user_capability_link_owner_{Guid.NewGuid():N}"));
        var (workspace, _, _) = await CreateSharedWorkspaceWithItemAsync(ownerClient);

        // The fields the API once took: a link for admin access that lasts a day.
        var created = await ownerClient.PostAsJsonAsync(
            $"/api/workspaceinvite?workspaceId={workspace.Id}",
            new { defaultPermission = "admin", expiresInMinutes = 1440 },
            ct);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var invite = await created.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>(ct);
        Assert.NotNull(invite);
        Assert.InRange(
            invite.Expiration.ToUniversalTime(),
            DateTime.UtcNow.AddMinutes(29),
            DateTime.UtcNow.AddMinutes(31));

        var joinerId = TestUsers.Id($"user_capability_link_joiner_{Guid.NewGuid():N}");
        using var joinerClient = fixture.CreateClientForUser(joinerId);
        var join = await joinerClient.PostAsJsonAsync(
            "/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, ct);
        Assert.Equal(HttpStatusCode.Created, join.StatusCode);

        var access = await ownerClient.GetFromJsonAsync<List<WorkspaceAccessDto>>(
            $"/api/workspaceaccess?workspaceId={workspace.Id}", ct);
        Assert.Equal(WorkspacePermission.Read, Assert.Single(access!, a => a.UserId == joinerId).Permission);
    }

    [Fact]
    public async Task AddingAMemberById_IsNotPossible()
    {
        using var ownerClient = fixture.CreateClientForUser(TestUsers.Id($"user_capability_add_owner_{Guid.NewGuid():N}"));
        var (workspace, _, _) = await CreateSharedWorkspaceWithItemAsync(ownerClient);
        var userId = TestUsers.Id($"user_capability_add_target_{Guid.NewGuid():N}");

        // The route an owner once used to put someone in a workspace without that person doing anything.
        var response = await ownerClient.PostAsJsonAsync(
            $"/api/workspaceaccess?workspaceId={workspace.Id}",
            new { userId, permission = "read" },
            TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.MethodNotAllowed, response.StatusCode);
        var access = await ownerClient.GetFromJsonAsync<List<WorkspaceAccessDto>>(
            $"/api/workspaceaccess?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        Assert.DoesNotContain(access!, a => a.UserId == userId);
    }

    [Fact]
    public async Task InviteStoredWithMoreThanRead_IsRefusedOnJoin()
    {
        var ownerUserId = TestUsers.Id($"user_capability_inv_owner_{Guid.NewGuid():N}");
        using var ownerClient = fixture.CreateClientForUser(ownerUserId);
        var (workspace, _, _) = await CreateSharedWorkspaceWithItemAsync(ownerClient);

        var created = await ownerClient.PostAsync($"/api/workspaceinvite?workspaceId={workspace.Id}", null, TestContext.Current.CancellationToken);
        created.EnsureSuccessStatusCode();
        var invite = await created.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(invite);

        // Stored as if it had been created before links were limited to read.
        using (var scope = fixture.Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<DataContext>();
            await db.WorkspaceInvites
                .Where(i => i.Id == invite.Id)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(i => i.DefaultPermission, WorkspacePermission.Edit), cancellationToken: TestContext.Current.CancellationToken);
        }

        using var joinerClient = fixture.CreateClientForUser($"user_capability_inv_joiner_{Guid.NewGuid():N}");
        var join = await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.BadRequest, join.StatusCode);
    }

    private static async Task<(WorkspaceDto Workspace, Guid BoardId, Guid ItemId)> CreateSharedWorkspaceWithItemAsync(
        HttpClient ownerClient)
    {
        var createResponse = await ownerClient.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = $"Cap {Guid.NewGuid():N}"[..24],
        });
        createResponse.EnsureSuccessStatusCode();
        var workspace = await createResponse.Content.ReadFromJsonAsync<WorkspaceDto>();
        Assert.NotNull(workspace);

        var templateResponse = await ownerClient.PostAsJsonAsync("/api/board/template", new CreateBoardTemplateRequest
        {
            WorkspaceId = workspace.Id,
            TemplateId = "three",
        });
        templateResponse.EnsureSuccessStatusCode();
        var boards = await templateResponse.Content.ReadFromJsonAsync<List<BoardDto>>();
        Assert.NotNull(boards);

        (await SetPublicity(ownerClient, workspace.Id, WorkspacePublicity.Shared)).EnsureSuccessStatusCode();

        var itemId = Guid.NewGuid();
        var itemCreate = await ownerClient.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = itemId,
            Name = "Owner item",
            WorkspaceId = workspace.Id,
            BoardId = boards[0].Id,
        });
        Assert.Equal(HttpStatusCode.Created, itemCreate.StatusCode);

        return (workspace, boards[0].Id, itemId);
    }

    private Task<HttpResponseMessage> Grant(
        HttpClient ownerClient, Guid workspaceId, Guid userId, WorkspacePermission permission) =>
        fixture.InviteAndJoinAsync(ownerClient, workspaceId, userId, permission);

    private static Task<HttpResponseMessage> SetPublicity(
        HttpClient client, Guid workspaceId, WorkspacePublicity publicity) =>
        client.PutAsJsonAsync(
            $"/api/workspace/{workspaceId}/publicity",
            new ChangeWorkspacePublicityRequest { Publicity = publicity });

    private static Task<HttpResponseMessage> PatchItem(HttpClient client, Guid workspaceId, Guid itemId) =>
        client.PatchAsJsonAsync(
            $"/api/item/{itemId}",
            new UpdateItemRequest { Name = "Collaborator update", WorkspaceId = workspaceId });

    private static Task<HttpResponseMessage> Promote(
        HttpClient ownerClient, Guid workspaceId, Guid userId, WorkspacePermission permission) =>
        ownerClient.PatchAsJsonAsync(
            $"/api/workspaceaccess?workspaceId={workspaceId}&userId={userId}",
            new PatchWorkspaceAccessRequest { Permission = permission });

    private static Task<HttpResponseMessage> PatchWorkspace(HttpClient client, Guid workspaceId, string name) =>
        client.PatchAsJsonAsync(
            $"/api/workspace/{workspaceId}",
            new PatchWorkspaceRequest { Name = name });

    private static Task<HttpResponseMessage> PatchPreferences(HttpClient client, Guid workspaceId) =>
        client.PatchAsJsonAsync(
            $"/api/workspacesettings/preferences?workspaceId={workspaceId}",
            new PatchPreferencesRequest { WrapColumns = true });

    private static Task<HttpResponseMessage> PatchBoard(HttpClient client, Guid workspaceId, Guid boardId) =>
        client.PatchAsJsonAsync(
            $"/api/board/{boardId}",
            new UpdateBoardRequest { WorkspaceId = workspaceId, Name = "Denied" });

    private static Task<HttpResponseMessage> CreateCategory(HttpClient client, Guid workspaceId) =>
        client.PostAsJsonAsync(
            $"/api/category?workspaceId={workspaceId}",
            new CategoryRequest { Name = "Denied" });
}
