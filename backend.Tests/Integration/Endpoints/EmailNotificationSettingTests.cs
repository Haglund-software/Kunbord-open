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

/// <summary>Each member chooses, per workspace, how often they are emailed about new notifications.</summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class EmailNotificationSettingTests(PostgresIntegrationFixture fixture)
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task AReader_SetsTheirOwnInterval_AndNoOneElses()
    {
        using var owner = fixture.CreateClientForUser($"user_email_owner_{Guid.NewGuid():N}");
        var workspaceId = await CreateWorkspaceAsync(owner, WorkspacePublicity.Shared);
        var memberId = TestUsers.Id($"user_email_member_{Guid.NewGuid():N}");
        using var member = fixture.CreateClientForUser(memberId);
        await fixture.AddCollaboratorAsync(owner, workspaceId, memberId, ct: Ct);
        Assert.Equal(EmailNotificationInterval.Off, await GetIntervalAsync(member, workspaceId));

        var response = await PatchAsync(member, workspaceId, "sixHours");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("\"sixHours\"", await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal(EmailNotificationInterval.SixHours, await GetIntervalAsync(member, workspaceId));
        Assert.Equal(EmailNotificationInterval.Off, await GetIntervalAsync(owner, workspaceId));
    }

    [Fact]
    public async Task TurningEmailsOn_StartsTheClock_AndOnlyTurningThemOffResetsIt()
    {
        using var owner = fixture.CreateClientForUser($"user_email_owner_{Guid.NewGuid():N}");
        var workspaceId = await CreateWorkspaceAsync(owner, WorkspacePublicity.Shared);

        (await PatchAsync(owner, workspaceId, "daily")).EnsureSuccessStatusCode();
        var started = await LastEmailAtAsync(workspaceId);
        Assert.NotNull(started);

        (await PatchAsync(owner, workspaceId, "weekly")).EnsureSuccessStatusCode();
        Assert.Equal(started, await LastEmailAtAsync(workspaceId));

        (await PatchAsync(owner, workspaceId, "off")).EnsureSuccessStatusCode();
        Assert.Null(await LastEmailAtAsync(workspaceId));
    }

    [Fact]
    public async Task InvalidIntervals_PrivateWorkspaces_AndStrangers_AreRefused()
    {
        using var owner = fixture.CreateClientForUser($"user_email_owner_{Guid.NewGuid():N}");
        using var stranger = fixture.CreateClientForUser($"user_email_stranger_{Guid.NewGuid():N}");
        var shared = await CreateWorkspaceAsync(owner, WorkspacePublicity.Shared);
        var personal = await CreateWorkspaceAsync(owner, WorkspacePublicity.Private);

        Assert.Equal(HttpStatusCode.BadRequest, (await PatchAsync(owner, shared, null)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await PatchAsync(owner, shared, "sometimes")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await PatchAsync(owner, shared, 5)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await PatchAsync(owner, personal, "daily")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await PatchAsync(stranger, shared, "daily")).StatusCode);
    }

    [Fact]
    public async Task TheList_HasEachSharedWorkspace_WithItsNameAndItsOwnInterval()
    {
        using var owner = fixture.CreateClientForUser($"user_email_owner_{Guid.NewGuid():N}");
        using var stranger = fixture.CreateClientForUser($"user_email_stranger_{Guid.NewGuid():N}");
        var first = await CreateWorkspaceAsync(owner, WorkspacePublicity.Shared, "First");
        var second = await CreateWorkspaceAsync(owner, WorkspacePublicity.Shared, "Second");
        await CreateWorkspaceAsync(owner, WorkspacePublicity.Private, "Personal");

        (await PatchAsync(owner, second, "weekly")).EnsureSuccessStatusCode();

        Assert.Equal(
            [
                new WorkspaceEmailNotificationsDto(first, "First", EmailNotificationInterval.Off),
                new WorkspaceEmailNotificationsDto(second, "Second", EmailNotificationInterval.Weekly),
            ],
            await GetListAsync(owner));
        Assert.Empty(await GetListAsync(stranger));
    }

    [Fact]
    public async Task AnOwnerWithoutAnAccessRow_IsListedAsOff_AndCanTurnEmailsOn()
    {
        using var owner = fixture.CreateClientForUser($"user_email_owner_{Guid.NewGuid():N}");
        var workspaceId = await CreateWorkspaceAsync(owner, WorkspacePublicity.Shared);
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var context = scope.ServiceProvider.GetRequiredService<DataContext>();
            await context.WorkspaceAccesses.Where(wa => wa.WorkspaceId == workspaceId).ExecuteDeleteAsync(Ct);
        }

        Assert.Equal(EmailNotificationInterval.Off, await GetIntervalAsync(owner, workspaceId));

        (await PatchAsync(owner, workspaceId, "daily")).EnsureSuccessStatusCode();
        Assert.Equal(EmailNotificationInterval.Daily, await GetIntervalAsync(owner, workspaceId));
    }

    private const string Url = "/api/workspaceaccess/me/email-notifications";

    private static Task<HttpResponseMessage> PatchAsync(HttpClient client, Guid workspaceId, object? interval) =>
        client.PatchAsJsonAsync($"{Url}?workspaceId={workspaceId}", new { interval }, Ct);

    private static async Task<List<WorkspaceEmailNotificationsDto>> GetListAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<List<WorkspaceEmailNotificationsDto>>(Url, Ct))!;

    private static async Task<EmailNotificationInterval> GetIntervalAsync(HttpClient client, Guid workspaceId) =>
        Assert.Single(await GetListAsync(client), w => w.WorkspaceId == workspaceId).Interval;

    private static async Task<Guid> CreateWorkspaceAsync(
        HttpClient owner, WorkspacePublicity publicity, string? name = null)
    {
        var created = await owner.PostAsJsonAsync(
            "/api/workspace",
            new CreateWorkspaceRequest { Name = name ?? $"Email {publicity}", Publicity = publicity }, Ct);
        created.EnsureSuccessStatusCode();
        return (await created.Content.ReadFromJsonAsync<WorkspaceDto>(Ct))!.Id;
    }

    /// <summary>For a workspace whose only member is its owner.</summary>
    private async Task<DateTime?> LastEmailAtAsync(Guid workspaceId)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();
        return await context.WorkspaceAccesses
            .Where(wa => wa.WorkspaceId == workspaceId)
            .Select(wa => wa.LastNotificationEmailAt)
            .SingleAsync(Ct);
    }
}
