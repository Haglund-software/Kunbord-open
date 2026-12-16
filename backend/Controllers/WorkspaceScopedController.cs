using backend.Authorization;
using backend.Models;
using backend.Services;
using backend.Util;
using Microsoft.AspNetCore.Mvc;
using backend.Features;

namespace backend.Controllers;

/// <summary>
/// Base for controllers whose actions target one workspace. Every action authorizes through
/// <see cref="AuthorizeAsync"/> and maps failures with <see cref="Reject"/>.
/// </summary>
public abstract class WorkspaceScopedController(IWorkspaceAuthorizer workspaceAuthorizer) : KunbordController
{
    protected Task<WorkspaceAuthorization> AuthorizeAsync(
        Guid workspaceId,
        WorkspaceCapability capability,
        CancellationToken ct) =>
        workspaceAuthorizer.AuthorizeAsync(CurrentUserId, workspaceId, capability, ct);

    protected ActionResult Reject(WorkspaceAuthorization authorization) =>
        authorization.Failure switch
        {
            WorkspaceAuthorizationFailure.Unauthenticated => Unauthorized(),
            WorkspaceAuthorizationFailure.NotMember =>
                NotFound(new { error = WorkspaceMembership.NotFoundMessage }),
            WorkspaceAuthorizationFailure.Denied =>
                StatusCode(StatusCodes.Status403Forbidden, new { error = authorization.Capability.DeniedMessage }),
            _ => throw new InvalidOperationException("Cannot reject a successful workspace authorization."),
        };
}
