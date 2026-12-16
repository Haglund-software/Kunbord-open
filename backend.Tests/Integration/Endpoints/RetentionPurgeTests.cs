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

/// <summary>
/// The notification and invite retention purges (<see cref="NotificationPurge"/>, <see cref="WorkspaceInvitePurge"/>).
/// The log purge is covered in <see cref="WorkspaceLogFlowTests"/>.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class RetentionPurgeTests(PostgresIntegrationFixture fixture)
{
    [Fact]
    public async Task NotificationPurge_DeletesLongDismissedAndOldRows_KeepsTheRest()
    {
        var ownerId = TestUsers.Id($"user_notif_purge_{Guid.NewGuid():N}");
        var now = DateTime.UtcNow;
        var hiddenCutoff = now.AddDays(-NotificationPurge.HiddenRetentionDays);
        var ageCutoff = now.AddDays(-NotificationPurge.RetentionDays);

        var visible = NewNotification(ownerId, createdAt: ageCutoff.AddHours(1));
        var recentlyHidden = NewNotification(ownerId, createdAt: now.AddDays(-30), hiddenAt: hiddenCutoff.AddHours(1));
        var longHidden = NewNotification(ownerId, createdAt: now.AddDays(-30), hiddenAt: hiddenCutoff.AddHours(-1));
        var tooOldUnread = NewNotification(ownerId, createdAt: ageCutoff.AddHours(-1));

        using (var scope = fixture.Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<DataContext>();
            db.Notifications.AddRange(visible, recentlyHidden, longHidden, tooOldUnread);
            await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        }

        // Batch size 1 makes the function loop. The purge is global, so other tests' rows may be counted too.
        Assert.True(await PurgeAsync("SELECT public.purge_notifications(1) AS \"Value\"") >= 2);

        using var verify = fixture.Factory.Services.CreateScope();
        var remaining = await verify.ServiceProvider.GetRequiredService<DataContext>().Notifications
            .AsNoTracking()
            .Where(n => n.OwnerId == ownerId)
            .Select(n => n.Id)
            .ToListAsync(cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(new[] { visible.Id, recentlyHidden.Id }.Order(), remaining.Order());
    }

    [Fact]
    public async Task InvitePurge_DeletesLinksLongPastExpiration_UsedOrNot()
    {
        var ownerId = TestUsers.Id($"user_invite_purge_{Guid.NewGuid():N}");
        using var client = fixture.CreateClientForUser(ownerId);
        var createResponse = await client.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = $"Invite Purge {Guid.NewGuid():N}"[..32],
        }, cancellationToken: TestContext.Current.CancellationToken);
        createResponse.EnsureSuccessStatusCode();
        var workspace = await createResponse.Content.ReadFromJsonAsync<WorkspaceDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(workspace);

        var now = DateTime.UtcNow;
        var cutoff = now.AddDays(-WorkspaceInvitePurge.RetentionDays);

        var active = NewInvite(ownerId, workspace.Id, expiration: now.AddMinutes(30));
        var recentlyExpired = NewInvite(ownerId, workspace.Id, expiration: cutoff.AddHours(1));
        var longExpired = NewInvite(ownerId, workspace.Id, expiration: cutoff.AddHours(-1));
        var longRedeemed = NewInvite(ownerId, workspace.Id, expiration: cutoff.AddHours(-1), redeemedAt: cutoff.AddHours(-2));

        using (var scope = fixture.Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<DataContext>();
            db.WorkspaceInvites.AddRange(active, recentlyExpired, longExpired, longRedeemed);
            await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        }

        Assert.True(await PurgeAsync("SELECT public.purge_workspace_invites(1) AS \"Value\"") >= 2);

        using var verify = fixture.Factory.Services.CreateScope();
        var remaining = await verify.ServiceProvider.GetRequiredService<DataContext>().WorkspaceInvites
            .AsNoTracking()
            .Where(i => i.WorkspaceId == workspace.Id)
            .Select(i => i.Id)
            .ToListAsync(cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(new[] { active.Id, recentlyExpired.Id }.Order(), remaining.Order());
    }

    private static Notification NewNotification(Guid ownerId, DateTime createdAt, DateTime? hiddenAt = null) => new()
    {
        Id = Guid.NewGuid(),
        OwnerId = ownerId,
        Kind = NotificationKind.PermissionChanged,
        CreatedAt = createdAt,
        ReadAt = hiddenAt,
        HiddenAt = hiddenAt,
    };

    private static WorkspaceInvite NewInvite(
        Guid ownerId, Guid workspaceId, DateTime expiration, DateTime? redeemedAt = null) => new()
        {
            Id = Guid.NewGuid(),
            OwnerId = ownerId,
            WorkspaceId = workspaceId,
            Hash = Guid.NewGuid().ToString("N"),
            Expiration = expiration,
            RedeemedAt = redeemedAt,
        };

    private async Task<long> PurgeAsync(string sql)
    {
        using var scope = fixture.Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<DataContext>();
        return await db.Database.SqlQueryRaw<long>(sql).SingleAsync();
    }
}
