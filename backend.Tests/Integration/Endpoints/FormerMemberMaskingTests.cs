using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using backend.Models;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Xunit;
using backend.Features;

namespace backend.Tests.Integration.Endpoints;

/// <summary>
/// Once someone leaves a workspace, no response names them by id: boards and the archive send an "is former"
/// flag, the activity log sends an empty person, and notifications drop the actor.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class FormerMemberMaskingTests(PostgresIntegrationFixture fixture)
{
    [Fact]
    public async Task DepartedAdmin_IsNeverSentById()
    {
        var (ownerClient, workspaceId, boardId) = await CreateLoggedSharedWorkspaceAsync();
        var adminId = TestUsers.Id($"user_former_admin_{Guid.NewGuid():N}");
        var memberId = TestUsers.Id($"user_former_member_{Guid.NewGuid():N}");
        using var adminClient = fixture.CreateClientForUser(adminId);
        using var memberClient = fixture.CreateClientForUser(memberId);
        await GrantAsync(ownerClient, workspaceId, adminId, WorkspacePermission.Admin);
        await GrantAsync(ownerClient, workspaceId, memberId, WorkspacePermission.Edit);

        // On the board, assigned to the admin.
        var assigned = await CreateItemAsync(adminClient, workspaceId, boardId, "Assigned");
        await AssignAsync(adminClient, workspaceId, assigned, adminId);
        // In the archive, assigned to and archived by the admin.
        var archived = await CreateItemAsync(adminClient, workspaceId, boardId, "Archived");
        await AssignAsync(adminClient, workspaceId, archived, adminId);
        (await adminClient.PostAsJsonAsync("/api/archive", new ArchiveItemRequest
        {
            WorkspaceId = workspaceId,
            ItemId = archived,
        }, cancellationToken: TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();
        // A notification to the member, from the admin.
        var forMember = await CreateItemAsync(adminClient, workspaceId, boardId, "For member");
        await AssignAsync(adminClient, workspaceId, forMember, memberId);

        Assert.Equal(
            HttpStatusCode.NoContent,
            (await adminClient.DeleteAsync($"/api/workspaceaccess/me?workspaceId={workspaceId}", TestContext.Current.CancellationToken)).StatusCode);

        var boards = await GetJsonAsync(ownerClient, $"/api/board?workspaceId={workspaceId}", adminId);
        var boardItem = boards.EnumerateArray()
            .SelectMany(b => b.GetProperty("items").EnumerateArray())
            .Single(i => i.GetProperty("id").GetGuid() == assigned);
        AssertFormer(boardItem, "assigneeUserId", "assigneeIsFormer");

        var items = await GetJsonAsync(ownerClient, $"/api/board/{boardId}/items?workspaceId={workspaceId}", adminId);
        AssertFormer(
            items.EnumerateArray().Single(i => i.GetProperty("id").GetGuid() == assigned),
            "assigneeUserId", "assigneeIsFormer");

        var archive = await GetJsonAsync(ownerClient, $"/api/archive?workspaceId={workspaceId}", adminId);
        var archivedItem = archive.EnumerateArray().Single(i => i.GetProperty("id").GetGuid() == archived);
        AssertFormer(archivedItem, "assigneeUserId", "assigneeIsFormer");
        AssertFormer(archivedItem, "archivedByUserId", "archivedByIsFormer");

        var patched = await ownerClient.PatchAsJsonAsync($"/api/item/{assigned}", new UpdateItemRequest { WorkspaceId = workspaceId, Name = "Renamed" }, cancellationToken: TestContext.Current.CancellationToken);
        patched.EnsureSuccessStatusCode();
        var patchedText = await patched.Content.ReadAsStringAsync(TestContext.Current.CancellationToken);
        Assert.DoesNotContain(adminId.ToString(), patchedText);
        AssertFormer(JsonDocument.Parse(patchedText).RootElement, "assigneeUserId", "assigneeIsFormer");

        var logs = await GetJsonAsync(ownerClient, $"/api/workspacelogs?workspaceId={workspaceId}&limit=50", adminId);
        var assigneeChanges = logs.GetProperty("items").EnumerateArray()
            .Where(e => e.GetProperty("action").GetString() == "ItemUpdated")
            .Select(e => e.GetProperty("payload").GetProperty("changes"))
            .Where(c => c.TryGetProperty("assignee", out _))
            .ToList();
        Assert.NotEmpty(assigneeChanges);
        Assert.All(assigneeChanges, c => Assert.False(c.TryGetProperty("assigneeUserId", out _)));
        // [unassigned, former member] for the admin assigning themself.
        var toAdmin = assigneeChanges.First(c => c.GetProperty("assignee")[1].GetProperty("userId").ValueKind
            == JsonValueKind.Null);
        Assert.Equal(JsonValueKind.Null, toAdmin.GetProperty("assignee")[0].ValueKind);
        Assert.Equal(JsonValueKind.Null, toAdmin.GetProperty("assignee")[1].GetProperty("displayName").ValueKind);
        // A current member is still named.
        Assert.Contains(assigneeChanges, c => c.GetProperty("assignee")[1].GetProperty("userId").GetString() == memberId.ToString());

        var notifications = await GetJsonAsync(memberClient, "/api/notifications", adminId);
        var notification = Assert.Single(
            notifications.GetProperty("items").EnumerateArray(),
            n => n.GetProperty("kind").GetString() == nameof(NotificationKind.ItemAssigned));
        Assert.Equal(JsonValueKind.Null, notification.GetProperty("actorUserId").ValueKind);
    }

    private static void AssertFormer(JsonElement item, string idProperty, string flagProperty)
    {
        Assert.Equal(JsonValueKind.Null, item.GetProperty(idProperty).ValueKind);
        Assert.True(item.GetProperty(flagProperty).GetBoolean());
    }

    /// <summary>The parsed body, after checking the raw text never contains <paramref name="hiddenId"/>.</summary>
    private static async Task<JsonElement> GetJsonAsync(HttpClient client, string url, Guid hiddenId)
    {
        var response = await client.GetAsync(url);
        response.EnsureSuccessStatusCode();
        var text = await response.Content.ReadAsStringAsync();
        Assert.DoesNotContain(hiddenId.ToString(), text);
        // Nor does the account's sign-in name, for current or former members alike.
        Assert.DoesNotContain(TestUsers.NameOf(hiddenId), text);
        return JsonDocument.Parse(text).RootElement.Clone();
    }

    private static async Task AssignAsync(HttpClient client, Guid workspaceId, Guid itemId, Guid assigneeUserId) =>
        (await client.PatchAsJsonAsync($"/api/item/{itemId}", new UpdateItemRequest
        {
            WorkspaceId = workspaceId,
            AssigneeUserId = assigneeUserId,
            AssigneeUserIdSpecified = true,
        })).EnsureSuccessStatusCode();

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

    private Task GrantAsync(HttpClient ownerClient, Guid workspaceId, Guid userId, WorkspacePermission permission) =>
        fixture.AddCollaboratorAsync(ownerClient, workspaceId, userId, permission);

    private async Task<(HttpClient Client, Guid WorkspaceId, Guid BoardId)> CreateLoggedSharedWorkspaceAsync()
    {
        var client = fixture.CreateClientForUser($"user_former_owner_{Guid.NewGuid():N}");

        var createResponse = await client.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = $"Former {Guid.NewGuid():N}"[..24],
        });
        createResponse.EnsureSuccessStatusCode();
        var workspace = (await createResponse.Content.ReadFromJsonAsync<WorkspaceDto>())!;

        var templateResponse = await client.PostAsJsonAsync("/api/board/template", new CreateBoardTemplateRequest
        {
            WorkspaceId = workspace.Id,
            TemplateId = "three",
        });
        templateResponse.EnsureSuccessStatusCode();
        var boards = (await templateResponse.Content.ReadFromJsonAsync<List<BoardDto>>())!;

        (await client.PutAsJsonAsync(
            $"/api/workspace/{workspace.Id}/publicity",
            new ChangeWorkspacePublicityRequest { Publicity = WorkspacePublicity.Shared })).EnsureSuccessStatusCode();
        (await client.PatchAsJsonAsync(
            $"/api/workspacesettings/logging?workspaceId={workspace.Id}",
            new PatchLoggingRequest { LogRetentionDays = 7 })).EnsureSuccessStatusCode();

        return (client, workspace.Id, boards[0].Id);
    }
}
