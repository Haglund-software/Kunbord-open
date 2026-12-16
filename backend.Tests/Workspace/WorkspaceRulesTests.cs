using backend.Authorization;
using backend.Models;
using Xunit;
using backend.Services;
using backend.Features;

namespace backend.Tests.Workspace;

public class WorkspaceRulesTests
{
    private static readonly Guid OwnerId = Guid.NewGuid();
    private static readonly Guid CollaboratorId = Guid.NewGuid();

    private static WorkspaceCapability Capability(string name) =>
        WorkspaceCapability.All.Single(c => c.Name == name);

    private static WorkspaceMember Collaborator(WorkspacePublicity publicity, WorkspacePermission permission) =>
        new(CollaboratorId, Guid.NewGuid(), OwnerId, publicity, permission);

    [Fact]
    public void TryResolvePublicityPatch_NoChange_KeepsCurrent()
    {
        var ok = WorkspacePublicityService.TryResolvePublicityPatch(
            WorkspacePublicity.Shared,
            null,
            out var publicity,
            out var error);

        Assert.True(ok);
        Assert.Null(error);
        Assert.Equal(WorkspacePublicity.Shared, publicity);
    }

    [Fact]
    public void TryResolvePublicityPatch_AllowsPrivateToShared()
    {
        var ok = WorkspacePublicityService.TryResolvePublicityPatch(
            WorkspacePublicity.Private,
            WorkspacePublicity.Shared,
            out var publicity,
            out var error);

        Assert.True(ok);
        Assert.Null(error);
        Assert.Equal(WorkspacePublicity.Shared, publicity);
    }

    [Fact]
    public void TryResolvePublicityPatch_RejectsUndefined()
    {
        var ok = WorkspacePublicityService.TryResolvePublicityPatch(
            WorkspacePublicity.Private,
            (WorkspacePublicity)99,
            out _,
            out var error);

        Assert.False(ok);
        Assert.Equal("Workspace publicity is invalid.", error);
    }

    [Theory]
    [InlineData(WorkspacePermission.Owner, WorkspacePermission.Admin, true)]
    [InlineData(WorkspacePermission.Admin, WorkspacePermission.Admin, true)]
    [InlineData(WorkspacePermission.Admin, WorkspacePermission.Delete, true)]
    [InlineData(WorkspacePermission.Delete, WorkspacePermission.Edit, true)]
    [InlineData(WorkspacePermission.Edit, WorkspacePermission.Read, true)]
    [InlineData(WorkspacePermission.Edit, WorkspacePermission.Delete, false)]
    [InlineData(WorkspacePermission.Read, WorkspacePermission.Edit, false)]
    [InlineData(WorkspacePermission.Admin, WorkspacePermission.Owner, false)]
    public void Includes_FollowsPermissionLadder(
        WorkspacePermission permission, WorkspacePermission minimum, bool expected) =>
        Assert.Equal(expected, permission.Includes(minimum));

    [Fact]
    public void Includes_RejectsUndefinedPermissions()
    {
        Assert.False(WorkspacePermission.Owner.Includes((WorkspacePermission)99));
        Assert.False(((WorkspacePermission)99).Includes(WorkspacePermission.Read));
    }

    [Fact]
    public void Rank_OrdersOwnerFirst()
    {
        var ordered = Enum.GetValues<WorkspacePermission>().OrderBy(p => p.Rank()).ToArray();
        Assert.Equal(
            [
                WorkspacePermission.Owner,
                WorkspacePermission.Admin,
                WorkspacePermission.Delete,
                WorkspacePermission.Edit,
                WorkspacePermission.Read,
            ],
            ordered);
    }

    [Theory]
    [InlineData(WorkspacePermission.Read, "View", true)]
    [InlineData(WorkspacePermission.Read, "EditItems", false)]
    [InlineData(WorkspacePermission.Edit, "EditItems", true)]
    [InlineData(WorkspacePermission.Edit, "DeleteItems", false)]
    [InlineData(WorkspacePermission.Delete, "DeleteItems", true)]
    [InlineData(WorkspacePermission.Delete, "PurgeArchivedItems", false)]
    [InlineData(WorkspacePermission.Admin, "PurgeArchivedItems", true)]
    [InlineData(WorkspacePermission.Delete, "ManageBoards", false)]
    [InlineData(WorkspacePermission.Admin, "ManageBoards", true)]
    [InlineData(WorkspacePermission.Admin, "ManageCategories", true)]
    [InlineData(WorkspacePermission.Admin, "ManageInvites", true)]
    [InlineData(WorkspacePermission.Admin, "ManageMembers", false)]
    [InlineData(WorkspacePermission.Admin, "ManageWorkspace", false)]
    [InlineData(WorkspacePermission.Owner, "ManageWorkspace", false)]
    public void SharedCollaborator_CanOnlyUseCapabilitiesTheirPermissionCovers(
        WorkspacePermission permission, string capability, bool expected) =>
        Assert.Equal(expected, Collaborator(WorkspacePublicity.Shared, permission).Can(Capability(capability)));

    [Theory]
    [InlineData(WorkspacePermission.Admin)]
    [InlineData(WorkspacePermission.Read)]
    public void PrivateWorkspace_DeniesEveryCapabilityToNonOwners(WorkspacePermission permission)
    {
        var member = Collaborator(WorkspacePublicity.Private, permission);
        Assert.All(WorkspaceCapability.All, capability => Assert.False(member.Can(capability)));
    }

