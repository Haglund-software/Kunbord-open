using backend.Authorization;
using backend.Data;
using backend.Models;
using Microsoft.EntityFrameworkCore;

namespace backend.Features;

/// <summary>
/// What an account may do on the whole instance. Reads the database each time, not the session cookie or a cache, so a
/// change applies to the next request.
/// </summary>
public interface IInstanceAuthorizer
{
    /// <summary>Null when the account no longer exists.</summary>
    Task<InstanceMember?> FindMemberAsync(Guid userId, CancellationToken ct = default);

    /// <summary>Every account, in no particular order.</summary>
    Task<List<InstanceMember>> ListMembersAsync(CancellationToken ct = default);

    /// <summary>Whether AI is on for the instance. Who may use it is <see cref="InstanceMember.CanUseAi"/>.</summary>
    Task<bool> IsAiEnabledAsync(CancellationToken ct = default);
}

public sealed class InstanceAuthorizer(DataContext context) : IInstanceAuthorizer
{
    public Task<InstanceMember?> FindMemberAsync(Guid userId, CancellationToken ct = default) =>
        Members(context.Users.Where(u => u.Id == userId)).SingleOrDefaultAsync(ct);

    public Task<List<InstanceMember>> ListMembersAsync(CancellationToken ct = default) =>
        Members(context.Users).ToListAsync(ct);

    public Task<bool> IsAiEnabledAsync(CancellationToken ct = default) =>
        context.InstanceSettings.AnyAsync(s => s.AiEnabled, ct);

    private IQueryable<InstanceMember> Members(IQueryable<User> users) =>
        users.AsNoTracking().Select(u => new InstanceMember(
            u.Id,
            InstanceRoles.NameOf(
                context.UserRoles.Any(r => r.UserId == u.Id && r.RoleId == InstanceRoles.OwnerId),
                context.UserRoles.Any(r => r.UserId == u.Id && r.RoleId == InstanceRoles.AdminId)),
            u.CanUseAi,
            u.CanCreateWorkspaces));
}
