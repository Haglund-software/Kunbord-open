using System.Net.Http.Json;
using backend.Data;
using backend.Jobs;
using backend.Models;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Xunit;
using backend.Features;

namespace backend.Tests.Integration.Endpoints;

/// <summary>
/// The notification and invite purges of <see cref="RetentionPurge"/>, with the default periods and with others. The log
/// purge is covered in <see cref="WorkspaceLogFlowTests"/>, the AI usage purge in <see cref="AiUsageTests"/>.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class RetentionPurgeTests(PostgresIntegrationFixture fixture)
{
    [Theory]
    [InlineData(90, 7)]
    [InlineData(20, 3)]
    [InlineData(20, 0)]
    public async Task NotificationPurge_DeletesLongDismissedAndOldRows_KeepsTheRest(int days, int dismissedDays)
    {
        var ownerId = TestUsers.Id($"user_notif_purge_{Guid.NewGuid():N}");
        var now = DateTime.UtcNow;
        var hiddenCutoff = now.AddDays(-dismissedDays);
        var ageCutoff = now.AddDays(-days);
        var hiddenCreatedAt = hiddenCutoff.AddDays(-1);

        var visible = NewNotification(ownerId, createdAt: ageCutoff.AddHours(1));
        var recentlyHidden = NewNotification(ownerId, createdAt: hiddenCreatedAt, hiddenAt: hiddenCutoff.AddHours(1));
        var longHidden = NewNotification(ownerId, createdAt: hiddenCreatedAt, hiddenAt: hiddenCutoff.AddHours(-1));
        var tooOldUnread = NewNotification(ownerId, createdAt: ageCutoff.AddHours(-1));

        using (var scope = fixture.Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<DataContext>();
            db.Notifications.AddRange(visible, recentlyHidden, longHidden, tooOldUnread);
            await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        }

        // The purge is global, so other tests' rows may be counted too.
        var options = new RetentionOptions { NotificationDays = days, DismissedNotificationDays = dismissedDays };
        Assert.True(await PurgeAsync(options, (purge, ct) => purge.DeleteNotificationsAsync(ct)) >= 2);

        using var verify = fixture.Factory.Services.CreateScope();
        var remaining = await verify.ServiceProvider.GetRequiredService<DataContext>().Notifications
            .AsNoTracking()
            .Where(n => n.OwnerId == ownerId)
            .Select(n => n.Id)
            .ToListAsync(cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(new[] { visible.Id, recentlyHidden.Id }.Order(), remaining.Order());
    }

    [Theory]
    [InlineData(7)]
    [InlineData(30)]
    [InlineData(0)]
    public async Task InvitePurge_DeletesLinksLongPastExpiration_UsedOrNot(int days)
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
        var cutoff = now.AddDays(-days);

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

        var options = new RetentionOptions { InviteDays = days };
        Assert.True(await PurgeAsync(options, (purge, ct) => purge.DeleteInvitesAsync(ct)) >= 2);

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

    private async Task<int> PurgeAsync(
        RetentionOptions options, Func<RetentionPurge, CancellationToken, Task<int>> run)
    {
        using var scope = fixture.Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<DataContext>();
        var purge = new RetentionPurge(db, Options.Create(options), NullLogger<RetentionPurge>.Instance);
        return await run(purge, TestContext.Current.CancellationToken);
    }
}
