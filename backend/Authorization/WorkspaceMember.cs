using backend.Models;

namespace backend.Authorization;

/// <summary>
/// The caller's standing in one workspace. Only the account owner or a user with an access row is a member.
/// </summary>
public sealed record WorkspaceMember(
    Guid UserId,
    Guid WorkspaceId,
    Guid OwnerId,
    WorkspacePublicity Publicity,
    WorkspacePermission Permission)
{
    public bool IsAccountOwner => OwnerId == UserId;

    public bool IsShared => Publicity == WorkspacePublicity.Shared;

    /// <summary>
    /// The account owner may do anything. Other members need a shared workspace, a capability that is not
    /// owner-only, and a permission that includes the capability's minimum.
    /// </summary>
    public bool Can(WorkspaceCapability capability)
    {
        if (IsAccountOwner) return true;
        if (capability.RequiresAccountOwner || !IsShared) return false;
        return Permission.Includes(capability.MinimumPermission);
    }
}
