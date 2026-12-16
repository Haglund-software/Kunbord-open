using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using backend.Authorization;
using backend.Data;
using backend.Models;
using backend.Services;

namespace backend.Features;

public interface IWorkspaceActivityLog
{
    /// <summary>
    /// Loads the retention setting and the data key for <paramref name="actor"/>'s workspace into this instance.
    /// Call it <b>before</b> a transaction opens, so <see cref="RecordAsync"/> does no reads inside it.
    /// Returns whether logging is on, so callers can skip reading names that only the payload needs.
    /// </summary>
    Task<bool> PrimeAsync(WorkspaceMember actor, CancellationToken ct);

    /// <summary>
    /// Adds a log row to the DbContext; the caller's SaveChangesAsync commits it with the change.
    /// No-op for private workspaces or when retention is 0. Call it inside the transaction, right before
    /// SaveChangesAsync: <see cref="Util.SerializableTransaction"/> clears the change tracker on every attempt.
    /// <paramref name="subjectUserId"/> is the user a Member* entry is about (<see cref="WorkspaceLog.SubjectUserId"/>).
    /// </summary>
    Task RecordAsync(
        WorkspaceMember actor,
        WorkspaceLogAction action,
        WorkspaceLogEntityType entityType,
        Guid? entityId,
        object payload,
        CancellationToken ct,
        Guid? subjectUserId = null);
}

/// <summary>
/// Scoped: the settings and data key are cached on the instance, so a request looks them up once.
/// </summary>
public sealed class WorkspaceActivityLog(
    DataContext context,
    WorkspaceQuery workspaceQuery,
    ICryptoService crypto) : IWorkspaceActivityLog
{
    /// <summary>Bulk payloads keep at most this many names.</summary>
    public const int MaxNames = 20;

    private static readonly JsonSerializerOptions PayloadJson = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        // Enums by name, honoring [JsonStringEnumMemberName] (permissions read "edit", not 1).
        Converters = { new JsonStringEnumConverter() },
    };

    private Guid _workspaceId;
    private bool _primed;
    private bool _enabled;
    private byte[]? _dataKey;

    public async Task<bool> PrimeAsync(WorkspaceMember actor, CancellationToken ct)
    {
        if (_primed && _workspaceId == actor.WorkspaceId)
            return _enabled;

        _workspaceId = actor.WorkspaceId;
        _primed = true;
        _enabled = false;
        _dataKey = null;

        if (!actor.IsShared)
            return false;

        var settings = await workspaceQuery.GetWorkspaceSettingsAsync(actor.WorkspaceId, ct);
        if (settings.LogRetentionDays == 0)
            return false;

        _dataKey = await workspaceQuery.GetWorkspaceDataKeyAsync(actor.WorkspaceId, ct);
        _enabled = _dataKey is not null;
        return _enabled;
    }

    public async Task RecordAsync(
        WorkspaceMember actor,
        WorkspaceLogAction action,
        WorkspaceLogEntityType entityType,
        Guid? entityId,
        object payload,
        CancellationToken ct,
        Guid? subjectUserId = null)
    {
        if (!await PrimeAsync(actor, ct))
            return;

        context.WorkspaceLogs.Add(
            CreateEntry(crypto, _dataKey!, actor, action, entityType, entityId, payload, subjectUserId));
    }

    /// <summary>Builds a log row with its payload encrypted. Does not check whether logging is on.</summary>
    public static WorkspaceLog CreateEntry(
        ICryptoService crypto,
        byte[] dataKey,
        WorkspaceMember actor,
        WorkspaceLogAction action,
        WorkspaceLogEntityType entityType,
        Guid? entityId,
        object payload,
        Guid? subjectUserId = null)
    {
        var json = JsonSerializer.Serialize(payload, payload.GetType(), PayloadJson);
        return new WorkspaceLog
        {
            Id = Guid.CreateVersion7(),
            WorkspaceId = actor.WorkspaceId,
            ActorUserId = actor.UserId,
            SubjectUserId = subjectUserId,
            Action = action,
            EntityType = entityType,
            EntityId = entityId,
            Payload = crypto.Encrypt(json, dataKey),
            CreatedAt = DateTime.UtcNow,
        };
    }

    /// <summary>
    /// Stands in for a deleted account in a logged assignee change. It matches no member, so the log shows
    /// "Former member", as it does for the actor and subject columns that account deletion clears.
    /// </summary>
    public static readonly Guid DeletedAccountUserId = Guid.Empty;

    /// <summary>
    /// The payload JSON with <paramref name="userId"/> replaced by <see cref="DeletedAccountUserId"/> in
    /// <c>changes.assigneeUserId</c>, or null when it isn't there.
    /// </summary>
    public static string? WithoutAssignee(string json, Guid userId)
    {
        if (JsonNode.Parse(json) is not JsonObject root
            || root["changes"] is not JsonObject changes
            || changes["assigneeUserId"] is not JsonArray ids)
            return null;

        var found = false;
        for (var i = 0; i < ids.Count; i++)
        {
            if (ids[i] is JsonValue value && value.TryGetValue<string>(out var text)
                && Guid.TryParse(text, out var id) && id == userId)
            {
                ids[i] = JsonValue.Create(DeletedAccountUserId);
                found = true;
            }
        }
        return found ? root.ToJsonString(PayloadJson) : null;
    }

    /// <summary>The first <see cref="MaxNames"/> names, for bulk payloads.</summary>
    public static List<string> FirstNames(IEnumerable<string> names) => names.Take(MaxNames).ToList();

    /// <summary>A <c>[from, to]</c> pair for a change payload, or null when nothing changed.</summary>
    public static string?[]? Change(string? from, string? to) => from == to ? null : [from, to];

    public static Guid?[]? Change(Guid? from, Guid? to) => from == to ? null : [from, to];
}
