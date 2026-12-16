using System.Net;
using System.Net.Http.Json;
using backend.Data;
using backend.Models;
using backend.Services;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using backend.Features;

namespace backend.Tests.Integration.Endpoints;

[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class NotificationsFlowTests(PostgresIntegrationFixture fixture)
{
    [Fact]
    public async Task Create_ListsForRecipientOnly_SkipsActor_AndReadHideWork()
    {
        var recipient = TestUsers.Id($"user_notif_recipient_{Guid.NewGuid():N}");
        var actor = TestUsers.Id($"user_notif_actor_{Guid.NewGuid():N}");
        var stranger = TestUsers.Id($"user_notif_stranger_{Guid.NewGuid():N}");
        using var recipientClient = fixture.CreateClientForUser(recipient);
        using var actorClient = fixture.CreateClientForUser(actor);
        using var strangerClient = fixture.CreateClientForUser(stranger);

        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var service = scope.ServiceProvider.GetRequiredService<INotificationService>();
            await service.CreateAsync([recipient, actor], NotificationKind.ItemAssigned, actorUserId: actor, data: new NotificationData { ItemName = "Fix bug" }, ct: TestContext.Current.CancellationToken);
            await service.CreateAsync(recipient, NotificationKind.PermissionChanged, actorUserId: actor, ct: TestContext.Current.CancellationToken);
        }

        var list = await recipientClient.GetFromJsonAsync<NotificationListDto>("/api/notifications", cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(2, list!.UnreadCount);
        Assert.Equal(2, list.Items.Count);
        var assigned = Assert.Single(list.Items, n => n.Kind == NotificationKind.ItemAssigned);
        // No workspace to encrypt the name with, so it is dropped rather than stored in plain text.
        Assert.Null(assigned.Data?.ItemName);

        // The actor is never notified about their own action; a stranger sees nothing.
        Assert.Empty((await actorClient.GetFromJsonAsync<NotificationListDto>("/api/notifications", cancellationToken: TestContext.Current.CancellationToken))!.Items);
        Assert.Empty((await strangerClient.GetFromJsonAsync<NotificationListDto>("/api/notifications", cancellationToken: TestContext.Current.CancellationToken))!.Items);

        // Someone else's notification looks like it does not exist.
        Assert.Equal(HttpStatusCode.NotFound, (await strangerClient.PutAsync($"/api/notifications/{assigned.Id}/read", null, TestContext.Current.CancellationToken)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await strangerClient.PutAsync($"/api/notifications/{assigned.Id}/hide", null, TestContext.Current.CancellationToken)).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await recipientClient.PutAsync($"/api/notifications/{assigned.Id}/read", null, TestContext.Current.CancellationToken)).StatusCode);
        // Idempotent.
        Assert.Equal(HttpStatusCode.NoContent, (await recipientClient.PutAsync($"/api/notifications/{assigned.Id}/read", null, TestContext.Current.CancellationToken)).StatusCode);
        Assert.Equal(1, (await recipientClient.GetFromJsonAsync<NotificationListDto>("/api/notifications", cancellationToken: TestContext.Current.CancellationToken))!.UnreadCount);

        // Hiding an unread one removes it from the list and from the unread count.
        var other = list.Items.Single(n => n.Kind == NotificationKind.PermissionChanged);
        Assert.Equal(HttpStatusCode.NoContent, (await recipientClient.PutAsync($"/api/notifications/{other.Id}/hide", null, TestContext.Current.CancellationToken)).StatusCode);
        var afterHide = await recipientClient.GetFromJsonAsync<NotificationListDto>("/api/notifications", cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(0, afterHide!.UnreadCount);
        Assert.Equal(assigned.Id, Assert.Single(afterHide.Items).Id);

        await using var verify = fixture.Factory.Services.CreateAsyncScope();
        var db = verify.ServiceProvider.GetRequiredService<DataContext>();
        var hidden = await db.Notifications.AsNoTracking().SingleAsync(n => n.Id == other.Id, cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(hidden.HiddenAt);
        Assert.NotNull(hidden.ReadAt);
    }

    [Fact]
    public async Task ReadAll_MarksOnlyTheCallersNotifications()
    {
        var me = TestUsers.Id($"user_notif_me_{Guid.NewGuid():N}");
        var other = TestUsers.Id($"user_notif_other_{Guid.NewGuid():N}");
        using var meClient = fixture.CreateClientForUser(me);
        using var otherClient = fixture.CreateClientForUser(other);

        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var service = scope.ServiceProvider.GetRequiredService<INotificationService>();
            await service.CreateAsync([me, other], NotificationKind.WorkspaceLoggingEnabled, ct: TestContext.Current.CancellationToken);
        }

        Assert.Equal(HttpStatusCode.NoContent, (await meClient.PutAsync("/api/notifications/read-all", null, TestContext.Current.CancellationToken)).StatusCode);

        Assert.Equal(0, (await meClient.GetFromJsonAsync<NotificationListDto>("/api/notifications", cancellationToken: TestContext.Current.CancellationToken))!.UnreadCount);
        Assert.Equal(1, (await otherClient.GetFromJsonAsync<NotificationListDto>("/api/notifications", cancellationToken: TestContext.Current.CancellationToken))!.UnreadCount);
    }
}
