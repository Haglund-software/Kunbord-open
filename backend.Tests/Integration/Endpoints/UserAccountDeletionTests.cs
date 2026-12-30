using System.Net;
using System.Net.Http.Json;
using backend.Data;
using backend.Models;
using backend.Services;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Xunit;
using backend.Features;

namespace backend.Tests.Integration.Endpoints;

/// <summary>
/// Covers account deletion: the cleanup query, called directly, and <c>DELETE /api/user/me</c>, which runs it
/// and deletes the account itself.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class UserAccountDeletionTests(PostgresIntegrationFixture fixture)
{
    [Fact]
    public async Task MemberDeletesAccount_RemovesMembershipAssignmentsInvitesAndProfile()
    {
        var ownerId = TestUsers.Id($"user_deletion_owner_{Guid.NewGuid():N}");
        using var ownerClient = fixture.CreateClientForUser(ownerId);
        var (workspaceId, boardId) = await CreateSharedWorkspaceWithBoardAsync(ownerClient);

        var memberId = TestUsers.Id($"user_deletion_member_{Guid.NewGuid():N}");
        using var memberClient = fixture.CreateClientForUser(memberId);
        (await memberClient.PutAsJsonAsync("/api/user/info", new PutUserInfoRequest
        {
            Username = $"del{Guid.NewGuid():N}"[..20],
        }, cancellationToken: TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();
        await GrantAsync(ownerClient, workspaceId, memberId, WorkspacePermission.Admin);

        var memberInvite = await memberClient.PostAsJsonAsync($"/api/workspaceinvite?workspaceId={workspaceId}", new { }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, memberInvite.StatusCode);
        var invite = await memberInvite.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(invite);

        var itemId = Guid.NewGuid();
        Assert.Equal(HttpStatusCode.Created, (await ownerClient.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = itemId,
            Name = "Assigned to member",
            WorkspaceId = workspaceId,
            BoardId = boardId,
            AssigneeUserId = memberId,
        }, cancellationToken: TestContext.Current.CancellationToken)).StatusCode);

        // Warm the owner's cached member list so the test also covers invalidation.
        var before = await ownerClient.GetFromJsonAsync<List<WorkspaceAccessDto>>($"/api/workspaceaccess?workspaceId={workspaceId}", cancellationToken: TestContext.Current.CancellationToken);
        Assert.Contains(before!, a => a.UserId == memberId);

        var result = await DeleteAccountAsync(memberId);
        Assert.Contains(workspaceId, result.OtherWorkspaceIds);
        await InvalidateLikeDeletionAsync(memberId, result);

        var after = await ownerClient.GetFromJsonAsync<List<WorkspaceAccessDto>>($"/api/workspaceaccess?workspaceId={workspaceId}", cancellationToken: TestContext.Current.CancellationToken);
        Assert.DoesNotContain(after!, a => a.UserId == memberId);

        var invites = await ownerClient.GetFromJsonAsync<List<WorkspaceInviteDto>>($"/api/workspaceinvite?workspaceId={workspaceId}", cancellationToken: TestContext.Current.CancellationToken);
        Assert.DoesNotContain(invites!, i => i.Id == invite.Id);

        using var joiner = fixture.CreateClientForUser($"user_deletion_joiner_{Guid.NewGuid():N}");
        Assert.Equal(HttpStatusCode.NotFound, (await joiner.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, cancellationToken: TestContext.Current.CancellationToken)).StatusCode);

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<DataContext>();
        var item = await db.Items.AsNoTracking().SingleAsync(i => i.Id == itemId, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Null(item.AssigneeUserId);
        Assert.False(await db.Users.AnyAsync(u => u.Id == memberId, cancellationToken: TestContext.Current.CancellationToken));
        Assert.False(await db.Workspaces.AnyAsync(w => w.OwnerId == memberId, cancellationToken: TestContext.Current.CancellationToken));
        Assert.False(await db.WorkspaceAccesses.AnyAsync(wa => wa.UserId == memberId, cancellationToken: TestContext.Current.CancellationToken));

        // The owner's workspace and content are untouched.
        Assert.True(await db.Workspaces.AnyAsync(w => w.Id == workspaceId, cancellationToken: TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task MemberDeletesAccount_KeepsTheirLogEntries_ButErasesTheirId()
    {
        var ownerId = TestUsers.Id($"user_deletion_owner_{Guid.NewGuid():N}");
        using var ownerClient = fixture.CreateClientForUser(ownerId);
        var (workspaceId, boardId) = await CreateSharedWorkspaceWithBoardAsync(ownerClient);
        await EnableLoggingAsync(ownerClient, workspaceId);

        var memberId = TestUsers.Id($"user_deletion_member_{Guid.NewGuid():N}");
        using var memberClient = fixture.CreateClientForUser(memberId);
        await GrantAsync(ownerClient, workspaceId, memberId, WorkspacePermission.Edit);
        Assert.Equal(HttpStatusCode.Created, (await memberClient.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = Guid.NewGuid(),
            Name = "Logged by member",
            WorkspaceId = workspaceId,
            BoardId = boardId,
        }, cancellationToken: TestContext.Current.CancellationToken)).StatusCode);

        await DeleteAccountAsync(memberId);

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<DataContext>();
        var rows = await db.WorkspaceLogs.AsNoTracking().Where(l => l.WorkspaceId == workspaceId).ToListAsync(cancellationToken: TestContext.Current.CancellationToken);

        var created = Assert.Single(rows, r => r.Action == WorkspaceLogAction.ItemCreated);
        Assert.Null(created.ActorUserId);
        // The member joined by themself, and the owner then raised their permission.
        var joined = Assert.Single(rows, r => r.Action == WorkspaceLogAction.MemberJoined);
        Assert.Null(joined.ActorUserId);
        Assert.Null(joined.SubjectUserId);
        var promoted = Assert.Single(rows, r => r.Action == WorkspaceLogAction.MemberPermissionChanged);
        Assert.Equal(ownerId, promoted.ActorUserId);
        Assert.Null(promoted.SubjectUserId);
        Assert.False(await db.WorkspaceLogs.AnyAsync(l => l.ActorUserId == memberId || l.SubjectUserId == memberId, cancellationToken: TestContext.Current.CancellationToken));

        // Running the deletion again finds nothing left to erase.
        await DeleteAccountAsync(memberId);
    }

    [Fact]
    public async Task MemberDeletesAccount_ErasesTheirIdFromLoggedAssigneeChanges()
    {
        var ownerId = TestUsers.Id($"user_deletion_owner_{Guid.NewGuid():N}");
        using var ownerClient = fixture.CreateClientForUser(ownerId);
        var (workspaceId, boardId) = await CreateSharedWorkspaceWithBoardAsync(ownerClient);
        await EnableLoggingAsync(ownerClient, workspaceId);

        var memberId = TestUsers.Id($"user_deletion_member_{Guid.NewGuid():N}");
        await GrantAsync(ownerClient, workspaceId, memberId, WorkspacePermission.Edit);
        var itemId = Guid.NewGuid();
        Assert.Equal(HttpStatusCode.Created, (await ownerClient.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = itemId,
            Name = "Assigned later",
            WorkspaceId = workspaceId,
            BoardId = boardId,
        }, cancellationToken: TestContext.Current.CancellationToken)).StatusCode);
        (await ownerClient.PatchAsJsonAsync($"/api/item/{itemId}", new UpdateItemRequest
        {
            WorkspaceId = workspaceId,
            AssigneeUserId = memberId,
            AssigneeUserIdSpecified = true,
        }, cancellationToken: TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();

        await DeleteAccountAsync(memberId);

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<DataContext>();
        var crypto = scope.ServiceProvider.GetRequiredService<ICryptoService>();
        var dataKey = (await db.Workspaces.AsNoTracking().SingleAsync(w => w.Id == workspaceId, cancellationToken: TestContext.Current.CancellationToken)).DataKey;
        var updated = Assert.Single(
            await db.WorkspaceLogs.AsNoTracking()
                .Where(l => l.WorkspaceId == workspaceId && l.Action == WorkspaceLogAction.ItemUpdated)
                .ToListAsync(cancellationToken: TestContext.Current.CancellationToken));
        var json = crypto.Decrypt(updated.Payload, dataKey);
        Assert.DoesNotContain(memberId.ToString(), json, StringComparison.OrdinalIgnoreCase);
        Assert.Contains(WorkspaceActivityLog.DeletedAccountUserId.ToString(), json);

        // The owner still sees an assignment, to a former member, not "unassigned".
        var page = await ownerClient.GetFromJsonAsync<WorkspaceLogsPageDto>($"/api/workspacelogs?workspaceId={workspaceId}", cancellationToken: TestContext.Current.CancellationToken);
        var entry = Assert.Single(page!.Items, e => e.Action == WorkspaceLogAction.ItemUpdated);
        var assignee = entry.Payload.GetProperty("changes").GetProperty("assignee");
        Assert.Equal(System.Text.Json.JsonValueKind.Null, assignee[0].ValueKind);
        Assert.Equal(System.Text.Json.JsonValueKind.Object, assignee[1].ValueKind);
        Assert.False(assignee[1].TryGetProperty("userId", out var shownId) && shownId.ValueKind != System.Text.Json.JsonValueKind.Null);
    }

    [Fact]
    public async Task DeletesTheirNotifications_AndErasesTheirIdFromOthers()
    {
        var otherId = await fixture.CreateAccountAsync("user_deletion_other");
        var memberId = await fixture.CreateAccountAsync("user_deletion_member");
        await using (var seed = fixture.Factory.Services.CreateAsyncScope())
        {
            var seedDb = seed.ServiceProvider.GetRequiredService<DataContext>();
            seedDb.Notifications.AddRange(
                new Notification { OwnerId = memberId, Kind = NotificationKind.ItemAssigned },
                new Notification { OwnerId = otherId, ActorUserId = memberId, Kind = NotificationKind.ItemAssigned });
            await seedDb.SaveChangesAsync(TestContext.Current.CancellationToken);
        }

        await DeleteAccountAsync(memberId);

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<DataContext>();
        Assert.False(await db.Notifications.AnyAsync(n => n.OwnerId == memberId, cancellationToken: TestContext.Current.CancellationToken));
        var kept = await db.Notifications.AsNoTracking().SingleAsync(n => n.OwnerId == otherId, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Null(kept.ActorUserId);
    }

    [Fact]
    public async Task MemberDeletesAccount_LeavesTheirItemsInTheArchive_WithoutTheirId()
    {
        var ct = TestContext.Current.CancellationToken;
        using var ownerClient = fixture.CreateClientForUser($"user_deletion_owner_{Guid.NewGuid():N}");
        var (workspaceId, boardId) = await CreateSharedWorkspaceWithBoardAsync(ownerClient);
        var memberId = TestUsers.Id($"user_deletion_member_{Guid.NewGuid():N}");
        using var memberClient = fixture.CreateClientForUser(memberId);
        await GrantAsync(ownerClient, workspaceId, memberId, WorkspacePermission.Delete);
        var itemId = Guid.NewGuid();
        (await memberClient.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = itemId,
            Name = "Archived by its assignee",
            WorkspaceId = workspaceId,
            BoardId = boardId,
            AssigneeUserId = memberId,
        }, ct)).EnsureSuccessStatusCode();
        (await memberClient.PostAsJsonAsync(
            "/api/archive", new ArchiveItemRequest { WorkspaceId = workspaceId, ItemId = itemId }, ct)).EnsureSuccessStatusCode();
        // Out of the workspace already: their id is still on the item, so the workspace's cached archive must go too.
        (await memberClient.DeleteAsync($"/api/workspaceaccess/me?workspaceId={workspaceId}", ct)).EnsureSuccessStatusCode();

        var result = await DeleteAccountAsync(memberId);

        Assert.Equal([workspaceId], result.OtherWorkspaceIds);
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var archived = await scope.ServiceProvider.GetRequiredService<DataContext>().ArchivedItems
            .AsNoTracking().SingleAsync(i => i.Id == itemId, ct);
        Assert.Null(archived.AssigneeUserId);
        Assert.Null(archived.ArchivedByUserId);
    }

    /// <summary>Whatever code deletes an account, the database keeps other people's work in its workspaces.</summary>
    [Fact]
    public async Task AnAccountThatStillOwnsAWorkspace_CannotBeDeleted()
    {
        var ct = TestContext.Current.CancellationToken;
        var ownerId = TestUsers.Id($"user_deletion_owner_{Guid.NewGuid():N}");
        using var ownerClient = fixture.CreateClientForUser(ownerId);
        await CreateSharedWorkspaceWithBoardAsync(ownerClient);

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<DataContext>();
        var error = await Assert.ThrowsAsync<PostgresException>(
            () => db.Users.Where(u => u.Id == ownerId).ExecuteDeleteAsync(ct));

        Assert.Equal("FK_Workspaces_AspNetUsers_OwnerId", error.ConstraintName);
    }

    /// <summary>Another request that is about to mention the account must not make the deletion fail, or be left behind.</summary>
    [Fact]
    public async Task WhatIsAddedWhileTheAccountIsBeingDeleted_GoesToo()
    {
        var ct = TestContext.Current.CancellationToken;
        var memberId = await fixture.CreateAccountAsync("user_deletion_member");
        var otherId = await fixture.CreateAccountAsync("user_deletion_other");
        await using var other = await fixture.HoldTransactionAsync(
            """
            INSERT INTO "Notifications" ("Id", "OwnerId", "ActorUserId", "Kind", "Category")
            VALUES (gen_random_uuid(), $1, $2, 10, 0), (gen_random_uuid(), $2, $1, 10, 0)
            """,
            memberId, otherId);

        var deletion = DeleteAccountAsync(memberId);
        await other.WaitUntilItBlocksAsync(deletion);
        await other.CommitAsync();
        await deletion;

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<DataContext>();
        Assert.False(await db.Users.AnyAsync(u => u.Id == memberId, ct));
        Assert.False(await db.Notifications.AnyAsync(n => n.OwnerId == memberId, ct));
        Assert.Null((await db.Notifications.AsNoTracking().SingleAsync(n => n.OwnerId == otherId, ct)).ActorUserId);
    }

    /// <summary>
    /// The log entry about unassigning someone names them inside its encrypted payload, and must not keep the id of the
    /// deleted account. When the deletion comes first, it has unassigned them already, so there is nothing left to log.
    /// </summary>
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task UnassigningSomeoneWhileTheyDeleteTheirAccount_LeavesNoIdInTheLog(bool deletionIsFirst)
    {
        var ct = TestContext.Current.CancellationToken;
        using var owner = fixture.CreateClientForUser($"user_deletion_owner_{Guid.NewGuid():N}");
        var (workspaceId, boardId) = await CreateSharedWorkspaceWithBoardAsync(owner);
        await EnableLoggingAsync(owner, workspaceId);
        var memberId = await fixture.CreateAccountAsync("user_deletion_member");
        await GrantAsync(owner, workspaceId, memberId, WorkspacePermission.Edit);
        var itemId = Guid.NewGuid();
        (await owner.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = itemId,
            Name = "Assigned",
            WorkspaceId = workspaceId,
            BoardId = boardId,
            AssigneeUserId = memberId,
        }, ct)).EnsureSuccessStatusCode();

        Task<HttpResponseMessage> unassign;
        if (deletionIsFirst)
        {
            await using var deletion = await fixture.HoldTransactionAsync(
                """DELETE FROM "AspNetUsers" WHERE "Id" = $1""", memberId);
            unassign = UnassignAsync();
            await deletion.WaitUntilItBlocksAsync(unassign);
            await deletion.CommitAsync();
        }
        else
        {
            // Stops the unassignment right before it saves, so the deletion starts in the middle of it.
            await using var item = await fixture.HoldTransactionAsync(
                """SELECT 1 FROM "Items" WHERE "Id" = $1 FOR UPDATE""", itemId);
            unassign = UnassignAsync();
            await item.WaitUntilItBlocksAsync(unassign);
            var deletion = DeleteAccountAsync(memberId);
            await item.WaitUntilItBlocksAsync(deletion, sessions: 2);
            await item.CommitAsync();
            await deletion;
        }
        (await unassign).EnsureSuccessStatusCode();

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<DataContext>();
        var crypto = scope.ServiceProvider.GetRequiredService<ICryptoService>();
        Assert.False(await db.Users.AnyAsync(u => u.Id == memberId, ct));
        var entry = await db.WorkspaceLogs.AsNoTracking()
            .Where(l => l.WorkspaceId == workspaceId && l.Action == WorkspaceLogAction.ItemUpdated)
            .Select(l => new { l.Payload, l.Workspace.DataKey })
            .SingleOrDefaultAsync(ct);
        Assert.Equal(deletionIsFirst, entry is null);
        if (entry is not null)
        {
            var json = crypto.Decrypt(entry.Payload, entry.DataKey);
            Assert.DoesNotContain(memberId.ToString(), json, StringComparison.OrdinalIgnoreCase);
            Assert.Contains(WorkspaceActivityLog.DeletedAccountUserId.ToString(), json);
        }

        Task<HttpResponseMessage> UnassignAsync() => owner.PatchAsJsonAsync($"/api/item/{itemId}", new UpdateItemRequest
        {
            WorkspaceId = workspaceId,
            AssigneeUserIdSpecified = true,
        }, ct);
    }

    [Fact]
    public async Task OwnerDeletesAccount_WithMembers_DeletesWorkspaceAndMembersLoseAccess()
    {
        var ownerId = TestUsers.Id($"user_deletion_owner_{Guid.NewGuid():N}");
        using var ownerClient = fixture.CreateClientForUser(ownerId);
        var (workspaceId, _) = await CreateSharedWorkspaceWithBoardAsync(ownerClient);
        await EnableLoggingAsync(ownerClient, workspaceId);
        (await ownerClient.PostAsJsonAsync($"/api/workspaceinvite?workspaceId={workspaceId}", new { }, cancellationToken: TestContext.Current.CancellationToken))
            .EnsureSuccessStatusCode();

        var memberId = TestUsers.Id($"user_deletion_member_{Guid.NewGuid():N}");
        using var memberClient = fixture.CreateClientForUser(memberId);
        await GrantAsync(ownerClient, workspaceId, memberId, WorkspacePermission.Edit);

        // Warm the member's cached workspace list.
        var before = await memberClient.GetFromJsonAsync<List<WorkspaceDto>>("/api/workspace", cancellationToken: TestContext.Current.CancellationToken);
        Assert.Contains(before!, w => w.Id == workspaceId);

        var result = await DeleteAccountAsync(ownerId);
        Assert.Contains(workspaceId, result.OwnedWorkspaceIds);
        Assert.Contains(result.OwnedWorkspaceMembers, m => m.WorkspaceId == workspaceId && m.UserId == memberId);
        await InvalidateLikeDeletionAsync(ownerId, result);

        var after = await memberClient.GetFromJsonAsync<List<WorkspaceDto>>("/api/workspace", cancellationToken: TestContext.Current.CancellationToken);
        Assert.DoesNotContain(after!, w => w.Id == workspaceId);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await memberClient.GetAsync($"/api/board?workspaceId={workspaceId}", TestContext.Current.CancellationToken)).StatusCode);

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<DataContext>();
        Assert.False(await db.Workspaces.AnyAsync(w => w.Id == workspaceId, cancellationToken: TestContext.Current.CancellationToken));
        Assert.False(await db.Boards.AnyAsync(b => b.WorkspaceId == workspaceId, cancellationToken: TestContext.Current.CancellationToken));
        Assert.False(await db.Items.AnyAsync(i => i.Board.WorkspaceId == workspaceId, cancellationToken: TestContext.Current.CancellationToken));
        Assert.False(await db.Categories.AnyAsync(c => c.WorkspaceId == workspaceId, cancellationToken: TestContext.Current.CancellationToken));
        Assert.False(await db.WorkspaceAccesses.AnyAsync(wa => wa.WorkspaceId == workspaceId, cancellationToken: TestContext.Current.CancellationToken));
        Assert.False(await db.WorkspaceInvites.AnyAsync(i => i.WorkspaceId == workspaceId, cancellationToken: TestContext.Current.CancellationToken));
        Assert.False(await db.WorkspaceSettings.AnyAsync(s => s.WorkspaceId == workspaceId, cancellationToken: TestContext.Current.CancellationToken));
        Assert.False(await db.WorkspaceLogs.AnyAsync(l => l.WorkspaceId == workspaceId, cancellationToken: TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task DeleteAccount_RunTwice_IsIdempotent()
    {
        var userId = TestUsers.Id($"user_deletion_twice_{Guid.NewGuid():N}");
        using var client = fixture.CreateClientForUser(userId);
        await CreateSharedWorkspaceWithBoardAsync(client);

        var first = await DeleteAccountAsync(userId);
        Assert.NotEmpty(first.OwnedWorkspaceIds);

        var second = await DeleteAccountAsync(userId);
        Assert.Empty(second.OwnedWorkspaceIds);
        Assert.Empty(second.OwnedWorkspaceMembers);
        Assert.Empty(second.OtherWorkspaceIds);
    }

    [Fact]
    public async Task DeleteMe_DeletesTheDataAndTheAccount()
    {
        var userId = TestUsers.Id($"user_deletion_self_{Guid.NewGuid():N}");
        using var client = fixture.CreateClientForUser(userId);
        var (workspaceId, _) = await CreateSharedWorkspaceWithBoardAsync(client);

        var response = await client.DeleteAsync("/api/user/me", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<DataContext>();
        Assert.False(await db.Workspaces.AnyAsync(w => w.Id == workspaceId, TestContext.Current.CancellationToken));
        Assert.False(await db.Users.AnyAsync(u => u.Id == userId, TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task DeleteMe_AsAMember_RemovesThemFromTheOwnersWorkspace()
    {
        var ownerId = TestUsers.Id($"user_deletion_self_owner_{Guid.NewGuid():N}");
        using var ownerClient = fixture.CreateClientForUser(ownerId);
        var (workspaceId, _) = await CreateSharedWorkspaceWithBoardAsync(ownerClient);
        var memberId = TestUsers.Id($"user_deletion_self_member_{Guid.NewGuid():N}");
        using var memberClient = fixture.CreateClientForUser(memberId);
        await GrantAsync(ownerClient, workspaceId, memberId, WorkspacePermission.Edit);

        // Warm the owner's cached member list, so the test also covers the endpoint's cache invalidation.
        var before = await ownerClient.GetFromJsonAsync<List<WorkspaceAccessDto>>($"/api/workspaceaccess?workspaceId={workspaceId}", cancellationToken: TestContext.Current.CancellationToken);
        Assert.Contains(before!, a => a.UserId == memberId);

        Assert.Equal(HttpStatusCode.NoContent, (await memberClient.DeleteAsync("/api/user/me", TestContext.Current.CancellationToken)).StatusCode);

        var after = await ownerClient.GetFromJsonAsync<List<WorkspaceAccessDto>>($"/api/workspaceaccess?workspaceId={workspaceId}", cancellationToken: TestContext.Current.CancellationToken);
        Assert.DoesNotContain(after!, a => a.UserId == memberId);
    }

    private async Task<DeletedUserAccountResult> DeleteAccountAsync(Guid userId)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var userQuery = scope.ServiceProvider.GetRequiredService<UserQuery>();
        return await userQuery.DeleteUserAccountAsync(userId);
    }

    /// <summary>The subset of <c>UserAccountDeletion</c>'s post-commit cache invalidation these tests read back.</summary>
    private async Task InvalidateLikeDeletionAsync(Guid userId, DeletedUserAccountResult result)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var workspaceQuery = scope.ServiceProvider.GetRequiredService<WorkspaceQuery>();
        foreach (var workspaceId in result.OwnedWorkspaceIds.Concat(result.OtherWorkspaceIds))
        {
            await workspaceQuery.InvalidateWorkspaceAccessAsync(workspaceId);
            await workspaceQuery.InvalidateWorkspaceInvitesAsync(workspaceId);
        }
        foreach (var member in result.OwnedWorkspaceMembers)
        {
            await workspaceQuery.InvalidateWorkspacesAsync(member.UserId);
            await workspaceQuery.InvalidateCanViewUserInfoAsync(member.UserId);
        }
        await workspaceQuery.InvalidateWorkspacesAsync(userId);
    }

    private static async Task EnableLoggingAsync(HttpClient ownerClient, Guid workspaceId) =>
        (await ownerClient.PatchAsJsonAsync(
            $"/api/workspacesettings/logging?workspaceId={workspaceId}",
            new PatchLoggingRequest { LogRetentionDays = 7 }))
        .EnsureSuccessStatusCode();

    private Task GrantAsync(HttpClient ownerClient, Guid workspaceId, Guid userId, WorkspacePermission permission) =>
        fixture.AddCollaboratorAsync(ownerClient, workspaceId, userId, permission);

    private static async Task<(Guid WorkspaceId, Guid BoardId)> CreateSharedWorkspaceWithBoardAsync(HttpClient owner)
    {
        var createResponse = await owner.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = $"Deletion {Guid.NewGuid():N}"[..24],
        });
        createResponse.EnsureSuccessStatusCode();
        var workspace = await createResponse.Content.ReadFromJsonAsync<WorkspaceDto>();
        Assert.NotNull(workspace);

        var templateResponse = await owner.PostAsJsonAsync("/api/board/template", new CreateBoardTemplateRequest
        {
            WorkspaceId = workspace.Id,
            TemplateId = "three",
        });
        templateResponse.EnsureSuccessStatusCode();
        var boards = await templateResponse.Content.ReadFromJsonAsync<List<BoardDto>>();
        Assert.NotNull(boards);

        (await owner.PutAsJsonAsync(
            $"/api/workspace/{workspace.Id}/publicity",
            new ChangeWorkspacePublicityRequest { Publicity = WorkspacePublicity.Shared }))
            .EnsureSuccessStatusCode();

        return (workspace.Id, boards[0].Id);
    }
}
