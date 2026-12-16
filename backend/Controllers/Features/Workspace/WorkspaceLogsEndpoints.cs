using System.Buffers.Text;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using backend.Authorization;
using backend.Data;
using backend.Models;
using backend.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using backend.Controllers;

namespace backend.Features;

/// <summary>
/// Reads a shared workspace's activity log. Nothing is cached: logs are read rarely and change constantly.
/// </summary>
[ApiController]
[Route("api/WorkspaceLogs")]
[Produces("application/json")]
public class WorkspaceLogsEndpoints : WorkspaceScopedController
{
    private const int DefaultLimit = 50;
    private const int MaxLimit = 100;

    private readonly DataContext _context;
    private readonly WorkspaceQuery _workspaceQuery;
    private readonly ICryptoService _crypto;

    public WorkspaceLogsEndpoints(
        DataContext context,
        WorkspaceQuery workspaceQuery,
        ICryptoService crypto,
        IWorkspaceAuthorizer workspaceAuthorizer)
        : base(workspaceAuthorizer)
    {
        _context = context;
        _workspaceQuery = workspaceQuery;
        _crypto = crypto;
    }

    /// <summary>
    /// One page of log entries, newest first. Pass the previous page's <c>nextCursor</c> as <c>before</c>.
    /// Entries older than the retention window are never returned, even before the purge removes them.
    /// </summary>
    [HttpGet]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<WorkspaceLogsPageDto>> GetLogs(
        [FromQuery] Guid workspaceId,
        [FromQuery] string? before = null,
        [FromQuery] int limit = DefaultLimit,
        CancellationToken ct = default)
    {
        if (workspaceId == Guid.Empty)
            return BadRequest(new { error = "WorkspaceId is required." });

        (DateTime At, Guid Id)? cursor = null;
        if (!string.IsNullOrEmpty(before))
        {
            cursor = DecodeCursor(before);
            if (cursor is null)
                return BadRequest(new { error = "Invalid cursor." });
        }

        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.ViewLogs, ct);
        if (!auth.Succeeded) return Reject(auth);

        var settings = await _workspaceQuery.GetWorkspaceSettingsAsync(workspaceId, ct);
        if (!auth.Member.IsShared || settings.LogRetentionDays == 0)
            return Ok(new WorkspaceLogsPageDto());

        var dataKey = await _workspaceQuery.GetWorkspaceDataKeyAsync(workspaceId, ct);
        if (dataKey is null)
            return NotFound(new { error = "Workspace not found." });

        limit = Math.Clamp(limit, 1, MaxLimit);
        var cutoff = DateTime.UtcNow.AddDays(-settings.LogRetentionDays);

        var query = _context.WorkspaceLogs
            .AsNoTracking()
            .Where(l => l.WorkspaceId == workspaceId && l.CreatedAt >= cutoff);

        if (cursor is (DateTime cursorAt, Guid cursorId))
            query = query.Where(l =>
                EF.Functions.LessThan(ValueTuple.Create(l.CreatedAt, l.Id), ValueTuple.Create(cursorAt, cursorId)));

        var rows = await query
            .OrderByDescending(l => l.CreatedAt)
            .ThenByDescending(l => l.Id)
            .Take(limit + 1)
            .ToListAsync(ct);

        var hasMore = rows.Count > limit;
        if (hasMore) rows.RemoveAt(rows.Count - 1);

        var payloads = rows.Select(r => DecryptPayload(r.Payload, dataKey)).ToList();

        var names = await CurrentMemberNamesAsync(
            workspaceId,
            auth.Member.OwnerId,
            rows.SelectMany(r => new[] { r.ActorUserId, r.SubjectUserId })
                .Concat(payloads.SelectMany(p => AssigneeChange(p) ?? [])),
            ct);

        var items = rows.Select((r, index) => new WorkspaceLogEntryDto
        {
            Id = r.Id,
            Action = r.Action,
            EntityType = r.EntityType,
            EntityId = r.EntityId,
            // Like a removed assignee: someone who left the workspace (or deleted their account) shows as
            // "Former member" (null name), and their id is withheld so rows can't be matched to them.
            Actor = Person(r.ActorUserId, names),
            Subject = IsMemberAction(r.Action) ? Person(r.SubjectUserId, names) : null,
            Payload = WithAssigneePeople(payloads[index], names),
            CreatedAt = r.CreatedAt,
        }).ToList();

