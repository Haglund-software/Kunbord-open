namespace backend.Authorization;

/// <summary>
/// An account's standing on the whole instance, as <see cref="WorkspaceMember"/> is in one workspace. It says nothing
/// about access to workspaces: no instance role opens other people's.
/// </summary>
/// <param name="Role">One of <see cref="InstanceRoles"/>.</param>
/// <param name="AiAllowed">The account's own <see cref="backend.Models.User.CanUseAi"/>.</param>
/// <param name="WorkspacesAllowed">The account's own <see cref="backend.Models.User.CanCreateWorkspaces"/>.</param>
public sealed record InstanceMember(Guid UserId, string Role, bool AiAllowed, bool WorkspacesAllowed)
{
    public bool IsOwner => Role == InstanceRoles.Owner;

    public bool IsAdmin => Role == InstanceRoles.Admin;

    /// <summary>
    /// May see and change what people can do, and turn AI on or off for everyone. Whose permissions is up to
    /// <see cref="InstanceRules.CanChangePermissions"/>.
    /// </summary>
    public bool CanManageUsers => IsOwner || IsAdmin;

    /// <summary>
    /// May ask for AI suggestions while AI is on for the instance (<see cref="backend.Models.InstanceSettings.AiEnabled"/>).
    /// </summary>
    public bool CanUseAi => IsOwner || AiAllowed;

    public bool CanCreateWorkspaces => IsOwner || WorkspacesAllowed;
}
