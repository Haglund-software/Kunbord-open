using backend.Authorization;
using backend.Data;
using backend.Models;
using Microsoft.EntityFrameworkCore;
using backend.Services;

namespace backend.Features;

public class WorkspaceAuthorizer(DataContext context) : IWorkspaceAuthorizer
{
    public async Task<WorkspaceAuthorization> AuthorizeAsync(
        Guid? callerId,
        Guid workspaceId,
        WorkspaceCapability capability,
        CancellationToken ct)
    {
        if (callerId is not Guid userId)
            return WorkspaceAuthorization.Unauthenticated(capability);

        var member = await FindMemberAsync(userId, workspaceId, ct);
        if (member == null)
            return WorkspaceAuthorization.NotMember(capability);

        return member.Can(capability)
            ? WorkspaceAuthorization.Allowed(capability, member)
            : WorkspaceAuthorization.Denied(capability, member);
    }

    private async Task<WorkspaceMember?> FindMemberAsync(Guid userId, Guid workspaceId, CancellationToken ct)
    {
        if (workspaceId == Guid.Empty)
            return null;

        var row = await context.WorkspaceAccesses
            .AsNoTracking()
            .Where(wa => wa.WorkspaceId == workspaceId && wa.UserId == userId)
            .Select(wa => new { wa.Workspace.OwnerId, wa.Workspace.Publicity, wa.Permission })
            .SingleOrDefaultAsync(ct);
        if (row is null)
            return null;

        return new WorkspaceMember(
            userId, workspaceId, row.OwnerId, row.Publicity,
            WorkspaceRules.EffectivePermission(userId, row.OwnerId, row.Permission));
    }
}
