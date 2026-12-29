using backend.Models;

namespace backend.Authorization;

/// <summary>
/// Domain guardrails for collaborator permissions. Controllers should call these before persisting changes.
/// Capability checks live on <see cref="WorkspaceMember"/>, and publicity rules on
/// <see cref="backend.Features.WorkspacePublicityService"/>.
/// </summary>
public static class WorkspaceRules
{
    /// <summary>
    /// The permission that authorization and API responses use: Owner for whoever owns the workspace, and otherwise what
    /// their access row says.
    /// </summary>
    public static WorkspacePermission EffectivePermission(Guid userId, Guid ownerId, WorkspacePermission stored) =>
        userId == ownerId ? WorkspacePermission.Owner : stored;

    public static bool IsValidCollaboratorPermission(WorkspacePermission permission) =>
        Enum.IsDefined(permission) && permission != WorkspacePermission.Owner;

    /// <summary>
    /// Whether <paramref name="caller"/> may hand out <paramref name="permission"/>. Only the owner hands out
    /// admin; everyone else is limited to levels below admin that their own level includes.
    /// </summary>
    public static bool CanGrantCollaboratorPermission(WorkspacePermission caller, WorkspacePermission permission) =>
        IsValidCollaboratorPermission(permission)
        && caller.Includes(permission)
        && (caller == WorkspacePermission.Owner || permission != WorkspacePermission.Admin);

    /// <summary>
    /// Moving a collaborator from one level to another needs the right to grant both, so admins can neither
    /// make an admin nor change one (themselves included). The caller must refuse the owner first: their row says Admin.
    /// </summary>
    public static bool CanChangeCollaboratorPermission(
        WorkspacePermission caller,
        WorkspacePermission current,
        WorkspacePermission requested) =>
        CanGrantCollaboratorPermission(caller, current) && CanGrantCollaboratorPermission(caller, requested);

    /// <summary>
    /// Whether <paramref name="caller"/> may set the AI token limit of a member at <paramref name="target"/>. Like
    /// changing a permission: the owner may limit anyone but themselves, admins only members below admin (so not
    /// themselves), and nobody limits the owner, whose limit is the pool.
    /// </summary>
    public static bool CanSetAiLimit(WorkspacePermission caller, WorkspacePermission target) =>
        caller.Includes(WorkspacePermission.Admin) && CanGrantCollaboratorPermission(caller, target);
}
