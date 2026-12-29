namespace backend.Authorization;

/// <summary>
/// Who may change whose role and permissions on the instance. Like <see cref="WorkspaceRules"/>, admins can neither make
/// an admin nor change one, themselves included, and nobody changes the Owner.
/// </summary>
public static class InstanceRules
{
    public static bool CanChangePermissions(InstanceMember caller, InstanceMember target) =>
        caller.Role switch
        {
            InstanceRoles.Owner => !target.IsOwner,
            InstanceRoles.Admin => target.Role == InstanceRoles.Member,
            _ => false,
        };

    public static bool CanChangeRole(InstanceMember caller, InstanceMember target) =>
        caller.IsOwner && !target.IsOwner;

    /// <summary>Handing over ownership is not a role change, so Owner is not among them.</summary>
    public static bool IsAssignableRole(string role) => role is InstanceRoles.Admin or InstanceRoles.Member;
}
