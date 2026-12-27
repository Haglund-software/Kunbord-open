using backend.Authorization;
using Xunit;

namespace backend.Tests.Instance;

public class InstanceRulesTests
{
    private static InstanceMember Account(string role, bool ai = false, bool workspaces = false) =>
        new(Guid.NewGuid(), role, ai, workspaces);

    [Theory]
    [InlineData(InstanceRoles.Owner, InstanceRoles.Owner, false)]
    [InlineData(InstanceRoles.Owner, InstanceRoles.Admin, true)]
    [InlineData(InstanceRoles.Owner, InstanceRoles.Member, true)]
    [InlineData(InstanceRoles.Admin, InstanceRoles.Owner, false)]
    [InlineData(InstanceRoles.Admin, InstanceRoles.Admin, false)]
    [InlineData(InstanceRoles.Admin, InstanceRoles.Member, true)]
    [InlineData(InstanceRoles.Member, InstanceRoles.Owner, false)]
    [InlineData(InstanceRoles.Member, InstanceRoles.Admin, false)]
    [InlineData(InstanceRoles.Member, InstanceRoles.Member, false)]
    public void CanChangePermissions_FollowsTheRoles(string caller, string target, bool expected) =>
        Assert.Equal(expected, InstanceRules.CanChangePermissions(Account(caller), Account(target)));

    [Theory]
    [InlineData(InstanceRoles.Owner, InstanceRoles.Owner, false)]
    [InlineData(InstanceRoles.Owner, InstanceRoles.Admin, true)]
    [InlineData(InstanceRoles.Owner, InstanceRoles.Member, true)]
    [InlineData(InstanceRoles.Admin, InstanceRoles.Admin, false)]
    [InlineData(InstanceRoles.Admin, InstanceRoles.Member, false)]
    [InlineData(InstanceRoles.Member, InstanceRoles.Member, false)]
    public void CanChangeRole_IsTheOwners_ButNotForTheOwner(string caller, string target, bool expected) =>
        Assert.Equal(expected, InstanceRules.CanChangeRole(Account(caller), Account(target)));

    [Theory]
    [InlineData(InstanceRoles.Admin, true)]
    [InlineData(InstanceRoles.Member, true)]
    [InlineData(InstanceRoles.Owner, false)]
    [InlineData("admin", false)]
    [InlineData("", false)]
    public void OnlyAdminAndMember_CanBeAssigned(string role, bool expected) =>
        Assert.Equal(expected, InstanceRules.IsAssignableRole(role));

    [Fact]
    public void TheOwner_MayDoEverything_WhateverTheSwitchesSay()
    {
        var owner = Account(InstanceRoles.Owner);

        Assert.True(owner.CanUseAi);
        Assert.True(owner.CanCreateWorkspaces);
        Assert.True(owner.CanManageUsers);
    }

    [Theory]
    [InlineData(InstanceRoles.Admin, true)]
    [InlineData(InstanceRoles.Member, false)]
    public void EveryoneElse_FollowsTheirSwitches(string role, bool canManageUsers)
    {
        Assert.False(Account(role).CanUseAi);
        Assert.False(Account(role).CanCreateWorkspaces);
        Assert.True(Account(role, ai: true).CanUseAi);
        Assert.True(Account(role, workspaces: true).CanCreateWorkspaces);
        Assert.Equal(canManageUsers, Account(role).CanManageUsers);
    }
}