    [Theory]
    [InlineData(WorkspacePublicity.Private, WorkspacePermission.Read)]
    [InlineData(WorkspacePublicity.Shared, WorkspacePermission.Read)]
    [InlineData(WorkspacePublicity.Shared, WorkspacePermission.Owner)]
    public void AccountOwner_CanUseEveryCapability(WorkspacePublicity publicity, WorkspacePermission permission)
    {
        var owner = new WorkspaceMember(OwnerId, Guid.NewGuid(), OwnerId, publicity, permission);
        Assert.All(WorkspaceCapability.All, capability => Assert.True(owner.Can(capability)));
    }

    [Theory]
    [InlineData(WorkspacePermission.Admin, WorkspacePermission.Read, true)]
    [InlineData(WorkspacePermission.Admin, WorkspacePermission.Delete, true)]
    [InlineData(WorkspacePermission.Admin, WorkspacePermission.Edit, true)]
    [InlineData(WorkspacePermission.Admin, WorkspacePermission.Admin, false)]
    [InlineData(WorkspacePermission.Owner, WorkspacePermission.Admin, true)]
    [InlineData(WorkspacePermission.Read, WorkspacePermission.Edit, false)]
    [InlineData(WorkspacePermission.Admin, WorkspacePermission.Owner, false)]
    [InlineData(WorkspacePermission.Owner, WorkspacePermission.Owner, false)]
    public void CanGrantCollaboratorPermission(
        WorkspacePermission caller, WorkspacePermission requested, bool expected) =>
        Assert.Equal(expected, WorkspaceRules.CanGrantCollaboratorPermission(caller, requested));

    [Theory]
    // Owner may set anything a collaborator can hold, including admin, and change admins.
    [InlineData(WorkspacePermission.Owner, WorkspacePermission.Read, WorkspacePermission.Admin, true)]
    [InlineData(WorkspacePermission.Owner, WorkspacePermission.Admin, WorkspacePermission.Read, true)]
    // Admins move read, edit and delete targets between those three levels.
    [InlineData(WorkspacePermission.Admin, WorkspacePermission.Read, WorkspacePermission.Edit, true)]
    [InlineData(WorkspacePermission.Admin, WorkspacePermission.Edit, WorkspacePermission.Delete, true)]
    [InlineData(WorkspacePermission.Admin, WorkspacePermission.Delete, WorkspacePermission.Read, true)]
    // Admins can neither grant admin nor touch an existing admin.
    [InlineData(WorkspacePermission.Admin, WorkspacePermission.Read, WorkspacePermission.Admin, false)]
    [InlineData(WorkspacePermission.Admin, WorkspacePermission.Admin, WorkspacePermission.Read, false)]
    [InlineData(WorkspacePermission.Admin, WorkspacePermission.Admin, WorkspacePermission.Admin, false)]
    // Nothing changes the owner's own row, and owner is never a valid target value.
    [InlineData(WorkspacePermission.Owner, WorkspacePermission.Owner, WorkspacePermission.Read, false)]
    [InlineData(WorkspacePermission.Owner, WorkspacePermission.Read, WorkspacePermission.Owner, false)]
    [InlineData(WorkspacePermission.Admin, WorkspacePermission.Read, WorkspacePermission.Owner, false)]
    public void CanChangeCollaboratorPermission(
        WorkspacePermission caller,
        WorkspacePermission current,
        WorkspacePermission requested,
        bool expected) =>
        Assert.Equal(expected, WorkspaceRules.CanChangeCollaboratorPermission(caller, current, requested));

    [Theory]
    // The owner limits anyone but themselves.
    [InlineData(WorkspacePermission.Owner, WorkspacePermission.Admin, true)]
    [InlineData(WorkspacePermission.Owner, WorkspacePermission.Read, true)]
    [InlineData(WorkspacePermission.Owner, WorkspacePermission.Owner, false)]
    // Admins limit members below admin, so not other admins, themselves or the owner.
    [InlineData(WorkspacePermission.Admin, WorkspacePermission.Delete, true)]
    [InlineData(WorkspacePermission.Admin, WorkspacePermission.Read, true)]
    [InlineData(WorkspacePermission.Admin, WorkspacePermission.Admin, false)]
    [InlineData(WorkspacePermission.Admin, WorkspacePermission.Owner, false)]
    // Below admin, nobody limits anyone.
    [InlineData(WorkspacePermission.Delete, WorkspacePermission.Read, false)]
    [InlineData(WorkspacePermission.Edit, WorkspacePermission.Read, false)]
    public void CanSetAiLimit(WorkspacePermission caller, WorkspacePermission target, bool expected) =>
        Assert.Equal(expected, WorkspaceRules.CanSetAiLimit(caller, target));

    [Fact]
    public void ManagePermissions_AdminsAllowedButOwnerOnlyMembersAreNot()
    {
        var admin = Collaborator(WorkspacePublicity.Shared, WorkspacePermission.Admin);
        var delete = Collaborator(WorkspacePublicity.Shared, WorkspacePermission.Delete);

        Assert.True(admin.Can(Capability("ManagePermissions")));
        Assert.False(delete.Can(Capability("ManagePermissions")));
        Assert.True(admin.Can(Capability("ManageInvites")));
        Assert.False(admin.Can(Capability("ManageMembers")));
    }
}
