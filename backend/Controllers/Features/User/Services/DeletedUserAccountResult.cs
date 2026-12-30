namespace backend.Features;

public sealed record WorkspaceMemberRef(Guid WorkspaceId, Guid UserId);

public sealed record WorkspaceBoardRef(Guid WorkspaceId, Guid BoardId);

/// <param name="OwnedWorkspaceIds">Workspaces the deleted user owned; now deleted.</param>
/// <param name="OwnedWorkspaceMembers">Collaborators who had access to those workspaces.</param>
/// <param name="OtherWorkspaceIds">Other owners' workspaces where the user's membership, invites,
/// assignments or archive marks were removed.</param>
/// <param name="AssignedBoards">The boards in those workspaces with items that were assigned to the user.</param>
public sealed record DeletedUserAccountResult(
    IReadOnlyList<Guid> OwnedWorkspaceIds,
    IReadOnlyList<WorkspaceMemberRef> OwnedWorkspaceMembers,
    IReadOnlyList<Guid> OtherWorkspaceIds,
    IReadOnlyList<WorkspaceBoardRef> AssignedBoards);
