using backend.Authorization;
using backend.Models;

namespace backend.Features;

/// <summary>Mapping helpers shared by the workspace endpoints.</summary>
public static class WorkspaceUtil
{
    /// <summary>
    /// An access row as the access and invite endpoints return it. The username is not loaded here.
    /// </summary>
    internal static WorkspaceAccessDto ToDto(WorkspaceAccess access, Guid ownerId) => new()
    {
        UserId = access.UserId,
        WorkspaceId = access.WorkspaceId,
        Permission = WorkspaceRules.EffectivePermission(access.UserId, ownerId, access.Permission),
        Username = string.Empty,
    };
}
