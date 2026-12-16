using System.Diagnostics.CodeAnalysis;

namespace backend.Authorization;

public enum WorkspaceAuthorizationFailure
{
    None,
    Unauthenticated,
    NotMember,
    Denied,
}

public sealed class WorkspaceAuthorization
{
    private WorkspaceAuthorization(
        WorkspaceCapability capability,
        WorkspaceAuthorizationFailure failure,
        WorkspaceMember? member)
    {
        Capability = capability;
        Failure = failure;
        Member = member;
    }

    public WorkspaceCapability Capability { get; }

    public WorkspaceAuthorizationFailure Failure { get; }

    /// <summary>Set when the caller is a member, including when the capability was denied.</summary>
    public WorkspaceMember? Member { get; }

    [MemberNotNullWhen(true, nameof(Member))]
    public bool Succeeded => Failure == WorkspaceAuthorizationFailure.None;

    public static WorkspaceAuthorization Allowed(WorkspaceCapability capability, WorkspaceMember member) =>
        new(capability, WorkspaceAuthorizationFailure.None, member);

    public static WorkspaceAuthorization Unauthenticated(WorkspaceCapability capability) =>
        new(capability, WorkspaceAuthorizationFailure.Unauthenticated, null);

    public static WorkspaceAuthorization NotMember(WorkspaceCapability capability) =>
        new(capability, WorkspaceAuthorizationFailure.NotMember, null);

    public static WorkspaceAuthorization Denied(WorkspaceCapability capability, WorkspaceMember member) =>
        new(capability, WorkspaceAuthorizationFailure.Denied, member);
}