        return Ok(new WorkspaceLogsPageDto
        {
            Items = items,
            NextCursor = hasMore ? EncodeCursor(rows[^1].CreatedAt, rows[^1].Id) : null,
        });
    }

    /// <summary>
    /// Display names for those of <paramref name="userIds"/> who are members of the workspace <b>now</b>: the
    /// account owner and users with an access row. Removed members are left out, the same way an assignee who
    /// left shows as "Former collaborator"; if they rejoin, their name comes back.
    /// </summary>
    private async Task<Dictionary<Guid, string?>> CurrentMemberNamesAsync(
        Guid workspaceId, Guid ownerId, IEnumerable<Guid?> userIds, CancellationToken ct)
    {
        var ids = userIds.OfType<Guid>().Distinct().ToList();
        if (ids.Count == 0) return [];

        var memberIds = await _context.WorkspaceAccesses
            .AsNoTracking()
            .Where(wa => wa.WorkspaceId == workspaceId && ids.Contains(wa.UserId))
            .Select(wa => wa.UserId)
            .ToListAsync(ct);
        // The owner may have no access row (a workspace that was never shared before).
        if (ids.Contains(ownerId) && !memberIds.Contains(ownerId)) memberIds.Add(ownerId);

        // Every current member is a key; the name is null when their account is missing.
        var names = memberIds.ToDictionary(id => id, _ => (string?)null);
        var profiles = await _context.Users
            .AsNoTracking()
            .Where(u => memberIds.Contains(u.Id))
            .Select(u => new { u.Id, u.DisplayName, u.DataKey })
            .ToListAsync(ct);
        foreach (var profile in profiles)
            names[profile.Id] = UserProfileCrypto.DecryptDisplayName(profile.DisplayName, profile.DataKey, _crypto);
        return names;
    }

    /// <summary>
    /// Both fields null means the person is no longer a member (or deleted their account); the client shows
    /// "Former member".
    /// </summary>
    private static WorkspaceLogPersonDto Person(Guid? userId, Dictionary<Guid, string?> names) =>
        userId is Guid id && names.TryGetValue(id, out var name)
            ? new WorkspaceLogPersonDto { UserId = userId, DisplayName = name }
            : new WorkspaceLogPersonDto();

    private static bool IsMemberAction(WorkspaceLogAction action) => action is
        WorkspaceLogAction.MemberAdded or WorkspaceLogAction.MemberJoined or
        WorkspaceLogAction.MemberPermissionChanged or WorkspaceLogAction.MemberRemoved or
        WorkspaceLogAction.MemberLeft;

    /// <summary>ItemUpdated's stored <c>changes.assigneeUserId</c> as [from, to], or null.</summary>
    private static Guid?[]? AssigneeChange(JsonElement payload) =>
        payload.ValueKind == JsonValueKind.Object
        && payload.TryGetProperty("changes", out var changes)
        && changes.ValueKind == JsonValueKind.Object
        && changes.TryGetProperty("assigneeUserId", out var ids)
        && ids.ValueKind == JsonValueKind.Array
            ? ids.EnumerateArray()
                .Select(id => id.ValueKind == JsonValueKind.String && id.TryGetGuid(out var guid) ? guid : (Guid?)null)
                .ToArray()
            : null;

    /// <summary>
    /// The stored payload keeps assignee ids. The response swaps them for <c>changes.assignee</c>: [from, to],
    /// each null (unassigned) or a person built like <see cref="Person"/>, so a former member's id is never sent.
    /// </summary>
    private static JsonElement WithAssigneePeople(JsonElement payload, Dictionary<Guid, string?> names)
    {
        var change = AssigneeChange(payload);
        if (change is null) return payload;

        var node = JsonNode.Parse(payload.GetRawText())!.AsObject();
        var changes = node["changes"]!.AsObject();
        changes.Remove("assigneeUserId");
        changes["assignee"] = JsonSerializer.SerializeToNode(
            change.Select(id => id is null ? null : Person(id, names)).ToArray(),
            JsonSerializerOptions.Web);
        return JsonSerializer.SerializeToElement(node);
    }

    private JsonElement DecryptPayload(string payload, byte[] dataKey)
    {
        using var doc = JsonDocument.Parse(_crypto.Decrypt(payload, dataKey));
        return doc.RootElement.Clone();
    }

    /// <summary>
    /// Builds the <c>nextCursor</c> from the last row of a page: its CreatedAt and Id. CreatedAt alone is not
    /// unique (two rows can share a timestamp), so the Id breaks ties, matching the ORDER BY CreatedAt, Id.
    /// The text "{ticks}:{guid}" is base64url-encoded (no padding) so the client treats it as an opaque token
    /// and it is safe in a query string.
    /// </summary>
    private static string EncodeCursor(DateTime at, Guid id) =>
        Base64Url.EncodeToString(Encoding.UTF8.GetBytes($"{at.Ticks}:{id}"));

    /// <summary>
    /// Reverses <see cref="EncodeCursor"/>. The cursor comes from the client, so anything malformed returns
    /// null (the caller answers 400) instead of throwing.
    /// </summary>
    private static (DateTime At, Guid Id)? DecodeCursor(string cursor)
    {
        try
        {
            // Back to the "{ticks}:{guid}" text. A Guid's "D" format has no ':', so splitting on ':' gives
            // exactly two parts for a cursor this endpoint issued.
            var parts = Encoding.UTF8.GetString(Base64Url.DecodeFromChars(cursor)).Split(':');

            // Ticks are 100 ns units since 0001-01-01. Encoded rows came from timestamptz, which Npgsql reads
            // as UTC, so mark the value UTC; Npgsql rejects a non-UTC DateTime for a timestamptz parameter.
            if (parts.Length == 2 && long.TryParse(parts[0], out var ticks) && Guid.TryParse(parts[1], out var id))
                return (new DateTime(ticks, DateTimeKind.Utc), id);
        }
        catch (FormatException)
        {
            // Not valid base64url.
        }
        catch (ArgumentOutOfRangeException)
        {
            // Ticks outside DateTime's range.
        }

        return null;
    }
}

public class WorkspaceLogsPageDto
{
    public List<WorkspaceLogEntryDto> Items { get; set; } = [];
    public string? NextCursor { get; set; }
}

public class WorkspaceLogEntryDto
{
    public Guid Id { get; set; }

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public WorkspaceLogAction Action { get; set; }

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public WorkspaceLogEntityType EntityType { get; set; }

    public Guid? EntityId { get; set; }
    public WorkspaceLogPersonDto Actor { get; set; } = new();

    /// <summary>The member a Member* entry is about; null for other actions.</summary>
    public WorkspaceLogPersonDto? Subject { get; set; }

    public JsonElement Payload { get; set; }
    public DateTime CreatedAt { get; set; }
}

/// <summary>Both null when the person is no longer a member or has deleted their account.</summary>
public class WorkspaceLogPersonDto
{
    public Guid? UserId { get; set; }
    public string? DisplayName { get; set; }
}
