using System.Net;
using System.Net.Http.Json;
using backend.Data;
using backend.Models;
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
public class ArchiveFlowTests(PostgresIntegrationFixture fixture)
{
    [Fact]
    public async Task ArchiveItem_MovesOffBoardAndAppearsInGetArchive()
    {
        var workspaceName = $"Archive Flow {Guid.NewGuid():N}"[..32];
        using var ownerClient = fixture.CreateClientForUser($"user_archive_flow_{Guid.NewGuid():N}");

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
        var sourceBoardName = boards[0].Name;

        var itemId = Guid.NewGuid();
        var createItem = await ownerClient.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = itemId,
            Name = "To archive",
            Description = "Archive me",
            WorkspaceId = workspace.Id,
            BoardId = boardId,
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, createItem.StatusCode);

        var boardsBefore = await ownerClient.GetAsync($"/api/board?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        boardsBefore.EnsureSuccessStatusCode();
        var boardPayload = await boardsBefore.Content.ReadFromJsonAsync<List<BoardDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(boardPayload);
        Assert.Contains(boardPayload.SelectMany(b => b.Items), i => i.Id == itemId);

        var emptyArchive = await ownerClient.GetAsync($"/api/archive?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        emptyArchive.EnsureSuccessStatusCode();
        var emptyList = await emptyArchive.Content.ReadFromJsonAsync<List<ArchivedItemDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(emptyList);
        Assert.Empty(emptyList);

        var archiveResponse = await ownerClient.PostAsJsonAsync("/api/archive", new ArchiveItemRequest
        {
            WorkspaceId = workspace.Id,
            ItemId = itemId,
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, archiveResponse.StatusCode);
        var archived = await archiveResponse.Content.ReadFromJsonAsync<ArchivedItemDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(archived);
        Assert.Equal(itemId, archived.Id);
        Assert.Equal("To archive", archived.Name);
        Assert.Equal("Archive me", archived.Description);
        Assert.Equal(sourceBoardName, archived.SourceBoardName);
        Assert.Null(archived.ArchivedByUserId);

        var boardsAfter = await ownerClient.GetAsync($"/api/board?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        boardsAfter.EnsureSuccessStatusCode();
        var boardPayloadAfter = await boardsAfter.Content.ReadFromJsonAsync<List<BoardDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(boardPayloadAfter);
        Assert.DoesNotContain(boardPayloadAfter.SelectMany(b => b.Items), i => i.Id == itemId);

        var archiveGet = await ownerClient.GetAsync($"/api/archive?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        archiveGet.EnsureSuccessStatusCode();
        var archivedList = await archiveGet.Content.ReadFromJsonAsync<List<ArchivedItemDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(archivedList);
        var row = Assert.Single(archivedList);
        Assert.Equal(itemId, row.Id);
        Assert.Equal("To archive", row.Name);
        Assert.Equal(sourceBoardName, row.SourceBoardName);
        Assert.Null(row.ArchivedByUserId);

        var archiveGetAgain = await ownerClient.GetAsync($"/api/archive?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        archiveGetAgain.EnsureSuccessStatusCode();
        var archivedListAgain = await archiveGetAgain.Content.ReadFromJsonAsync<List<ArchivedItemDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(archivedListAgain);
        Assert.Single(archivedListAgain);
    }

    [Fact]
    public async Task ArchiveItem_RequiresDeleteItemsCapability()
    {
        var workspaceName = $"Archive Perm {Guid.NewGuid():N}"[..32];
        using var ownerClient = fixture.CreateClientForUser($"user_archive_perm_owner_{Guid.NewGuid():N}");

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

        var itemId = Guid.NewGuid();
        var createItem = await ownerClient.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = itemId,
            Name = "Protected",
            WorkspaceId = workspace.Id,
            BoardId = boardId,
        }, cancellationToken: TestContext.Current.CancellationToken);
        createItem.EnsureSuccessStatusCode();

        await ownerClient.PatchAsJsonAsync($"/api/workspace/{workspace.Id}", new PatchWorkspaceRequest
            {
                Name = workspaceName,
                Publicity = WorkspacePublicity.Shared,
            }, cancellationToken: TestContext.Current.CancellationToken);

        var inviteResponse = await ownerClient.PostAsJsonAsync($"/api/workspaceinvite?workspaceId={workspace.Id}", new { }, cancellationToken: TestContext.Current.CancellationToken);
        inviteResponse.EnsureSuccessStatusCode();
        var invite = await inviteResponse.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(invite);

        var joinerUserId = TestUsers.Id($"user_archive_perm_{Guid.NewGuid():N}");
        using var joinerClient = fixture.CreateClientForUser(joinerUserId);

        var joinResponse = await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, cancellationToken: TestContext.Current.CancellationToken);
        joinResponse.EnsureSuccessStatusCode();

        var denied = await joinerClient.PostAsJsonAsync("/api/archive", new ArchiveItemRequest
        {
            WorkspaceId = workspace.Id,
            ItemId = itemId,
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);

        var promoteDelete = await ownerClient.PatchAsJsonAsync($"/api/workspaceaccess?workspaceId={workspace.Id}&userId={joinerUserId}", new PatchWorkspaceAccessRequest { Permission = WorkspacePermission.Delete }, cancellationToken: TestContext.Current.CancellationToken);
        promoteDelete.EnsureSuccessStatusCode();

        var allowed = await joinerClient.PostAsJsonAsync("/api/archive", new ArchiveItemRequest
        {
            WorkspaceId = workspace.Id,
            ItemId = itemId,
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, allowed.StatusCode);
    }

    [Fact]
    public async Task GetArchive_AllowsViewCapability()
    {
        var workspaceName = $"Archive View {Guid.NewGuid():N}"[..32];
        using var ownerClient = fixture.CreateClientForUser($"user_archive_view_owner_{Guid.NewGuid():N}");

        var createResponse = await ownerClient.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = workspaceName,
        }, cancellationToken: TestContext.Current.CancellationToken);
        createResponse.EnsureSuccessStatusCode();
        var workspace = await createResponse.Content.ReadFromJsonAsync<WorkspaceDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(workspace);

        await ownerClient.PatchAsJsonAsync($"/api/workspace/{workspace.Id}", new PatchWorkspaceRequest
            {
                Name = workspaceName,
                Publicity = WorkspacePublicity.Shared,
            }, cancellationToken: TestContext.Current.CancellationToken);

        var inviteResponse = await ownerClient.PostAsJsonAsync($"/api/workspaceinvite?workspaceId={workspace.Id}", new { }, cancellationToken: TestContext.Current.CancellationToken);
        inviteResponse.EnsureSuccessStatusCode();
        var invite = await inviteResponse.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(invite);

        var joinerUserId = TestUsers.Id($"user_archive_view_{Guid.NewGuid():N}");
        using var joinerClient = fixture.CreateClientForUser(joinerUserId);

        var joinResponse = await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, cancellationToken: TestContext.Current.CancellationToken);
        joinResponse.EnsureSuccessStatusCode();

        var getArchive = await joinerClient.GetAsync($"/api/archive?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, getArchive.StatusCode);
        var list = await getArchive.Content.ReadFromJsonAsync<List<ArchivedItemDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(list);
        Assert.Empty(list);
    }

    [Fact]
    public async Task ArchiveItem_ReturnsNotFound_WhenItemAlreadyRemoved()
    {
        var workspaceName = $"Archive Missing {Guid.NewGuid():N}"[..32];
        using var ownerClient = fixture.CreateClientForUser($"user_archive_missing_{Guid.NewGuid():N}");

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

        var itemId = Guid.NewGuid();
        var createItem = await ownerClient.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = itemId,
            Name = "Gone",
            WorkspaceId = workspace.Id,
            BoardId = boardId,
        }, cancellationToken: TestContext.Current.CancellationToken);
        createItem.EnsureSuccessStatusCode();

        var firstArchive = await ownerClient.PostAsJsonAsync("/api/archive", new ArchiveItemRequest
        {
            WorkspaceId = workspace.Id,
            ItemId = itemId,
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, firstArchive.StatusCode);

        var archiveResponse = await ownerClient.PostAsJsonAsync("/api/archive", new ArchiveItemRequest
        {
            WorkspaceId = workspace.Id,
            ItemId = itemId,
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NotFound, archiveResponse.StatusCode);
    }

    [Fact]
    public async Task ArchiveItem_RecordsProvenanceInSharedWorkspace()
    {
        var workspaceName = $"Archive Prov {Guid.NewGuid():N}"[..32];
        var ownerUserId = TestUsers.Id($"user_archive_prov_owner_{Guid.NewGuid():N}");
        using var ownerClient = fixture.CreateClientForUser(ownerUserId);

        var createResponse = await ownerClient.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = workspaceName,
        }, cancellationToken: TestContext.Current.CancellationToken);
        createResponse.EnsureSuccessStatusCode();
        var workspace = await createResponse.Content.ReadFromJsonAsync<WorkspaceDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(workspace);

        await ownerClient.PatchAsJsonAsync($"/api/workspace/{workspace.Id}", new PatchWorkspaceRequest
            {
                Name = workspaceName,
                Publicity = WorkspacePublicity.Shared,
            }, cancellationToken: TestContext.Current.CancellationToken);

        var templateResponse = await ownerClient.PostAsJsonAsync("/api/board/template", new CreateBoardTemplateRequest
        {
            WorkspaceId = workspace.Id,
            TemplateId = "three",
        }, cancellationToken: TestContext.Current.CancellationToken);
        templateResponse.EnsureSuccessStatusCode();
        var boards = await templateResponse.Content.ReadFromJsonAsync<List<BoardDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(boards);
        var boardId = boards[0].Id;
        var sourceBoardName = boards[0].Name;

        var itemId = Guid.NewGuid();
        var createItem = await ownerClient.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = itemId,
            Name = "Shared archive",
            WorkspaceId = workspace.Id,
            BoardId = boardId,
        }, cancellationToken: TestContext.Current.CancellationToken);
        createItem.EnsureSuccessStatusCode();

        var inviteResponse = await ownerClient.PostAsJsonAsync($"/api/workspaceinvite?workspaceId={workspace.Id}", new { }, cancellationToken: TestContext.Current.CancellationToken);
        inviteResponse.EnsureSuccessStatusCode();
        var invite = await inviteResponse.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(invite);

        var joinerUserId = TestUsers.Id($"user_archive_prov_join_{Guid.NewGuid():N}");
        using var joinerClient = fixture.CreateClientForUser(joinerUserId);

        var joinResponse = await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, cancellationToken: TestContext.Current.CancellationToken);
        joinResponse.EnsureSuccessStatusCode();

        var archiveResponse = await ownerClient.PostAsJsonAsync("/api/archive", new ArchiveItemRequest
        {
            WorkspaceId = workspace.Id,
            ItemId = itemId,
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, archiveResponse.StatusCode);
        var archived = await archiveResponse.Content.ReadFromJsonAsync<ArchivedItemDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(archived);
        Assert.Equal(sourceBoardName, archived.SourceBoardName);
        Assert.Equal(ownerUserId, archived.ArchivedByUserId);

        var getArchive = await joinerClient.GetAsync($"/api/archive?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        getArchive.EnsureSuccessStatusCode();
        var list = await getArchive.Content.ReadFromJsonAsync<List<ArchivedItemDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(list);
        var row = Assert.Single(list);
        Assert.Equal(sourceBoardName, row.SourceBoardName);
        Assert.Equal(ownerUserId, row.ArchivedByUserId);
    }

    [Fact]
    public async Task DeleteArchivedItems_RemovesFromGetArchive()
    {
        var workspaceName = $"Archive Del {Guid.NewGuid():N}"[..32];
        using var ownerClient = fixture.CreateClientForUser($"user_archive_del_{Guid.NewGuid():N}");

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

        var itemId1 = Guid.NewGuid();
        var itemId2 = Guid.NewGuid();
        foreach (var (id, name) in new[] { (itemId1, "A"), (itemId2, "B") })
        {
            var createItem = await ownerClient.PostAsJsonAsync("/api/item", new CreateItemRequest
            {
                Id = id,
                Name = name,
                WorkspaceId = workspace.Id,
                BoardId = boardId,
            }, cancellationToken: TestContext.Current.CancellationToken);
            createItem.EnsureSuccessStatusCode();

            var archiveResponse = await ownerClient.PostAsJsonAsync("/api/archive", new ArchiveItemRequest
            {
                WorkspaceId = workspace.Id,
                ItemId = id,
            }, cancellationToken: TestContext.Current.CancellationToken);
            Assert.Equal(HttpStatusCode.Created, archiveResponse.StatusCode);
        }

        var deleteRequest = new HttpRequestMessage(HttpMethod.Delete, "/api/archive/bulk")
        {
            Content = JsonContent.Create(new DeleteArchivedItemsRequest
            {
                WorkspaceId = workspace.Id,
                ItemIds = [itemId1, itemId2],
            }),
        };
        var deleteResponse = await ownerClient.SendAsync(deleteRequest, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);

        var getArchive = await ownerClient.GetAsync($"/api/archive?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        getArchive.EnsureSuccessStatusCode();
        var list = await getArchive.Content.ReadFromJsonAsync<List<ArchivedItemDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(list);
        Assert.Empty(list);
    }

    [Fact]
    public async Task DeleteArchivedItems_RequiresDeleteItemsCapability()
    {
        var workspaceName = $"Archive Del Perm {Guid.NewGuid():N}"[..32];
        using var ownerClient = fixture.CreateClientForUser($"user_archive_del_perm_owner_{Guid.NewGuid():N}");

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

        var itemId = Guid.NewGuid();
        var createItem = await ownerClient.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = itemId,
            Name = "Delete me",
            WorkspaceId = workspace.Id,
            BoardId = boardId,
        }, cancellationToken: TestContext.Current.CancellationToken);
        createItem.EnsureSuccessStatusCode();

        var archiveResponse = await ownerClient.PostAsJsonAsync("/api/archive", new ArchiveItemRequest
        {
            WorkspaceId = workspace.Id,
            ItemId = itemId,
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, archiveResponse.StatusCode);

        await ownerClient.PatchAsJsonAsync($"/api/workspace/{workspace.Id}", new PatchWorkspaceRequest
            {
                Name = workspaceName,
                Publicity = WorkspacePublicity.Shared,
            }, cancellationToken: TestContext.Current.CancellationToken);

        var inviteResponse = await ownerClient.PostAsJsonAsync($"/api/workspaceinvite?workspaceId={workspace.Id}", new { }, cancellationToken: TestContext.Current.CancellationToken);
        inviteResponse.EnsureSuccessStatusCode();
        var invite = await inviteResponse.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(invite);

        var joinerUserId = TestUsers.Id($"user_archive_del_perm_{Guid.NewGuid():N}");
        using var joinerClient = fixture.CreateClientForUser(joinerUserId);

        var joinResponse = await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, cancellationToken: TestContext.Current.CancellationToken);
        joinResponse.EnsureSuccessStatusCode();

        var deniedRequest = new HttpRequestMessage(HttpMethod.Delete, "/api/archive/bulk")
        {
            Content = JsonContent.Create(new DeleteArchivedItemsRequest
            {
                WorkspaceId = workspace.Id,
                ItemIds = [itemId],
            }),
        };
        var denied = await joinerClient.SendAsync(deniedRequest, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);

        var promoteDelete = await ownerClient.PatchAsJsonAsync($"/api/workspaceaccess?workspaceId={workspace.Id}&userId={joinerUserId}", new PatchWorkspaceAccessRequest { Permission = WorkspacePermission.Delete }, cancellationToken: TestContext.Current.CancellationToken);
        promoteDelete.EnsureSuccessStatusCode();

        var joinerItemId = Guid.NewGuid();
        var joinerCreate = await joinerClient.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = joinerItemId,
            Name = "Joiner archives",
            WorkspaceId = workspace.Id,
            BoardId = boardId,
        }, cancellationToken: TestContext.Current.CancellationToken);
        joinerCreate.EnsureSuccessStatusCode();
        var joinerArchive = await joinerClient.PostAsJsonAsync("/api/archive", new ArchiveItemRequest
        {
            WorkspaceId = workspace.Id,
            ItemId = joinerItemId,
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, joinerArchive.StatusCode);

        var stillDenied = await joinerClient.SendAsync(new HttpRequestMessage(HttpMethod.Delete, "/api/archive/bulk")
        {
            Content = JsonContent.Create(new DeleteArchivedItemsRequest
            {
                WorkspaceId = workspace.Id,
                ItemIds = [itemId],
            }),
        }, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Forbidden, stillDenied.StatusCode);

        var promoteAdmin = await ownerClient.PatchAsJsonAsync($"/api/workspaceaccess?workspaceId={workspace.Id}&userId={joinerUserId}", new PatchWorkspaceAccessRequest { Permission = WorkspacePermission.Admin }, cancellationToken: TestContext.Current.CancellationToken);
        promoteAdmin.EnsureSuccessStatusCode();

        var allowedRequest = new HttpRequestMessage(HttpMethod.Delete, "/api/archive/bulk")
        {
            Content = JsonContent.Create(new DeleteArchivedItemsRequest
            {
                WorkspaceId = workspace.Id,
                ItemIds = [itemId],
            }),
        };
        var allowed = await joinerClient.SendAsync(allowedRequest, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NoContent, allowed.StatusCode);
    }

    [Fact]
    public async Task LiveItems_HaveNoDeleteEndpoint_AndStayOnTheBoard()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_live_del_{Guid.NewGuid():N}");
        var createResponse = await ownerClient.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = $"Live Del {Guid.NewGuid():N}"[..32],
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

        var itemId = Guid.NewGuid();
        var createItem = await ownerClient.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = itemId,
            Name = "Stay live",
            WorkspaceId = workspace.Id,
            BoardId = boards[0].Id,
        }, cancellationToken: TestContext.Current.CancellationToken);
        createItem.EnsureSuccessStatusCode();

        // Single and bulk delete of live items are gone: an item leaves a board through the archive.
        var deleteResponse = await ownerClient.DeleteAsync($"/api/item/{itemId}?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.MethodNotAllowed, deleteResponse.StatusCode);

        var bulkDelete = await ownerClient.SendAsync(new HttpRequestMessage(HttpMethod.Delete, "/api/item/bulk")
        {
            Content = JsonContent.Create(new { workspaceId = workspace.Id, itemIds = new[] { itemId } }),
        }, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.MethodNotAllowed, bulkDelete.StatusCode);

        var boardsAfter = await ownerClient.GetAsync($"/api/board?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        boardsAfter.EnsureSuccessStatusCode();
        var boardPayload = await boardsAfter.Content.ReadFromJsonAsync<List<BoardDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(boardPayload);
        Assert.Contains(boardPayload.SelectMany(b => b.Items), i => i.Id == itemId);
    }

    [Fact]
    public async Task DeleteArchivedItems_ReturnsNotFound_WhenIdNotInArchive()
    {
        var workspaceName = $"Archive Del 404 {Guid.NewGuid():N}"[..32];
        using var ownerClient = fixture.CreateClientForUser($"user_archive_del_404_{Guid.NewGuid():N}");

        var createResponse = await ownerClient.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = workspaceName,
        }, cancellationToken: TestContext.Current.CancellationToken);
        createResponse.EnsureSuccessStatusCode();
        var workspace = await createResponse.Content.ReadFromJsonAsync<WorkspaceDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(workspace);

        var deleteRequest = new HttpRequestMessage(HttpMethod.Delete, "/api/archive/bulk")
        {
            Content = JsonContent.Create(new DeleteArchivedItemsRequest
            {
                WorkspaceId = workspace.Id,
                ItemIds = [Guid.NewGuid()],
            }),
        };
        var deleteResponse = await ownerClient.SendAsync(deleteRequest, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NotFound, deleteResponse.StatusCode);
    }

    [Fact]
    public async Task DeleteArchivedItems_RejectsDuplicateItemIds()
    {
        var workspaceName = $"Archive Del Dup {Guid.NewGuid():N}"[..32];
        using var ownerClient = fixture.CreateClientForUser($"user_archive_del_dup_{Guid.NewGuid():N}");

        var createResponse = await ownerClient.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = workspaceName,
        }, cancellationToken: TestContext.Current.CancellationToken);
        createResponse.EnsureSuccessStatusCode();
        var workspace = await createResponse.Content.ReadFromJsonAsync<WorkspaceDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(workspace);

        var duplicateId = Guid.NewGuid();
        var deleteRequest = new HttpRequestMessage(HttpMethod.Delete, "/api/archive/bulk")
        {
            Content = JsonContent.Create(new DeleteArchivedItemsRequest
            {
                WorkspaceId = workspace.Id,
                ItemIds = [duplicateId, duplicateId],
            }),
        };
        var deleteResponse = await ownerClient.SendAsync(deleteRequest, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.BadRequest, deleteResponse.StatusCode);
    }

    private static Task<HttpResponseMessage> SendBulkDelete(
        HttpClient client, Guid workspaceId, List<Guid> itemIds) =>
        client.SendAsync(new HttpRequestMessage(HttpMethod.Delete, "/api/archive/bulk")
        {
            Content = JsonContent.Create(new DeleteArchivedItemsRequest
            {
                WorkspaceId = workspaceId,
                ItemIds = itemIds,
            }),
        });

    [Fact]
    public async Task CreateArchivedItem_AddsDirectlyToArchiveWithoutTouchingBoards()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_archive_create_{Guid.NewGuid():N}");
        var (workspace, _) = await CreateWorkspaceWithArchivedItem(ownerClient, "Archive Create");

        var itemId = Guid.NewGuid();
        var response = await ownerClient.PostAsJsonAsync("/api/archive/items", new CreateArchivedItemRequest
        {
            Id = itemId,
            WorkspaceId = workspace.Id,
            Name = "  Straight to archive  ",
            Description = "Created in the archive",
            Priority = ItemPriority.High,
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = await response.Content.ReadFromJsonAsync<ArchivedItemDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(created);
        Assert.Equal(itemId, created.Id);
        Assert.Equal("Straight to archive", created.Name);
        Assert.Null(created.SourceBoardName);

        var archive = await GetArchiveList(ownerClient, workspace.Id);
        var row = Assert.Single(archive, i => i.Id == itemId);
        Assert.Equal("Straight to archive", row.Name);
        Assert.Equal("Created in the archive", row.Description);
        Assert.Equal(ItemPriority.High, row.Priority);

        var boards = await ownerClient.GetAsync($"/api/board?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        boards.EnsureSuccessStatusCode();
        var boardList = await boards.Content.ReadFromJsonAsync<List<BoardDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(boardList);
        Assert.DoesNotContain(boardList.SelectMany(b => b.Items), i => i.Id == itemId);
    }

    [Fact]
    public async Task CreateArchivedItem_DuplicateIdInSameWorkspace_ReturnsExistingItem()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_archive_dup_{Guid.NewGuid():N}");
        var (workspace, existingId) = await CreateWorkspaceWithArchivedItem(ownerClient, "Archive Dup");

        var response = await ownerClient.PostAsJsonAsync("/api/archive/items", new CreateArchivedItemRequest
        {
            Id = existingId,
            WorkspaceId = workspace.Id,
            Name = "Same id",
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var returned = await response.Content.ReadFromJsonAsync<ArchivedItemDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(returned);
        Assert.Equal(existingId, returned.Id);
        Assert.Equal("Archived", returned.Name);

        var archive = await GetArchiveList(ownerClient, workspace.Id);
        Assert.Single(archive, i => i.Id == existingId);
    }

    [Fact]
    public async Task CreateArchivedItem_IdArchivedInAnotherWorkspace_ReturnsConflict()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_archive_dup_ws_{Guid.NewGuid():N}");
        var (_, existingId) = await CreateWorkspaceWithArchivedItem(ownerClient, "Archive DupA");
        var (otherWorkspace, _) = await CreateWorkspaceWithArchivedItem(ownerClient, "Archive DupB");

        var response = await ownerClient.PostAsJsonAsync("/api/archive/items", new CreateArchivedItemRequest
        {
            Id = existingId,
            WorkspaceId = otherWorkspace.Id,
            Name = "Same id",
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    public async Task CreateArchivedItem_RequiresDeleteItemsCapability()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_archive_create_perm_{Guid.NewGuid():N}");
        var (workspace, _) = await CreateWorkspaceWithArchivedItem(ownerClient, "Archive CPerm");

        await ownerClient.PatchAsJsonAsync($"/api/workspace/{workspace.Id}", new PatchWorkspaceRequest
            {
                Name = workspace.Name,
                Publicity = WorkspacePublicity.Shared,
            }, cancellationToken: TestContext.Current.CancellationToken);

        var inviteResponse = await ownerClient.PostAsJsonAsync($"/api/workspaceinvite?workspaceId={workspace.Id}", new { }, cancellationToken: TestContext.Current.CancellationToken);
        inviteResponse.EnsureSuccessStatusCode();
        var invite = await inviteResponse.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(invite);

        var joinerUserId = TestUsers.Id($"user_archive_create_joiner_{Guid.NewGuid():N}");
        using var joinerClient = fixture.CreateClientForUser(joinerUserId);
        var joinResponse = await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, cancellationToken: TestContext.Current.CancellationToken);
        joinResponse.EnsureSuccessStatusCode();

        var promoteEdit = await ownerClient.PatchAsJsonAsync($"/api/workspaceaccess?workspaceId={workspace.Id}&userId={joinerUserId}", new PatchWorkspaceAccessRequest { Permission = WorkspacePermission.Edit }, cancellationToken: TestContext.Current.CancellationToken);
        promoteEdit.EnsureSuccessStatusCode();

        var denied = await joinerClient.PostAsJsonAsync("/api/archive/items", new CreateArchivedItemRequest
        {
            Id = Guid.NewGuid(),
            WorkspaceId = workspace.Id,
            Name = "Edit only",
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);

        var promoteDelete = await ownerClient.PatchAsJsonAsync($"/api/workspaceaccess?workspaceId={workspace.Id}&userId={joinerUserId}", new PatchWorkspaceAccessRequest { Permission = WorkspacePermission.Delete }, cancellationToken: TestContext.Current.CancellationToken);
        promoteDelete.EnsureSuccessStatusCode();

        var allowed = await joinerClient.PostAsJsonAsync("/api/archive/items", new CreateArchivedItemRequest
        {
            Id = Guid.NewGuid(),
            WorkspaceId = workspace.Id,
            Name = "Delete permission",
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, allowed.StatusCode);
        var dto = await allowed.Content.ReadFromJsonAsync<ArchivedItemDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(dto);
        Assert.Equal(joinerUserId, dto.ArchivedByUserId);
    }

    private async Task<(WorkspaceDto Workspace, Guid ItemId)> CreateWorkspaceWithArchivedItem(
        HttpClient client, string prefix)
    {
        var name = $"{prefix} {Guid.NewGuid():N}"[..32];
        var createResponse = await client.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = name,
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

        var itemId = Guid.NewGuid();
        var createItem = await client.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = itemId,
            Name = "Archived",
            WorkspaceId = workspace.Id,
            BoardId = boards[0].Id,
        });
        createItem.EnsureSuccessStatusCode();

        var archiveResponse = await client.PostAsJsonAsync("/api/archive", new ArchiveItemRequest
        {
            WorkspaceId = workspace.Id,
            ItemId = itemId,
        });
        Assert.Equal(HttpStatusCode.Created, archiveResponse.StatusCode);

        return (workspace, itemId);
    }

    private static async Task<List<ArchivedItemDto>> GetArchiveList(HttpClient client, Guid workspaceId)
    {
        var response = await client.GetAsync($"/api/archive?workspaceId={workspaceId}");
        response.EnsureSuccessStatusCode();
        var list = await response.Content.ReadFromJsonAsync<List<ArchivedItemDto>>();
        Assert.NotNull(list);
        return list;
    }

    [Fact]
    public async Task DeleteArchivedItems_CrossWorkspaceIds_ReturnsNotFoundAndKeepsItem()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_archive_xws_{Guid.NewGuid():N}");
        var (workspaceA, _) = await CreateWorkspaceWithArchivedItem(ownerClient, "Archive XA");
        var (workspaceB, itemInB) = await CreateWorkspaceWithArchivedItem(ownerClient, "Archive XB");

        var response = await SendBulkDelete(ownerClient, workspaceA.Id, [itemInB]);
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);

        var listB = await GetArchiveList(ownerClient, workspaceB.Id);
        Assert.Contains(listB, i => i.Id == itemInB);
    }

    [Fact]
    public async Task DeleteArchivedItems_PartialMatch_DeletesNothing()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_archive_partial_{Guid.NewGuid():N}");
        var (workspace, itemId) = await CreateWorkspaceWithArchivedItem(ownerClient, "Archive Partial");

        var response = await SendBulkDelete(ownerClient, workspace.Id, [itemId, Guid.NewGuid()]);
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);

        var list = await GetArchiveList(ownerClient, workspace.Id);
        Assert.Contains(list, i => i.Id == itemId);
    }

    [Fact]
    public async Task DeleteArchivedItems_RejectsEmptyList()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_archive_empty_{Guid.NewGuid():N}");
        var (workspace, _) = await CreateWorkspaceWithArchivedItem(ownerClient, "Archive Empty");

        var response = await SendBulkDelete(ownerClient, workspace.Id, []);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task DeleteArchivedItems_RejectsMoreThan100Ids()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_archive_over_{Guid.NewGuid():N}");
        var (workspace, _) = await CreateWorkspaceWithArchivedItem(ownerClient, "Archive Over");

        var ids = Enumerable.Range(0, 101).Select(_ => Guid.NewGuid()).ToList();
        var response = await SendBulkDelete(ownerClient, workspace.Id, ids);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task DeleteArchivedItems_RejectsEmptyGuid()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_archive_guid_{Guid.NewGuid():N}");
        var (workspace, _) = await CreateWorkspaceWithArchivedItem(ownerClient, "Archive Guid");

        var response = await SendBulkDelete(ownerClient, workspace.Id, [Guid.Empty]);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task DeleteArchivedItems_NonMember_ReturnsNotFoundAndKeepsItem()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_archive_nm_owner_{Guid.NewGuid():N}");
        var (workspace, itemId) = await CreateWorkspaceWithArchivedItem(ownerClient, "Archive NonMember");

        using var strangerClient = fixture.CreateClientForUser($"user_archive_nm_other_{Guid.NewGuid():N}");
        var response = await SendBulkDelete(strangerClient, workspace.Id, [itemId]);
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);

        var list = await GetArchiveList(ownerClient, workspace.Id);
        Assert.Contains(list, i => i.Id == itemId);
    }

    private static Task<HttpResponseMessage> SendRestore(
        HttpClient client, Guid workspaceId, Guid boardId, List<Guid> itemIds) =>
        client.PostAsJsonAsync("/api/archive/restore", new RestoreArchivedItemsRequest
        {
            WorkspaceId = workspaceId,
            BoardId = boardId,
            ItemIds = itemIds,
        });

    [Fact]
    public async Task RestoreArchivedItems_DeleteMember_PlacesLastIdAtHead()
    {
        var workspaceName = $"Restore Order {Guid.NewGuid():N}"[..32];
        using var ownerClient = fixture.CreateClientForUser($"user_restore_order_owner_{Guid.NewGuid():N}");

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

        var headId = Guid.NewGuid();
        var firstId = Guid.NewGuid();
        var lastId = Guid.NewGuid();
        foreach (var (id, name) in new[] { (headId, "Head"), (firstId, "First"), (lastId, "Last") })
        {
            var createItem = await ownerClient.PostAsJsonAsync("/api/item", new CreateItemRequest
            {
                Id = id,
                Name = name,
                WorkspaceId = workspace.Id,
                BoardId = boardId,
            }, cancellationToken: TestContext.Current.CancellationToken);
            createItem.EnsureSuccessStatusCode();
        }

        foreach (var id in new[] { firstId, lastId })
        {
            var archiveResponse = await ownerClient.PostAsJsonAsync("/api/archive", new ArchiveItemRequest
            {
                WorkspaceId = workspace.Id,
                ItemId = id,
            }, cancellationToken: TestContext.Current.CancellationToken);
            Assert.Equal(HttpStatusCode.Created, archiveResponse.StatusCode);
        }

        await ownerClient.PatchAsJsonAsync($"/api/workspace/{workspace.Id}", new PatchWorkspaceRequest { Name = workspaceName, Publicity = WorkspacePublicity.Shared }, cancellationToken: TestContext.Current.CancellationToken);
        var inviteResponse = await ownerClient.PostAsJsonAsync($"/api/workspaceinvite?workspaceId={workspace.Id}", new { }, cancellationToken: TestContext.Current.CancellationToken);
        inviteResponse.EnsureSuccessStatusCode();
        var invite = await inviteResponse.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(invite);

        var joinerUserId = TestUsers.Id($"user_restore_order_{Guid.NewGuid():N}");
        using var joinerClient = fixture.CreateClientForUser(joinerUserId);
        var joinResponse = await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, cancellationToken: TestContext.Current.CancellationToken);
        joinResponse.EnsureSuccessStatusCode();

        var promote = await ownerClient.PatchAsJsonAsync($"/api/workspaceaccess?workspaceId={workspace.Id}&userId={joinerUserId}", new PatchWorkspaceAccessRequest { Permission = WorkspacePermission.Delete }, cancellationToken: TestContext.Current.CancellationToken);
        promote.EnsureSuccessStatusCode();

        var restore = await SendRestore(joinerClient, workspace.Id, boardId, [firstId, lastId]);
        Assert.Equal(HttpStatusCode.NoContent, restore.StatusCode);

        var archive = await GetArchiveList(ownerClient, workspace.Id);
        Assert.DoesNotContain(archive, i => i.Id == firstId || i.Id == lastId);

        var boardsAfter = await ownerClient.GetAsync($"/api/board?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        boardsAfter.EnsureSuccessStatusCode();
        var payload = await boardsAfter.Content.ReadFromJsonAsync<List<BoardDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(payload);
        var items = payload.Single(b => b.Id == boardId).Items;
        var head = items.Single(i => i.Id == headId);
        var first = items.Single(i => i.Id == firstId);
        var last = items.Single(i => i.Id == lastId);
        Assert.Null(last.PreviousItem);
        Assert.Equal(lastId, first.PreviousItem);
        Assert.Equal(firstId, head.PreviousItem);
    }

    [Fact]
    public async Task RestoreArchivedItems_EditMember_ReturnsForbiddenAndKeepsItem()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_restore_edit_owner_{Guid.NewGuid():N}");
        var (workspace, itemId) = await CreateWorkspaceWithArchivedItem(ownerClient, "Restore Edit");
        var boards = await ownerClient.GetAsync($"/api/board?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        boards.EnsureSuccessStatusCode();
        var boardList = await boards.Content.ReadFromJsonAsync<List<BoardDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(boardList);

        var name = $"Restore Edit {Guid.NewGuid():N}"[..32];
        await ownerClient.PatchAsJsonAsync($"/api/workspace/{workspace.Id}", new PatchWorkspaceRequest { Name = name, Publicity = WorkspacePublicity.Shared }, cancellationToken: TestContext.Current.CancellationToken);
        var inviteResponse = await ownerClient.PostAsJsonAsync($"/api/workspaceinvite?workspaceId={workspace.Id}", new { }, cancellationToken: TestContext.Current.CancellationToken);
        inviteResponse.EnsureSuccessStatusCode();
        var invite = await inviteResponse.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(invite);

        var joinerUserId = TestUsers.Id($"user_restore_edit_{Guid.NewGuid():N}");
        using var joinerClient = fixture.CreateClientForUser(joinerUserId);
        (await joinerClient.PostAsJsonAsync("/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, cancellationToken: TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();
        (await ownerClient.PatchAsJsonAsync($"/api/workspaceaccess?workspaceId={workspace.Id}&userId={joinerUserId}", new PatchWorkspaceAccessRequest { Permission = WorkspacePermission.Edit }, cancellationToken: TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();

        var response = await SendRestore(joinerClient, workspace.Id, boardList[0].Id, [itemId]);
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Contains(await GetArchiveList(ownerClient, workspace.Id), i => i.Id == itemId);
    }

    [Fact]
    public async Task RestoreArchivedItems_PartialMatch_RestoresNothing()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_restore_partial_{Guid.NewGuid():N}");
        var (workspace, itemId) = await CreateWorkspaceWithArchivedItem(ownerClient, "Restore Partial");
        var boards = await ownerClient.GetAsync($"/api/board?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        boards.EnsureSuccessStatusCode();
        var boardList = await boards.Content.ReadFromJsonAsync<List<BoardDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(boardList);

        var response = await SendRestore(ownerClient, workspace.Id, boardList[0].Id, [itemId, Guid.NewGuid()]);
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Contains(await GetArchiveList(ownerClient, workspace.Id), i => i.Id == itemId);
    }

    [Fact]
    public async Task RestoreArchivedItems_CrossWorkspaceBoard_ReturnsNotFoundAndKeepsItem()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_restore_xws_{Guid.NewGuid():N}");
        var (workspaceA, itemId) = await CreateWorkspaceWithArchivedItem(ownerClient, "Restore XA");
        var (workspaceB, _) = await CreateWorkspaceWithArchivedItem(ownerClient, "Restore XB");
        var boardsB = await ownerClient.GetAsync($"/api/board?workspaceId={workspaceB.Id}", TestContext.Current.CancellationToken);
        boardsB.EnsureSuccessStatusCode();
        var boardList = await boardsB.Content.ReadFromJsonAsync<List<BoardDto>>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(boardList);

        var response = await SendRestore(ownerClient, workspaceA.Id, boardList[0].Id, [itemId]);
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Contains(await GetArchiveList(ownerClient, workspaceA.Id), i => i.Id == itemId);
    }

    // ---- Clearing and deleting a board ----

    [Fact]
    public async Task ClearBoard_MovesItsItemsToTheArchive_AndTheyCanBeRestored()
    {
        var ownerUserId = TestUsers.Id($"user_clear_{Guid.NewGuid():N}");
        using var ownerClient = fixture.CreateClientForUser(ownerUserId);
        var (workspace, boardId) = await CreateWorkspaceWithBoard(ownerClient, "Clear Board");
        var (_, _, joinerClient) = await JoinSharedWorkspace(ownerClient, workspace, WorkspacePermission.Admin);
        using var _ = joinerClient;

        var boards = await ownerClient.GetFromJsonAsync<List<BoardDto>>($"/api/board?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        var board = boards!.Single(b => b.Id == boardId);
        var otherBoardId = boards!.First(b => b.Id != boardId).Id;

        var category = await ownerClient.PostAsJsonAsync($"/api/category?workspaceId={workspace.Id}", new CategoryRequest { Name = "Cleared" }, TestContext.Current.CancellationToken);
        category.EnsureSuccessStatusCode();
        var categoryId = (await category.Content.ReadFromJsonAsync<CategoryDto>(TestContext.Current.CancellationToken))!.Id;

        var first = await AddItem(ownerClient, workspace.Id, boardId, "One", categoryId, ownerUserId);
        var second = await AddItem(ownerClient, workspace.Id, boardId, "Two");
        var stays = await AddItem(ownerClient, workspace.Id, otherBoardId, "Stays");
        // Warm what clearing has to refresh.
        Assert.Empty(await GetArchiveList(ownerClient, workspace.Id));
        Assert.Equal(1, await CategoryItemCount(ownerClient, workspace.Id, categoryId));

        var clear = await ownerClient.DeleteAsync($"/api/board/{boardId}/items?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NoContent, clear.StatusCode);

        Assert.Empty(await GetBoardItems(ownerClient, workspace.Id, boardId));
        Assert.Equal(stays, Assert.Single(await GetBoardItems(ownerClient, workspace.Id, otherBoardId)).Id);
        Assert.Equal(0, await CategoryItemCount(ownerClient, workspace.Id, categoryId));

        var archive = await GetArchiveList(ownerClient, workspace.Id);
        Assert.Equal(new[] { first, second }.Order(), archive.Select(i => i.Id).Order());
        Assert.All(archive, i => Assert.Equal(board.Name, i.SourceBoardName));
        Assert.All(archive, i => Assert.Equal(ownerUserId, i.ArchivedByUserId));
        var archivedFirst = archive.Single(i => i.Id == first);
        Assert.Equal("One", archivedFirst.Name);
        Assert.Equal(categoryId, archivedFirst.CategoryId);
        Assert.Equal(ownerUserId, archivedFirst.AssigneeUserId);

        var restore = await SendRestore(ownerClient, workspace.Id, boardId, [first, second]);
        Assert.Equal(HttpStatusCode.NoContent, restore.StatusCode);
        var restored = await GetBoardItems(ownerClient, workspace.Id, boardId);
        Assert.Equal(2, restored.Count);
        AssertValidChain(restored);
    }

    [Fact]
    public async Task ClearBoard_EmptyBoard_Succeeds()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_clear_empty_{Guid.NewGuid():N}");
        var (workspace, boardId) = await CreateWorkspaceWithBoard(ownerClient, "Clear Empty");

        var clear = await ownerClient.DeleteAsync($"/api/board/{boardId}/items?workspaceId={workspace.Id}", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NoContent, clear.StatusCode);
        Assert.Empty(await GetArchiveList(ownerClient, workspace.Id));
    }

    [Fact]
    public async Task ClearBoard_FromAnotherWorkspace_ReturnsNotFoundAndKeepsItems()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_clear_xws_{Guid.NewGuid():N}");
        var (workspaceA, boardA) = await CreateWorkspaceWithBoard(ownerClient, "Clear XA");
        var (workspaceB, _) = await CreateWorkspaceWithBoard(ownerClient, "Clear XB");
        var itemId = await AddItem(ownerClient, workspaceA.Id, boardA, "Stays");

        var clear = await ownerClient.DeleteAsync($"/api/board/{boardA}/items?workspaceId={workspaceB.Id}", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, clear.StatusCode);
        Assert.Equal(itemId, Assert.Single(await GetBoardItems(ownerClient, workspaceA.Id, boardA)).Id);
        Assert.Empty(await GetArchiveList(ownerClient, workspaceB.Id));
    }

    [Fact]
    public async Task DeleteBoard_WithItems_IsRefused_UntilItIsCleared()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_delete_board_{Guid.NewGuid():N}");
        var (workspace, boardId) = await CreateWorkspaceWithBoard(ownerClient, "Delete Board");
        var itemId = await AddItem(ownerClient, workspace.Id, boardId, "Keep me");
        var url = $"/api/board/{boardId}?workspaceId={workspace.Id}";

        var refused = await ownerClient.DeleteAsync(url, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Equal(itemId, Assert.Single(await GetBoardItems(ownerClient, workspace.Id, boardId)).Id);

        (await ownerClient.DeleteAsync($"/api/board/{boardId}/items?workspaceId={workspace.Id}", TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();
        var deleted = await ownerClient.DeleteAsync(url, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
        // The archive outlives the board.
        Assert.Equal(itemId, Assert.Single(await GetArchiveList(ownerClient, workspace.Id)).Id);
    }

    private static async Task<int> CategoryItemCount(HttpClient client, Guid workspaceId, Guid categoryId)
    {
        var categories = await client.GetFromJsonAsync<List<CategoryDto>>($"/api/category?workspaceId={workspaceId}");
        return categories!.Single(c => c.Id == categoryId).ItemCount;
    }

    // ---- Concurrency, cache and integrity ----

    private async Task<(WorkspaceDto Workspace, Guid BoardId)> CreateWorkspaceWithBoard(
        HttpClient client, string prefix)
    {
        var createResponse = await client.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = $"{prefix} {Guid.NewGuid():N}"[..32],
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
        return (workspace, boards[0].Id);
    }

    private static async Task<Guid> AddItem(
        HttpClient client, Guid workspaceId, Guid boardId, string name,
        Guid? categoryId = null, Guid? assigneeUserId = null)
    {
        var id = Guid.NewGuid();
        var response = await client.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = id,
            Name = name,
            WorkspaceId = workspaceId,
            BoardId = boardId,
            CategoryId = categoryId,
            AssigneeUserId = assigneeUserId,
        });
        response.EnsureSuccessStatusCode();
        return id;
    }

    private static async Task<List<ItemDto>> GetBoardItems(HttpClient client, Guid workspaceId, Guid boardId)
    {
        var response = await client.GetAsync($"/api/board?workspaceId={workspaceId}");
        response.EnsureSuccessStatusCode();
        var boards = await response.Content.ReadFromJsonAsync<List<BoardDto>>();
        Assert.NotNull(boards);
        return boards.Single(b => b.Id == boardId).Items.ToList();
    }

    /// <summary>One head, and every other item points at an item that is on the same board.</summary>
    private static void AssertValidChain(List<ItemDto> items)
    {
        if (items.Count == 0) return;
        Assert.Single(items, i => i.PreviousItem == null);
        var ids = items.Select(i => i.Id).ToHashSet();
        Assert.All(items.Where(i => i.PreviousItem != null), i => Assert.Contains(i.PreviousItem!.Value, ids));
        Assert.Equal(items.Count, items.Select(i => i.PreviousItem).Distinct().Count());
    }

    private async Task<(Guid Id, Guid UserId, HttpClient Client)> JoinSharedWorkspace(
        HttpClient ownerClient, WorkspaceDto workspace, WorkspacePermission permission)
    {
        (await ownerClient.PatchAsJsonAsync(
            $"/api/workspace/{workspace.Id}",
            new PatchWorkspaceRequest { Name = workspace.Name, Publicity = WorkspacePublicity.Shared }))
            .EnsureSuccessStatusCode();
        var inviteResponse = await ownerClient.PostAsJsonAsync(
            $"/api/workspaceinvite?workspaceId={workspace.Id}",
            new { });
        inviteResponse.EnsureSuccessStatusCode();
        var invite = await inviteResponse.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>();
        Assert.NotNull(invite);

        var userId = TestUsers.Id($"user_archive_join_{Guid.NewGuid():N}");
        var client = fixture.CreateClientForUser(userId);
        (await client.PostAsJsonAsync(
            "/api/workspaceinvite/join",
            new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash })).EnsureSuccessStatusCode();
        (await ownerClient.PatchAsJsonAsync(
            $"/api/workspaceaccess?workspaceId={workspace.Id}&userId={userId}",
            new PatchWorkspaceAccessRequest { Permission = permission })).EnsureSuccessStatusCode();
        return (invite.Id, userId, client);
    }

    [Fact]
    public async Task ArchiveItem_TwoFirstArchivesAtOnce_BothSucceed()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_archive_race_{Guid.NewGuid():N}");
        var (workspace, boardId) = await CreateWorkspaceWithBoard(ownerClient, "Archive Race");
        var first = await AddItem(ownerClient, workspace.Id, boardId, "One");
        var second = await AddItem(ownerClient, workspace.Id, boardId, "Two");

        // Both requests create the workspace's archive row. One is aborted by PostgreSQL and must be
        // retried by the server instead of being reported as a conflict.
        var responses = await Task.WhenAll(new[] { first, second }.Select(id =>
            ownerClient.PostAsJsonAsync("/api/archive", new ArchiveItemRequest
            {
                WorkspaceId = workspace.Id,
                ItemId = id,
            })));

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.Created, r.StatusCode));
        Assert.Equal(2, (await GetArchiveList(ownerClient, workspace.Id)).Count);
        Assert.Empty(await GetBoardItems(ownerClient, workspace.Id, boardId));
    }

    [Fact]
    public async Task ArchiveItem_AdjacentItemsAtOnce_NeverFailsWithBadRequestAndKeepsChainValid()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_archive_adj_{Guid.NewGuid():N}");
        var (workspace, boardId) = await CreateWorkspaceWithBoard(ownerClient, "Archive Adjacent");
        var ids = new List<Guid>();
        for (var n = 0; n < 6; n++)
            ids.Add(await AddItem(ownerClient, workspace.Id, boardId, $"Item {n}"));

        var responses = await Task.WhenAll(ids.Take(4).Select(id =>
            ownerClient.PostAsJsonAsync("/api/archive", new ArchiveItemRequest
            {
                WorkspaceId = workspace.Id,
                ItemId = id,
            })));

        // A transaction PostgreSQL aborts is retried; if it still loses it is a retryable 409, never a 400/500.
        Assert.All(responses, r => Assert.True(
            r.StatusCode is HttpStatusCode.Created or HttpStatusCode.Conflict,
            $"Unexpected status {r.StatusCode}"));

        // Whatever lost can simply be sent again.
        for (var n = 0; n < 4; n++)
        {
            if (responses[n].StatusCode != HttpStatusCode.Conflict) continue;
            var retry = await ownerClient.PostAsJsonAsync("/api/archive", new ArchiveItemRequest
            {
                WorkspaceId = workspace.Id,
                ItemId = ids[n],
            }, cancellationToken: TestContext.Current.CancellationToken);
            Assert.Equal(HttpStatusCode.Created, retry.StatusCode);
        }

        var remaining = await GetBoardItems(ownerClient, workspace.Id, boardId);
        Assert.Equal(2, remaining.Count);
        AssertValidChain(remaining);
        Assert.Equal(4, (await GetArchiveList(ownerClient, workspace.Id)).Count);
    }

    [Fact]
    public async Task RestoreArchivedItems_UpdatesCategoryItemCounts()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_restore_cat_{Guid.NewGuid():N}");
        var (workspace, boardId) = await CreateWorkspaceWithBoard(ownerClient, "Restore Category");

        var categoryResponse = await ownerClient.PostAsJsonAsync($"/api/category?workspaceId={workspace.Id}", new CategoryRequest { Name = "Counted" }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, categoryResponse.StatusCode);
        var category = await categoryResponse.Content.ReadFromJsonAsync<CategoryDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(category);

        var itemId = await AddItem(ownerClient, workspace.Id, boardId, "Categorised", categoryId: category.Id);
        (await ownerClient.PostAsJsonAsync("/api/archive", new ArchiveItemRequest
        {
            WorkspaceId = workspace.Id,
            ItemId = itemId,
        }, cancellationToken: TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();

        async Task<int> CountOf()
        {
            var response = await ownerClient.GetAsync($"/api/category?workspaceId={workspace.Id}");
            response.EnsureSuccessStatusCode();
            var list = await response.Content.ReadFromJsonAsync<List<CategoryDto>>();
            Assert.NotNull(list);
            return list.Single(c => c.Id == category.Id).ItemCount;
        }

        // Reading it caches the list, so a restore that does not invalidate it leaves the old count.
        Assert.Equal(0, await CountOf());

        Assert.Equal(HttpStatusCode.NoContent, (await SendRestore(ownerClient, workspace.Id, boardId, [itemId])).StatusCode);

        Assert.Equal(1, await CountOf());
    }

    [Fact]
    public async Task DeletingACategory_ClearsItInTheArchive()
    {
        using var owner = fixture.CreateClientForUser($"user_archive_cat_{Guid.NewGuid():N}");
        var (workspaceId, boards) = await owner.CreateBoardsAsync();
        var category = await owner.AddCategoryAsync(workspaceId);
        var item = await owner.AddItemAsync(workspaceId, boards[0], categoryId: category);
        (await owner.PostAsJsonAsync("/api/archive", new ArchiveItemRequest { WorkspaceId = workspaceId, ItemId = item },
            TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();
        // Reading it caches the archive.
        Assert.Equal(category, Assert.Single(await GetArchiveList(owner, workspaceId)).CategoryId);

        (await owner.DeleteAsync($"/api/category/{category}?workspaceId={workspaceId}", TestContext.Current.CancellationToken))
            .EnsureSuccessStatusCode();

        Assert.Null(Assert.Single(await GetArchiveList(owner, workspaceId)).CategoryId);
    }

    [Fact]
    public async Task RestoreArchivedItems_ClearsAssigneeWhoLeftTheWorkspace()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_restore_asg_{Guid.NewGuid():N}");
        var (workspace, boardId) = await CreateWorkspaceWithBoard(ownerClient, "Restore Assignee");
        var (_, leaverId, leaverClient) = await JoinSharedWorkspace(ownerClient, workspace, WorkspacePermission.Edit);
        using var _leaver = leaverClient;
        var (_, stayerId, stayerClient) = await JoinSharedWorkspace(ownerClient, workspace, WorkspacePermission.Edit);
        using var _stayer = stayerClient;

        var leaverItem = await AddItem(ownerClient, workspace.Id, boardId, "Leaver", assigneeUserId: leaverId);
        var stayerItem = await AddItem(ownerClient, workspace.Id, boardId, "Stayer", assigneeUserId: stayerId);
        foreach (var id in new[] { leaverItem, stayerItem })
        {
            (await ownerClient.PostAsJsonAsync("/api/archive", new ArchiveItemRequest
            {
                WorkspaceId = workspace.Id,
                ItemId = id,
            }, cancellationToken: TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();
        }

        var remove = await ownerClient.DeleteAsync($"/api/workspaceaccess?workspaceId={workspace.Id}&userId={leaverId}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NoContent, remove.StatusCode);

        Assert.Equal(
            HttpStatusCode.NoContent,
            (await SendRestore(ownerClient, workspace.Id, boardId, [leaverItem, stayerItem])).StatusCode);

        var items = await GetBoardItems(ownerClient, workspace.Id, boardId);
        Assert.Null(items.Single(i => i.Id == leaverItem).AssigneeUserId);
        Assert.Equal(stayerId, items.Single(i => i.Id == stayerItem).AssigneeUserId);
        AssertValidChain(items);
    }

    [Fact]
    public async Task Database_RejectsASecondHeadOnTheSameBoard()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_heads_{Guid.NewGuid():N}");
        var (_, boardId) = await CreateWorkspaceWithBoard(ownerClient, "Single Head");

        using var scope = fixture.Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<DataContext>();
        db.Items.AddRange(
            new Item { Id = Guid.NewGuid(), Name = "A", BoardId = boardId, PreviousItem = null },
            new Item { Id = Guid.NewGuid(), Name = "B", BoardId = boardId, PreviousItem = null });

        // Deferred constraint: reported when the transaction commits, as a bare PostgresException.
        var ex = await Assert.ThrowsAnyAsync<Exception>(() => db.SaveChangesAsync(TestContext.Current.CancellationToken));
        Assert.True(PostgresConcurrency.IsUniqueViolation(ex));
    }

    [Fact]
    public async Task Database_AllowsReplacingTheHeadWithinOneTransaction()
    {
        using var ownerClient = fixture.CreateClientForUser($"user_headswap_{Guid.NewGuid():N}");
        var (_, boardId) = await CreateWorkspaceWithBoard(ownerClient, "Head Swap");

        using var scope = fixture.Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<DataContext>();
        var oldHead = new Item { Id = Guid.NewGuid(), Name = "Old", BoardId = boardId, PreviousItem = null };
        db.Items.Add(oldHead);
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);

        // The new head is inserted while the old head still has a NULL PreviousItem.
        await using var transaction = await db.Database.BeginTransactionAsync(TestContext.Current.CancellationToken);
        var newHead = new Item { Id = Guid.NewGuid(), Name = "New", BoardId = boardId, PreviousItem = null };
        db.Items.Add(newHead);
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        oldHead.PreviousItem = newHead.Id;
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        await transaction.CommitAsync(TestContext.Current.CancellationToken);

        var heads = await db.Items.AsNoTracking().CountAsync(i => i.BoardId == boardId && i.PreviousItem == null, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(1, heads);
    }
}
