using backend.Models;

namespace backend.Authorization;

/// <summary>
/// The caller's standing in one workspace. Everyone with an access row is a member, the account owner included.
/// </summary>
/// <param name="Permission">Owner for the account owner (<see cref="WorkspaceRules.EffectivePermission"/>).</param>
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
    /// The account owner may do anything. Other members need a shared workspace, a capability that is not owner-only,
    /// whatever their permission says, and a permission that includes the capability's minimum.
    /// </summary>
    public bool Can(WorkspaceCapability capability)
    {
        if (IsAccountOwner) return true;
        if (capability.MinimumPermission == WorkspacePermission.Owner || !IsShared) return false;
        return Permission.Includes(capability.MinimumPermission);
    }
}
