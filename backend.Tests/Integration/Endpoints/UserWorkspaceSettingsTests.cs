using System.Net;
using System.Net.Http.Json;
using backend.Data;
using backend.Features;
using backend.Models;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace backend.Tests.Integration.Endpoints;

/// <summary>Everyone chooses, per workspace, what its boards show them.</summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class UserWorkspaceSettingsTests(PostgresIntegrationFixture fixture)
{
    private static readonly UserWorkspaceSettingsDto Defaults = new(
        ShowItemCount: true, ShowBoardDescriptions: true, StripedBoards: true, ShowBoardTableSwitch: false);

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task UntilSomethingIsChanged_TheDefaultsApply_AndNothingIsStored()
    {
        using var owner = fixture.CreateClientForUser($"user_view_owner_{Guid.NewGuid():N}");
        var workspaceId = await CreateWorkspaceAsync(owner, WorkspacePublicity.Private);

        Assert.Equal(Defaults, await GetAsync(owner, workspaceId));
        Assert.Equal(0, await CountRowsAsync(workspaceId));
    }

    [Fact]
    public async Task AChange_KeepsTheOtherSettings_AndTheUsersOtherWorkspaces()
    {
        using var owner = fixture.CreateClientForUser($"user_view_owner_{Guid.NewGuid():N}");
        var workspaceId = await CreateWorkspaceAsync(owner, WorkspacePublicity.Private);
        var otherId = await CreateWorkspaceAsync(owner, WorkspacePublicity.Shared);

        // The first creates the row, the second updates it.
        Assert.Equal(
            Defaults with { StripedBoards = false },
            await PatchAsync(owner, workspaceId, new { stripedBoards = false }));
        var expected = Defaults with { StripedBoards = false, ShowBoardTableSwitch = true };
        Assert.Equal(expected, await PatchAsync(owner, workspaceId, new { showBoardTableSwitch = true }));

        Assert.Equal(expected, await GetAsync(owner, workspaceId));
        Assert.Equal(Defaults, await GetAsync(owner, otherId));
        // A new workspace doesn't take over the choices either.
        var newId = await CreateWorkspaceAsync(owner, WorkspacePublicity.Private);
        Assert.Equal(Defaults, await GetAsync(owner, newId));
    }

    [Fact]
    public async Task AReader_ChangesTheirOwnSettings_AndNoOneElses()
    {
        using var owner = fixture.CreateClientForUser($"user_view_owner_{Guid.NewGuid():N}");
        var workspaceId = await CreateWorkspaceAsync(owner, WorkspacePublicity.Shared);
        var readerId = TestUsers.Id($"user_view_reader_{Guid.NewGuid():N}");
        using var reader = fixture.CreateClientForUser(readerId);
        await fixture.AddCollaboratorAsync(owner, workspaceId, readerId, WorkspacePermission.Read, Ct);

        await PatchAsync(reader, workspaceId, new { showItemCount = false, showBoardDescriptions = false });

        Assert.Equal(
            Defaults with { ShowItemCount = false, ShowBoardDescriptions = false },
            await GetAsync(reader, workspaceId));
        Assert.Equal(Defaults, await GetAsync(owner, workspaceId));
    }

    [Fact]
    public async Task ChangesAtTheSameMoment_AreAllKept()
    {
        using var owner = fixture.CreateClientForUser($"user_view_owner_{Guid.NewGuid():N}");
        var workspaceId = await CreateWorkspaceAsync(owner, WorkspacePublicity.Private);

        await Task.WhenAll(
            PatchAsync(owner, workspaceId, new { showItemCount = false }),
            PatchAsync(owner, workspaceId, new { showBoardDescriptions = false }),
            PatchAsync(owner, workspaceId, new { stripedBoards = false }),
            PatchAsync(owner, workspaceId, new { showBoardTableSwitch = true }));

        Assert.Equal(new UserWorkspaceSettingsDto(false, false, false, true), await GetAsync(owner, workspaceId));
        Assert.Equal(1, await CountRowsAsync(workspaceId));
    }

    [Fact]
    public async Task Strangers_UnknownWorkspaces_AndEmptyChanges_AreRefused()
    {
        using var owner = fixture.CreateClientForUser($"user_view_owner_{Guid.NewGuid():N}");
        using var stranger = fixture.CreateClientForUser($"user_view_stranger_{Guid.NewGuid():N}");
        var workspaceId = await CreateWorkspaceAsync(owner, WorkspacePublicity.Shared);
        var change = new { stripedBoards = false };

        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync(Url(workspaceId), Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.PatchAsJsonAsync(Url(workspaceId), change, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await owner.GetAsync(Url(Guid.NewGuid()), Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PatchAsJsonAsync(Url(workspaceId), new { }, Ct)).StatusCode);
        Assert.Equal(0, await CountRowsAsync(workspaceId));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task AMemberWhoLeavesOrIsRemoved_StartsWithTheDefaultsWhenTheyJoinAgain(bool leaves)
    {
        using var owner = fixture.CreateClientForUser($"user_view_owner_{Guid.NewGuid():N}");
        var workspaceId = await CreateWorkspaceAsync(owner, WorkspacePublicity.Shared);
        await PatchAsync(owner, workspaceId, new { showItemCount = false });
        var memberId = TestUsers.Id($"user_view_member_{Guid.NewGuid():N}");
        using var member = fixture.CreateClientForUser(memberId);
        await fixture.AddCollaboratorAsync(owner, workspaceId, memberId, ct: Ct);
        await PatchAsync(member, workspaceId, new { stripedBoards = false });

        var departed = leaves
            ? await member.DeleteAsync($"/api/workspaceaccess/me?workspaceId={workspaceId}", Ct)
            : await owner.DeleteAsync($"/api/workspaceaccess?workspaceId={workspaceId}&userId={memberId}", Ct);

        Assert.Equal(HttpStatusCode.NoContent, departed.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await member.GetAsync(Url(workspaceId), Ct)).StatusCode);
        // The owner's row stays.
        Assert.Equal(1, await CountRowsAsync(workspaceId));
        await fixture.AddCollaboratorAsync(owner, workspaceId, memberId, ct: Ct);
        Assert.Equal(Defaults, await GetAsync(member, workspaceId));
    }

    [Fact]
    public async Task AChange_WhileTheMemberIsRemoved_SavesNothing()
    {
        using var owner = fixture.CreateClientForUser($"user_view_owner_{Guid.NewGuid():N}");
        var workspaceId = await CreateWorkspaceAsync(owner, WorkspacePublicity.Shared);
        var memberId = TestUsers.Id($"user_view_member_{Guid.NewGuid():N}");
        using var member = fixture.CreateClientForUser(memberId);
        await fixture.AddCollaboratorAsync(owner, workspaceId, memberId, ct: Ct);
        await using var removal = await fixture.HoldTransactionAsync(
            """DELETE FROM "WorkspaceAccesses" WHERE "WorkspaceId" = $1 AND "UserId" = $2""", workspaceId, memberId);

        var change = member.PatchAsJsonAsync(Url(workspaceId), new { stripedBoards = false }, Ct);
        await removal.WaitUntilItBlocksAsync(change);
        await removal.CommitAsync();

        Assert.Equal(HttpStatusCode.NotFound, (await change).StatusCode);
        Assert.Equal(0, await CountRowsAsync(workspaceId));
    }

    [Fact]
    public async Task DeletingTheAccountOrTheWorkspace_DeletesTheSettings()
    {
        using var owner = fixture.CreateClientForUser($"user_view_owner_{Guid.NewGuid():N}");
        var workspaceId = await CreateWorkspaceAsync(owner, WorkspacePublicity.Shared);
        await PatchAsync(owner, workspaceId, new { stripedBoards = false });
        var memberId = TestUsers.Id($"user_view_member_{Guid.NewGuid():N}");
        using var member = fixture.CreateClientForUser(memberId);
        await fixture.AddCollaboratorAsync(owner, workspaceId, memberId, ct: Ct);
        await PatchAsync(member, workspaceId, new { stripedBoards = false });
        Assert.Equal(2, await CountRowsAsync(workspaceId));

        Assert.Equal(HttpStatusCode.NoContent, (await member.DeleteAsync("/api/user/me", Ct)).StatusCode);
        Assert.Equal(1, await CountRowsAsync(workspaceId));

        // The last workspace can't be deleted.
        await CreateWorkspaceAsync(owner, WorkspacePublicity.Private);
        (await owner.DeleteAsync($"/api/workspace/{workspaceId}", Ct)).EnsureSuccessStatusCode();
        Assert.Equal(0, await CountRowsAsync(workspaceId));
    }

    private static string Url(Guid workspaceId) => $"/api/userworkspacesettings/{workspaceId}";

    private static async Task<UserWorkspaceSettingsDto> GetAsync(HttpClient client, Guid workspaceId) =>
        (await client.GetFromJsonAsync<UserWorkspaceSettingsDto>(Url(workspaceId), Ct))!;

    private static async Task<UserWorkspaceSettingsDto> PatchAsync(HttpClient client, Guid workspaceId, object change)
    {
        var response = await client.PatchAsJsonAsync(Url(workspaceId), change, Ct);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<UserWorkspaceSettingsDto>(Ct))!;
    }

    private static async Task<Guid> CreateWorkspaceAsync(HttpClient owner, WorkspacePublicity publicity)
    {
        var created = await owner.PostAsJsonAsync(
            "/api/workspace", new CreateWorkspaceRequest { Name = $"View {Guid.NewGuid():N}"[..20], Publicity = publicity }, Ct);
        created.EnsureSuccessStatusCode();
        return (await created.Content.ReadFromJsonAsync<WorkspaceDto>(Ct))!.Id;
    }

    private async Task<int> CountRowsAsync(Guid workspaceId)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();
        return await context.UserWorkspaceSettings.CountAsync(s => s.WorkspaceId == workspaceId, Ct);
    }
}
