using backend.Models;

namespace backend.Authorization;

public static class WorkspacePermissionExtensions
{
    /// <summary>
    /// Lower rank means more access. Undefined values rank below <see cref="WorkspacePermission.Read"/>.
    /// </summary>
    public static int Rank(this WorkspacePermission permission) =>
        permission switch
        {
            WorkspacePermission.Owner => 0,
            WorkspacePermission.Admin => 1,
            WorkspacePermission.Delete => 2,
            WorkspacePermission.Edit => 3,
            WorkspacePermission.Read => 4,
            _ => int.MaxValue,
        };

    public static bool Includes(this WorkspacePermission permission, WorkspacePermission minimum) =>
        minimum.Rank() != int.MaxValue && permission.Rank() <= minimum.Rank();
}
