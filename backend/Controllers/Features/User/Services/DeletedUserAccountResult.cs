namespace backend.Features;

public sealed record WorkspaceMemberRef(Guid WorkspaceId, Guid UserId);

/// <param name="OwnedWorkspaceIds">Workspaces the deleted user owned; now deleted.</param>
/// <param name="OwnedWorkspaceMembers">Collaborators who had access to those workspaces.</param>
/// <param name="OtherWorkspaceIds">Other owners' workspaces where the user's membership, invites,
/// assignments or archive marks were removed.</param>
public sealed record DeletedUserAccountResult(
    IReadOnlyList<Guid> OwnedWorkspaceIds,
    IReadOnlyList<WorkspaceMemberRef> OwnedWorkspaceMembers,
    IReadOnlyList<Guid> OtherWorkspaceIds);
