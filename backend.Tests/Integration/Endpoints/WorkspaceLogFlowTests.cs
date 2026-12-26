using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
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
public class WorkspaceLogFlowTests(PostgresIntegrationFixture fixture)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    [Fact]
    public async Task ItemCreate_WithLoggingOn_WritesOneEncryptedRow_ReadableThroughEndpoint()
    {
        var (client, workspaceId, boardId) = await CreateWorkspaceAsync(shared: true, retentionDays: 7);

        const string itemName = "Plaintext probe item";
        await CreateItemAsync(client, workspaceId, boardId, itemName);

        var rows = await LogRowsAsync(workspaceId);
        var created = Assert.Single(rows, r => r.Action == WorkspaceLogAction.ItemCreated);
        Assert.DoesNotContain(itemName, created.Payload);

        var page = await GetLogsAsync(client, workspaceId);
        var entry = Assert.Single(page.Items, e => e.Action == WorkspaceLogAction.ItemCreated);
        Assert.Equal(itemName, entry.Payload.GetProperty("name").GetString());
        Assert.False(string.IsNullOrEmpty(entry.Payload.GetProperty("boardName").GetString()));
    }

    [Fact]
    public async Task ItemCreate_WithLoggingOff_WritesNothing()
    {
        var (client, workspaceId, boardId) = await CreateWorkspaceAsync(shared: true, retentionDays: 0);

        await CreateItemAsync(client, workspaceId, boardId, "Not logged");

        Assert.Empty(await LogRowsAsync(workspaceId));
        Assert.Empty((await GetLogsAsync(client, workspaceId)).Items);
    }

    [Fact]
    public async Task PatchLogging_RejectsUnknownValues_AndPrivateWorkspaces()
    {
        var (sharedClient, sharedId, _) = await CreateWorkspaceAsync(shared: true, retentionDays: 0);
        var invalid = await sharedClient.PatchAsJsonAsync($"/api/workspacesettings/logging?workspaceId={sharedId}", new PatchLoggingRequest { LogRetentionDays = 5 }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);

        var (privateClient, privateId, _) = await CreateWorkspaceAsync(shared: false, retentionDays: 0);
        var privateOn = await privateClient.PatchAsJsonAsync($"/api/workspacesettings/logging?workspaceId={privateId}", new PatchLoggingRequest { LogRetentionDays = 7 }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.BadRequest, privateOn.StatusCode);
    }

    [Fact]
    public async Task PatchLogging_TurningOnIsLogged()
    {
        var (_, workspaceId, _) = await CreateWorkspaceAsync(shared: true, retentionDays: 14);

        var row = Assert.Single(await LogRowsAsync(workspaceId));
        Assert.Equal(WorkspaceLogAction.LogRetentionChanged, row.Action);
    }

    [Fact]
    public async Task BulkArchive_RelinksTheBoard_AndLogsOnce()
    {
        var (client, workspaceId, boardId) = await CreateWorkspaceAsync(shared: true, retentionDays: 7);

        // Each new item becomes the head, so the board reads D, C, B, A.
        var ids = new Dictionary<string, Guid>();
        foreach (var name in new[] { "A", "B", "C", "D" })
            ids[name] = await CreateItemAsync(client, workspaceId, boardId, name);

        // C and B are adjacent: D must end up pointing past both, at A.
        var archive = await client.PostAsJsonAsync("/api/archive/bulk", new ArchiveItemsRequest
        {
            WorkspaceId = workspaceId,
            ItemIds = [ids["C"], ids["B"]],
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NoContent, archive.StatusCode);

        var boards = await client.GetFromJsonAsync<List<BoardDto>>($"/api/board?workspaceId={workspaceId}", cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(boards);
        var board = boards.Single(b => b.Id == boardId);
        Assert.Equal(["D", "A"], board.Items.Select(i => i.Name));
        Assert.Null(board.Items[0].PreviousItem);
        Assert.Equal(ids["D"], board.Items[1].PreviousItem);

        var archived = await client.GetFromJsonAsync<List<ArchivedItemDto>>($"/api/archive?workspaceId={workspaceId}", cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(archived);
        Assert.Equal(2, archived.Count);

        var page = await GetLogsAsync(client, workspaceId);
        var entry = Assert.Single(page.Items, e => e.Action == WorkspaceLogAction.ItemsArchived);
        Assert.Equal(2, entry.Payload.GetProperty("count").GetInt32());
        Assert.Equal(["C", "B"], entry.Payload.GetProperty("names").EnumerateArray().Select(n => n.GetString()));
    }

    [Fact]
    public async Task BulkArchive_UnknownId_ArchivesNothing()
    {
        var (client, workspaceId, boardId) = await CreateWorkspaceAsync(shared: true, retentionDays: 7);
        var itemId = await CreateItemAsync(client, workspaceId, boardId, "Stays");

        var archive = await client.PostAsJsonAsync("/api/archive/bulk", new ArchiveItemsRequest
        {
            WorkspaceId = workspaceId,
            ItemIds = [itemId, Guid.NewGuid()],
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NotFound, archive.StatusCode);

        var boards = await client.GetFromJsonAsync<List<BoardDto>>($"/api/board?workspaceId={workspaceId}", cancellationToken: TestContext.Current.CancellationToken);
        Assert.Contains(boards!.SelectMany(b => b.Items), i => i.Id == itemId);
        Assert.DoesNotContain(await LogRowsAsync(workspaceId), r => r.Action == WorkspaceLogAction.ItemsArchived);
    }

    [Fact]
    public async Task DeleteArchived_UnknownId_WritesNoLogRow_KnownIdsLogNames()
    {
        var (client, workspaceId, boardId) = await CreateWorkspaceAsync(shared: true, retentionDays: 7);
        var itemId = await CreateItemAsync(client, workspaceId, boardId, "Doomed");
        (await client.PostAsJsonAsync("/api/archive/bulk", new ArchiveItemsRequest
        {
            WorkspaceId = workspaceId,
            ItemIds = [itemId],
        }, cancellationToken: TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();

        var missing = await DeleteArchivedAsync(client, workspaceId, [itemId, Guid.NewGuid()]);
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        Assert.DoesNotContain(await LogRowsAsync(workspaceId), r => r.Action == WorkspaceLogAction.ArchivedItemsDeleted);

        var deleted = await DeleteArchivedAsync(client, workspaceId, [itemId]);
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);

        var page = await GetLogsAsync(client, workspaceId);
        var entry = Assert.Single(page.Items, e => e.Action == WorkspaceLogAction.ArchivedItemsDeleted);
        Assert.Equal(["Doomed"], entry.Payload.GetProperty("names").EnumerateArray().Select(n => n.GetString()));
    }

    [Fact]
    public async Task ClearBoard_LogsTheArchivedItems()
    {
        var (client, workspaceId, boardId) = await CreateWorkspaceAsync(shared: true, retentionDays: 7);
        await CreateItemAsync(client, workspaceId, boardId, "One");
        await CreateItemAsync(client, workspaceId, boardId, "Two");

        var clear = await client.DeleteAsync($"/api/board/{boardId}/items?workspaceId={workspaceId}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NoContent, clear.StatusCode);

        var page = await GetLogsAsync(client, workspaceId);
        var entry = Assert.Single(page.Items, e => e.Action == WorkspaceLogAction.BoardCleared);
        Assert.Equal(2, entry.Payload.GetProperty("itemCount").GetInt32());
        Assert.Equal(["One", "Two"], entry.Payload.GetProperty("names").EnumerateArray().Select(n => n.GetString()).Order());
    }

    [Fact]
    public async Task GetLogs_PaginatesWithCursor()
    {
        var (client, workspaceId, boardId) = await CreateWorkspaceAsync(shared: true, retentionDays: 7);
        for (var i = 0; i < 3; i++)
            await CreateItemAsync(client, workspaceId, boardId, $"Item {i}");

        // 3 items + the retention change = 4 entries.
        var first = await GetLogsAsync(client, workspaceId, limit: 3);
        Assert.Equal(3, first.Items.Count);
        Assert.NotNull(first.NextCursor);

        var second = await GetLogsAsync(client, workspaceId, limit: 3, before: first.NextCursor);
        var last = Assert.Single(second.Items);
        Assert.Equal(WorkspaceLogAction.LogRetentionChanged, last.Action);
        Assert.Null(second.NextCursor);
    }

    [Fact]
    public async Task Purge_DeletesExpiredRows_AndEverythingWhenLoggingIsOff()
    {
        var (client, workspaceId, boardId) = await CreateWorkspaceAsync(shared: true, retentionDays: 3);
        await CreateItemAsync(client, workspaceId, boardId, "Fresh");

        using (var scope = fixture.Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<DataContext>();
            await db.WorkspaceLogs
                .Where(l => l.WorkspaceId == workspaceId && l.Action == WorkspaceLogAction.LogRetentionChanged)
                .ExecuteUpdateAsync(s => s.SetProperty(l => l.CreatedAt, DateTime.UtcNow.AddDays(-4)), cancellationToken: TestContext.Current.CancellationToken);
        }

        // The purge is global, so other tests' rows may be counted too.
        Assert.True(await PurgeAsync() >= 1);
        var remaining = Assert.Single(await LogRowsAsync(workspaceId));
        Assert.Equal(WorkspaceLogAction.ItemCreated, remaining.Action);

        (await client.PatchAsJsonAsync($"/api/workspacesettings/logging?workspaceId={workspaceId}", new PatchLoggingRequest { LogRetentionDays = 0 }, cancellationToken: TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();

        // The item row and the "turned off" row.
        Assert.True(await PurgeAsync() >= 2);
        Assert.Empty(await LogRowsAsync(workspaceId));
    }

    [Fact]
    public async Task GetLogs_RequiresAdmin()
    {
        var (ownerClient, workspaceId, _) = await CreateWorkspaceAsync(shared: true, retentionDays: 7);

        var inviteResponse = await ownerClient.PostAsJsonAsync($"/api/workspaceinvite?workspaceId={workspaceId}", new { }, cancellationToken: TestContext.Current.CancellationToken);
        inviteResponse.EnsureSuccessStatusCode();
        var invite = await inviteResponse.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(invite);

        var joinerUserId = TestUsers.Id($"user_log_joiner_{Guid.NewGuid():N}");
        using var joinerClient = fixture.CreateClientForUser(joinerUserId);
        (await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, cancellationToken: TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();

        var denied = await joinerClient.GetAsync($"/api/workspacelogs?workspaceId={workspaceId}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);

        (await ownerClient.PatchAsJsonAsync($"/api/workspaceaccess?workspaceId={workspaceId}&userId={joinerUserId}", new PatchWorkspaceAccessRequest { Permission = WorkspacePermission.Admin }, cancellationToken: TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();

        var allowed = await joinerClient.GetAsync($"/api/workspacelogs?workspaceId={workspaceId}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, allowed.StatusCode);
    }

    [Fact]
    public async Task MemberJoinPatchRemove_EachLogOneRow_WithPermissionChange()
    {
        var (client, workspaceId, _) = await CreateWorkspaceAsync(shared: true, retentionDays: 7);
        var memberId = TestUsers.Id($"user_log_member_{Guid.NewGuid():N}");
        var accessUrl = $"/api/workspaceaccess?workspaceId={workspaceId}&userId={memberId}";

        await fixture.AddCollaboratorAsync(client, workspaceId, memberId, ct: TestContext.Current.CancellationToken);
        (await client.PatchAsJsonAsync(accessUrl, new PatchWorkspaceAccessRequest { Permission = WorkspacePermission.Admin }, cancellationToken: TestContext.Current.CancellationToken))
            .EnsureSuccessStatusCode();
        // Unchanged permission: no second MemberPermissionChanged row.
        (await client.PatchAsJsonAsync(accessUrl, new PatchWorkspaceAccessRequest { Permission = WorkspacePermission.Admin }, cancellationToken: TestContext.Current.CancellationToken))
            .EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync(accessUrl, TestContext.Current.CancellationToken)).StatusCode);
        // Already removed: 404 and no second MemberRemoved row.
        Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteAsync(accessUrl, TestContext.Current.CancellationToken)).StatusCode);

        // The member is gone, so the API withholds who the entries are about. The rows still record it.
        var page = await GetLogsAsync(client, workspaceId);
        AssertMemberEntry(page, WorkspaceLogAction.MemberJoined, null, null, "read");
        AssertMemberEntry(page, WorkspaceLogAction.MemberPermissionChanged, null, "read", "admin");
        AssertMemberEntry(page, WorkspaceLogAction.MemberRemoved, null, "admin", null);

        var memberRows = (await LogRowsAsync(workspaceId)).Where(r => r.EntityType == WorkspaceLogEntityType.Member);
        Assert.All(memberRows, r => Assert.Equal(memberId, r.SubjectUserId));
    }

    [Fact]
    public async Task RemovedMember_ShowsAsFormerMember_UntilTheyRejoin()
    {
        var (ownerClient, workspaceId, boardId) = await CreateWorkspaceAsync(shared: true, retentionDays: 7);
        var memberId = TestUsers.Id($"user_log_former_{Guid.NewGuid():N}");
        using var memberClient = fixture.CreateClientForUser(memberId);
        var username = $"log{Guid.NewGuid():N}"[..20];
        await PutProfileAsync(memberClient, username);
        var accessUrl = $"/api/workspaceaccess?workspaceId={workspaceId}&userId={memberId}";

        await GrantAsync(ownerClient, workspaceId, memberId, WorkspacePermission.Edit);
        await CreateItemAsync(memberClient, workspaceId, boardId, "By the member");

        var asMember = ItemCreatedBy(await GetLogsAsync(ownerClient, workspaceId));
        Assert.Equal(memberId, asMember.Actor.UserId);
        Assert.Equal(username, asMember.Actor.DisplayName);
        Assert.Equal(username, Assert.Single(
            (await GetLogsAsync(ownerClient, workspaceId)).Items,
            e => e.Action == WorkspaceLogAction.MemberJoined).Subject!.DisplayName);

        Assert.Equal(HttpStatusCode.NoContent, (await ownerClient.DeleteAsync(accessUrl, TestContext.Current.CancellationToken)).StatusCode);

        var removed = ItemCreatedBy(await GetLogsAsync(ownerClient, workspaceId));
        Assert.Null(removed.Actor.UserId);
        Assert.Null(removed.Actor.DisplayName);

        await GrantAsync(ownerClient, workspaceId, memberId, WorkspacePermission.Read);

        var rejoined = ItemCreatedBy(await GetLogsAsync(ownerClient, workspaceId));
        Assert.Equal(username, rejoined.Actor.DisplayName);

        static LogEntry ItemCreatedBy(LogsPage page) =>
            Assert.Single(page.Items, e => e.Action == WorkspaceLogAction.ItemCreated);
    }

    [Fact]
    public async Task InviteCreateJoinDelete_AreLogged_AndTheJoinerIsTheActor()
    {
        var (ownerClient, workspaceId, _) = await CreateWorkspaceAsync(shared: true, retentionDays: 7);

        var joinInvite = await CreateInviteAsync(ownerClient, workspaceId);
        var joinerUserId = TestUsers.Id($"user_log_joiner_{Guid.NewGuid():N}");
        using var joinerClient = fixture.CreateClientForUser(joinerUserId);
        (await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = joinInvite.Id, Hash = joinInvite.Hash }, cancellationToken: TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();

        var revoked = await CreateInviteAsync(ownerClient, workspaceId);
        var revokeUrl = $"/api/workspaceinvite?workspaceId={workspaceId}&inviteId={revoked.Id}";
        Assert.Equal(HttpStatusCode.NoContent, (await ownerClient.DeleteAsync(revokeUrl, TestContext.Current.CancellationToken)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await ownerClient.DeleteAsync(revokeUrl, TestContext.Current.CancellationToken)).StatusCode);

        var page = await GetLogsAsync(ownerClient, workspaceId);

        var created = page.Items.Where(e => e.Action == WorkspaceLogAction.InviteCreated).ToList();
        Assert.Equal([revoked.Id, joinInvite.Id], created.Select(e => e.EntityId));
        Assert.Equal("read", created[1].Payload.GetProperty("defaultPermission").GetString());

        var deleted = Assert.Single(page.Items, e => e.Action == WorkspaceLogAction.InviteDeleted);
        Assert.Equal(revoked.Id, deleted.EntityId);
        Assert.Equal("read", deleted.Payload.GetProperty("defaultPermission").GetString());

        var joined = AssertMemberEntry(page, WorkspaceLogAction.MemberJoined, joinerUserId, null, "read");
        Assert.Equal(joinerUserId, joined.Actor.UserId);
    }

    [Fact]
    public async Task Leave_IsLogged_AsMemberLeft()
    {
        var (ownerClient, workspaceId, _) = await CreateWorkspaceAsync(shared: true, retentionDays: 7);
        var memberId = TestUsers.Id($"user_log_leaver_{Guid.NewGuid():N}");
        using var memberClient = fixture.CreateClientForUser(memberId);
        await GrantAsync(ownerClient, workspaceId, memberId, WorkspacePermission.Edit);

        Assert.Equal(
            HttpStatusCode.NoContent,
            (await memberClient.DeleteAsync($"/api/workspaceaccess/me?workspaceId={workspaceId}", TestContext.Current.CancellationToken)).StatusCode);

        // The leaver is no longer a member, so the log shows them as a former member.
        var left = AssertMemberEntry(
            await GetLogsAsync(ownerClient, workspaceId), WorkspaceLogAction.MemberLeft, null, "edit", null);
        Assert.Null(left.Actor.UserId);
    }

    [Fact]
    public async Task Rename_LogsWorkspaceUpdated_OnlyWhenTheNameChanges()
    {
        var (client, workspaceId, _) = await CreateWorkspaceAsync(shared: true, retentionDays: 7);

        foreach (var name in new[] { "Log rename first", "Log rename second", "Log rename second" })
        {
            (await client.PatchAsJsonAsync($"/api/workspace/{workspaceId}/name", new RenameWorkspaceRequest { Name = name }, cancellationToken: TestContext.Current.CancellationToken))
                .EnsureSuccessStatusCode();
        }

        var page = await GetLogsAsync(client, workspaceId);
        var updates = page.Items.Where(e => e.Action == WorkspaceLogAction.WorkspaceUpdated).ToList();
        Assert.Equal(2, updates.Count);
        Assert.Equal(
            ["Log rename first", "Log rename second"],
            updates[0].Payload.GetProperty("changes").GetProperty("name").EnumerateArray().Select(n => n.GetString()));
    }

    [Fact]
    public async Task GoingPrivate_TurnsLoggingOff_SoThePurgeDeletesTheLog()
    {
        var (client, workspaceId, boardId) = await CreateWorkspaceAsync(shared: true, retentionDays: 7);
        await CreateItemAsync(client, workspaceId, boardId, "Shared-era item");

        (await client.PutAsJsonAsync($"/api/workspace/{workspaceId}/publicity", new ChangeWorkspacePublicityRequest { Publicity = WorkspacePublicity.Private }, cancellationToken: TestContext.Current.CancellationToken))
            .EnsureSuccessStatusCode();

        // Read through the cached endpoint, so this also checks that the settings cache was invalidated.
        var settings = await client.GetFromJsonAsync<JsonElement>($"/api/workspacesettings?workspaceId={workspaceId}", cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(0, settings.GetProperty("logRetentionDays").GetInt16());

        await PurgeAsync();
        Assert.Empty(await LogRowsAsync(workspaceId));
    }

    /// <param name="subjectUserId">What the API shows: the member's id, or null once they have left.</param>
    private static LogEntry AssertMemberEntry(
        LogsPage page, WorkspaceLogAction action, Guid? subjectUserId, string? fromPermission, string? toPermission)
    {
        var entry = Assert.Single(page.Items, e => e.Action == action);
        Assert.Equal(WorkspaceLogEntityType.Member, entry.EntityType);
        Assert.NotNull(entry.Subject);
        Assert.Equal(subjectUserId, entry.Subject.UserId);
        // The id lives in the SubjectUserId column, so account deletion can erase it.
        Assert.False(entry.Payload.TryGetProperty("userId", out _));
        Assert.Equal(
            [fromPermission, toPermission],
            entry.Payload.GetProperty("permission").EnumerateArray().Select(p => p.GetString()));
        return entry;
    }

    private Task GrantAsync(HttpClient ownerClient, Guid workspaceId, Guid userId, WorkspacePermission permission) =>
        fixture.AddCollaboratorAsync(ownerClient, workspaceId, userId, permission);

    private static async Task PutProfileAsync(HttpClient client, string username) =>
        (await client.PutAsJsonAsync("/api/user/info", new PutUserInfoRequest
        {
            Username = username,
        })).EnsureSuccessStatusCode();

    private static async Task<WorkspaceInviteCreatedDto> CreateInviteAsync(HttpClient client, Guid workspaceId)
    {
        var response = await client.PostAsync($"/api/workspaceinvite?workspaceId={workspaceId}", null);
        response.EnsureSuccessStatusCode();
        var invite = await response.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>();
        Assert.NotNull(invite);
        return invite;
    }

    private async Task<(HttpClient Client, Guid WorkspaceId, Guid BoardId)> CreateWorkspaceAsync(
        bool shared, short retentionDays)
    {
        var workspaceName = $"Log Flow {Guid.NewGuid():N}"[..32];
        var client = fixture.CreateClientForUser($"user_log_flow_{Guid.NewGuid():N}");

        var createResponse = await client.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = workspaceName,
        });
        createResponse.EnsureSuccessStatusCode();
        var workspace = await createResponse.Content.ReadFromJsonAsync<WorkspaceDto>();
        Assert.NotNull(workspace);

        var templateResponse = await client.PostAsJsonAsync("/api/board/template", new CreateBoardTemplateRequest
        {
            WorkspaceId = workspace.Id,
            TemplateId = "three",
        });
        templateResponse.EnsureSuccessStatusCode();
        var boards = await templateResponse.Content.ReadFromJsonAsync<List<BoardDto>>();
        Assert.NotNull(boards);

        if (shared)
        {
            (await client.PatchAsJsonAsync($"/api/workspace/{workspace.Id}", new PatchWorkspaceRequest
            {
                Name = workspaceName,
                Publicity = WorkspacePublicity.Shared,
            })).EnsureSuccessStatusCode();
        }

        if (retentionDays > 0)
        {
            (await client.PatchAsJsonAsync(
                $"/api/workspacesettings/logging?workspaceId={workspace.Id}",
                new PatchLoggingRequest { LogRetentionDays = retentionDays })).EnsureSuccessStatusCode();
        }

        return (client, workspace.Id, boards[0].Id);
    }

    private static async Task<Guid> CreateItemAsync(HttpClient client, Guid workspaceId, Guid boardId, string name)
    {
        var id = Guid.NewGuid();
        var response = await client.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = id,
            Name = name,
            WorkspaceId = workspaceId,
            BoardId = boardId,
        });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return id;
    }

    private static Task<HttpResponseMessage> DeleteArchivedAsync(HttpClient client, Guid workspaceId, List<Guid> ids) =>
        client.SendAsync(new HttpRequestMessage(HttpMethod.Delete, "/api/archive/bulk")
        {
            Content = JsonContent.Create(new DeleteArchivedItemsRequest { WorkspaceId = workspaceId, ItemIds = ids }),
        });

    private static async Task<LogsPage> GetLogsAsync(
        HttpClient client, Guid workspaceId, int limit = 50, string? before = null)
    {
        var url = $"/api/workspacelogs?workspaceId={workspaceId}&limit={limit}";
        if (before is not null) url += $"&before={Uri.EscapeDataString(before)}";
        var response = await client.GetAsync(url);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var page = await response.Content.ReadFromJsonAsync<LogsPage>(Json);
        Assert.NotNull(page);
        return page;
    }

    private async Task<List<WorkspaceLog>> LogRowsAsync(Guid workspaceId)
    {
        using var scope = fixture.Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<DataContext>();
        return await db.WorkspaceLogs.AsNoTracking().Where(l => l.WorkspaceId == workspaceId).ToListAsync();
    }

    private async Task<long> PurgeAsync()
    {
        using var scope = fixture.Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<DataContext>();
        return await db.Database
            .SqlQueryRaw<long>("SELECT public.purge_workspace_logs() AS \"Value\"")
            .SingleAsync();
    }

    private sealed class LogsPage
    {
        public List<LogEntry> Items { get; set; } = [];
        public string? NextCursor { get; set; }
    }

    private sealed class LogEntry
    {
        [System.Text.Json.Serialization.JsonConverter(typeof(System.Text.Json.Serialization.JsonStringEnumConverter))]
        public WorkspaceLogAction Action { get; set; }

        [System.Text.Json.Serialization.JsonConverter(typeof(System.Text.Json.Serialization.JsonStringEnumConverter))]
        public WorkspaceLogEntityType EntityType { get; set; }

        public Guid? EntityId { get; set; }

        public LogPerson Actor { get; set; } = new();

        public LogPerson? Subject { get; set; }

        public JsonElement Payload { get; set; }
    }

    private sealed class LogPerson
    {
        public Guid? UserId { get; set; }
        public string? DisplayName { get; set; }
    }
}
