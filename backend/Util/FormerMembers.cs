namespace backend.Util;

/// <summary>
/// Someone who left a workspace (or was removed) is shown as a former member, and their user id is never
/// sent: the client gets a null id and an "is former" flag instead. Applied when building responses, so
/// stored rows and cached lists keep the real id.
/// </summary>
public static class FormerMembers
{
    public static bool IsFormer(Guid? userId, IReadOnlySet<Guid> memberIds) =>
        userId is Guid id && !memberIds.Contains(id);

    /// <summary>The id when it belongs to a current member, otherwise null.</summary>
    public static Guid? Visible(Guid? userId, IReadOnlySet<Guid> memberIds) =>
        IsFormer(userId, memberIds) ? null : userId;
}
