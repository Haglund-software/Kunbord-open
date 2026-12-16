using System.Text.Json.Serialization;
using backend.Data;
using backend.Models;
using backend.Services;
using backend.SignalR;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using backend.Controllers;

namespace backend.Features;

[ApiController]
[Route("api/Notifications")]
[Produces("application/json")]
public class NotificationsEndpoints(
    DataContext context,
    WorkspaceQuery workspaceQuery,
    ICryptoService crypto,
    IWorkspaceRealtimeNotifier realtime) : KunbordController
{
    /// <summary>The bell shows at most this many of the newest visible notifications.</summary>
    public const int PageSize = 50;

    // GET /api/notifications
    // Newest first, hidden ones excluded. UnreadCount counts every visible unread row, not only the page.
    [HttpGet]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<NotificationListDto>> GetNotifications(CancellationToken ct = default)
    {
        if (CurrentUserId is not Guid userId) return Unauthorized();

        var visible = context.Notifications
            .AsNoTracking()
            .Where(n => n.OwnerId == userId && n.HiddenAt == null);

        var rows = await visible
            .OrderByDescending(n => n.CreatedAt)
            .ThenByDescending(n => n.Id)
            .Take(PageSize)
            .ToListAsync(ct);

        var unreadCount = await visible.CountAsync(n => n.ReadAt == null, ct);

        // Names are stored encrypted per workspace; a deleted workspace has no data key and its names read as null.
        var dataKeys = new Dictionary<Guid, byte[]?>();
        foreach (var workspaceId in rows.Select(n => n.Data?.WorkspaceId).OfType<Guid>().Distinct())
            dataKeys[workspaceId] = await workspaceQuery.GetWorkspaceDataKeyAsync(workspaceId, ct);

        // An actor who no longer shares a workspace with the reader (they left or were removed) is withheld,
        // like on the user info endpoint; the bell then says "Someone".
        var visibleActors = new HashSet<Guid>();
        foreach (var actorId in rows.Select(n => n.ActorUserId).OfType<Guid>().Distinct())
        {
            if (await workspaceQuery.CanViewUserInfoAsync(userId, actorId, ct))
                visibleActors.Add(actorId);
        }

        var items = rows.Select(n =>
        {
            var dto = NotificationDto.From(n);
            if (dto.ActorUserId is Guid actor && !visibleActors.Contains(actor))
                dto.ActorUserId = null;
            if (n.Data is not null)
            {
                var dataKey = n.Data.WorkspaceId is Guid id ? dataKeys[id] : null;
                dto.Data = NotificationDataCrypto.Decrypt(n.Data, dataKey, crypto);
            }
            return dto;
        }).ToList();

        return Ok(new NotificationListDto { UnreadCount = unreadCount, Items = items });
    }

    // PUT /api/notifications/{id}/read
    // Idempotent. The notification must belong to the current user.
    // Deleting old rows is not done here: the Railway cron job purges them in a batch.
    [HttpPut("{id:guid}/read")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public Task<IActionResult> MarkRead(Guid id, CancellationToken ct = default) =>
        UpdateOneAsync(id, hide: false, ct);

    // PUT /api/notifications/{id}/hide
    // Dismisses it from the bell. Also marks it read, so it cannot linger in the unread count.
    [HttpPut("{id:guid}/hide")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public Task<IActionResult> Hide(Guid id, CancellationToken ct = default) =>
        UpdateOneAsync(id, hide: true, ct);

    // PUT /api/notifications/read-all
    [HttpPut("read-all")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> MarkAllRead(CancellationToken ct = default)
    {
        if (CurrentUserId is not Guid userId) return Unauthorized();

        var now = DateTime.UtcNow;
        var changed = await context.Notifications
            .Where(n => n.OwnerId == userId && n.ReadAt == null && n.HiddenAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(n => n.ReadAt, now), ct);

        if (changed > 0)
            await realtime.NotifyNotificationsChangedAsync([userId], SignalRConnectionIdToExclude);
        return NoContent();
    }

    private async Task<IActionResult> UpdateOneAsync(Guid id, bool hide, CancellationToken ct)
    {
        if (CurrentUserId is not Guid userId) return Unauthorized();

        var now = DateTime.UtcNow;

        var mine = context.Notifications.Where(n => n.Id == id && n.OwnerId == userId);
        var changed = hide
            ? await mine
                .Where(n => n.HiddenAt == null)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(n => n.HiddenAt, now)
                    .SetProperty(n => n.ReadAt, n => n.ReadAt ?? now), ct)
            : await mine
                .Where(n => n.ReadAt == null)
                .ExecuteUpdateAsync(s => s.SetProperty(n => n.ReadAt, now), ct);

        if (changed > 0)
        {
            // Other tabs and devices of the caller refetch; the caller already updated optimistically.
            await realtime.NotifyNotificationsChangedAsync([userId], SignalRConnectionIdToExclude);
            return NoContent();
        }

        // Nothing changed: either already in that state (fine, idempotent) or not the caller's row.
        return await mine.AnyAsync(ct) ? NoContent() : NotFound();
    }
}

public class NotificationListDto
{
    public int UnreadCount { get; set; }
    public List<NotificationDto> Items { get; set; } = [];
}

public class NotificationDto
{
    public Guid Id { get; set; }

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public NotificationKind Kind { get; set; }

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public NotificationCategory Category { get; set; }

    public Guid? ActorUserId { get; set; }
    public Guid? EntityId { get; set; }

    /// <summary>The snapshot stored with the notification, or null.</summary>
    public NotificationData? Data { get; set; }

    public bool IsRead { get; set; }
    public DateTime CreatedAt { get; set; }

    public static NotificationDto From(Notification n) => new()
    {
        Id = n.Id,
        Kind = n.Kind,
        Category = n.Category,
        ActorUserId = n.ActorUserId,
        EntityId = n.EntityId,
        Data = n.Data,
        IsRead = n.ReadAt != null,
        CreatedAt = n.CreatedAt,
    };
}
