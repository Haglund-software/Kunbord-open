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

        var row = await context.Workspaces
            .AsNoTracking()
            .Where(w => w.Id == workspaceId)
            .Select(w => new
            {
                w.OwnerId,
                w.Publicity,
                Permission = w.WorkspaceAccess!
                    .Where(a => a.UserId == userId)
                    .Select(a => (WorkspacePermission?)a.Permission)
                    .FirstOrDefault(),
            })
            .SingleOrDefaultAsync(ct);

        if (row == null)
            return null;

        var isAccountOwner = row.OwnerId == userId;
        if (!isAccountOwner && row.Permission == null)
            return null;

        var permission = isAccountOwner ? WorkspacePermission.Owner : row.Permission!.Value;

        return new WorkspaceMember(userId, workspaceId, row.OwnerId, row.Publicity, permission);
    }
}
