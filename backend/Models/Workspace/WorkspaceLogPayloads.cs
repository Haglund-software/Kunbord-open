using System.Text.Json.Serialization;

namespace backend.Models;

// Snapshots stored (encrypted) in WorkspaceLog.Payload. Names are kept as they were at the time of the
// action, so an entry still reads correctly after the item or board is renamed or deleted.
// A change is a two-element array [from, to]. Null properties are left out of the JSON.

/// <summary>ItemCreated, ItemArchived, ArchivedItemCreated, BoardCreated, BoardMoved, BoardDeleted, CategoryCreated, CategoryDeleted.</summary>
public sealed record NameLogPayload(string Name, string? BoardName = null);

public sealed record ItemChangesLogPayload(
    string?[]? Name = null,
    string?[]? Priority = null,
    string?[]? CategoryName = null,
    Guid?[]? AssigneeUserId = null,
    string?[]? Board = null,
    bool? DescriptionChanged = null)
{
    [JsonIgnore]
    public bool IsEmpty =>
        Name is null && Priority is null && CategoryName is null && AssigneeUserId is null && Board is null &&
        DescriptionChanged is null;
}

public sealed record ItemUpdatedLogPayload(string Name, ItemChangesLogPayload Changes);

public sealed record ItemMovedLogPayload(string Name, string FromBoard, string ToBoard);

/// <summary>ItemsMoved, ItemsCategoryChanged, ItemsPriorityChanged, ItemsArchived, ArchivedItemsDeleted.</summary>
public sealed record ItemsLogPayload(
    int Count,
    List<string> Names,
    string? ToBoard = null,
    string? CategoryName = null,
    string? Priority = null);

public sealed record ArchivedItemsRestoredLogPayload(
    int Count,
    List<string> Names,
    string ToBoard,
    int CategoriesCleared,
    int AssigneesCleared);

/// <summary>
/// BoardCleared: the items that went to the archive. Older entries, and older BoardDeleted ones with the same payload,
/// are about items that were deleted for good.
/// </summary>
public sealed record BoardClearedLogPayload(string Name, int ItemCount, List<string> Names);

public sealed record NamesLogPayload(List<string> Names);

public sealed record BoardChangesLogPayload(
    string?[]? Name = null,
    bool? DescriptionChanged = null,
    bool? ColorChanged = null)
{
    [JsonIgnore]
    public bool IsEmpty => Name is null && DescriptionChanged is null && ColorChanged is null;
}

public sealed record BoardUpdatedLogPayload(string Name, BoardChangesLogPayload Changes);

public sealed record CategoryChangesLogPayload(string?[]? Name = null, bool? ColorChanged = null)
{
    [JsonIgnore]
    public bool IsEmpty => Name is null && ColorChanged is null;
}

public sealed record CategoryUpdatedLogPayload(string Name, CategoryChangesLogPayload Changes);

public sealed record LogRetentionChangedLogPayload(short FromDays, short ToDays);

/// <summary>
/// MemberAdded, MemberJoined, MemberPermissionChanged, MemberRemoved, MemberLeft. <c>Permission</c> is <c>[from, to]</c>:
/// <c>from</c> is null when the member was added, <c>to</c> is null when they were removed or left. The member's user id
/// is stored in <see cref="WorkspaceLog.SubjectUserId"/>, not here, so deleting their account can erase it.
/// </summary>
public sealed record MemberLogPayload(WorkspacePermission?[] Permission);

/// <summary>InviteCreated, InviteDeleted.</summary>
public sealed record InviteLogPayload(WorkspacePermission DefaultPermission, DateTime Expiration);

public sealed record WorkspaceChangesLogPayload(
    string?[]? Name = null,
    bool? IconChanged = null,
    bool? ColorChanged = null);

/// <summary>
/// WorkspaceUpdated. Publicity changes are not logged: a private workspace never logs, and going private resets
/// the retention to 0, so the log is off on one side of every publicity change.
/// </summary>
public sealed record WorkspaceUpdatedLogPayload(WorkspaceChangesLogPayload Changes);
