using backend.Models;

namespace backend.Authorization;

/// <summary>
/// An action on a workspace, with the minimum collaborator permission it needs on a shared workspace.
/// </summary>
public sealed class WorkspaceCapability
{
    public static readonly WorkspaceCapability View = new(
        nameof(View), WorkspacePermission.Read, requiresAccountOwner: false,
        "You do not have access to this workspace.");

    public static readonly WorkspaceCapability EditItems = new(
        nameof(EditItems), WorkspacePermission.Edit, requiresAccountOwner: false,
        "You do not have permission to edit items in this workspace.");

    public static readonly WorkspaceCapability DeleteItems = new(
        nameof(DeleteItems), WorkspacePermission.Delete, requiresAccountOwner: false,
        "You do not have permission to archive items in this workspace.");

    public static readonly WorkspaceCapability PurgeArchivedItems = new(
        nameof(PurgeArchivedItems), WorkspacePermission.Admin, requiresAccountOwner: false,
        "Only workspace owners and admins can permanently delete archived items.");

    public static readonly WorkspaceCapability ManageBoards = new(
        nameof(ManageBoards), WorkspacePermission.Admin, requiresAccountOwner: false,
        "Only workspace owners and admins can manage boards.");

    public static readonly WorkspaceCapability ManageCategories = new(
        nameof(ManageCategories), WorkspacePermission.Admin, requiresAccountOwner: false,
        "Only workspace owners and admins can manage categories.");

    public static readonly WorkspaceCapability ManageInvites = new(
        nameof(ManageInvites), WorkspacePermission.Admin, requiresAccountOwner: false,
        "Only workspace owners and admins can manage invite links.");

    /// <summary>
    /// Changing an existing collaborator's level. Admins may move people between read, edit and delete;
    /// <see cref="WorkspaceRules.CanChangeCollaboratorPermission"/> keeps them away from admin.
    /// </summary>
    public static readonly WorkspaceCapability ViewLogs = new(
        nameof(ViewLogs), WorkspacePermission.Admin, requiresAccountOwner: false,
        "Only workspace owners and admins can view the activity log.");

    /// <summary>Seeing each member's AI tokens in the workspace. Everyone else sees their own and one combined figure.</summary>
    public static readonly WorkspaceCapability ViewMemberAiUsage = new(
        nameof(ViewMemberAiUsage), WorkspacePermission.Admin, requiresAccountOwner: false,
        "Only workspace owners and admins can see each member's AI usage.");

    /// <summary>Setting members' monthly AI token limits; <see cref="WorkspaceRules.CanSetAiLimit"/> says whose.</summary>
    public static readonly WorkspaceCapability ManageAiLimits = new(
        nameof(ManageAiLimits), WorkspacePermission.Admin, requiresAccountOwner: false,
        "Only workspace owners and admins can set AI limits.");

    public static readonly WorkspaceCapability ManagePermissions = new(
        nameof(ManagePermissions), WorkspacePermission.Admin, requiresAccountOwner: false,
        "Only workspace owners and admins can change collaborator permissions.");

    public static readonly WorkspaceCapability ManageMembers = new(
        nameof(ManageMembers), WorkspacePermission.Owner, requiresAccountOwner: true,
        "Only the workspace owner can manage access.");

    public static readonly WorkspaceCapability ManageWorkspace = new(
        nameof(ManageWorkspace), WorkspacePermission.Owner, requiresAccountOwner: true,
        "Only the workspace owner can manage this workspace.");

    public static IReadOnlyList<WorkspaceCapability> All { get; } =
    [
        View, EditItems, DeleteItems, PurgeArchivedItems, ManageBoards, ManageCategories, ManageInvites, ViewLogs, ViewMemberAiUsage, ManageAiLimits, ManagePermissions, ManageMembers, ManageWorkspace,
    ];

    private WorkspaceCapability(
        string name,
        WorkspacePermission minimumPermission,
        bool requiresAccountOwner,
        string deniedMessage)
    {
        Name = name;
        MinimumPermission = minimumPermission;
        RequiresAccountOwner = requiresAccountOwner;
        DeniedMessage = deniedMessage;
    }

    public string Name { get; }

    /// <summary>Least permission a shared-workspace collaborator needs.</summary>
    public WorkspacePermission MinimumPermission { get; }

    /// <summary>Only the account owner (<c>Workspace.OwnerId</c>) may perform this action.</summary>
    public bool RequiresAccountOwner { get; }

    public string DeniedMessage { get; }

    public override string ToString() => Name;
}
