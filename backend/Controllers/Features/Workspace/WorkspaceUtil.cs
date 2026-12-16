using backend.Models;

namespace backend.Features;

/// <summary>Mapping helpers shared by the workspace endpoints.</summary>
public static class WorkspaceUtil
{
    /// <summary>
    /// A collaborator access row as the access and invite endpoints return it. The username is not loaded here.
    /// </summary>
    internal static WorkspaceAccessDto ToDto(WorkspaceAccess access) => new()
    {
        UserId = access.UserId,
        WorkspaceId = access.WorkspaceId,
        Permission = access.Permission,
        Username = string.Empty,
    };
}
