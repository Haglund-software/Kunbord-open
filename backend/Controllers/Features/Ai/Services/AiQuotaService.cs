using backend.Authorization;
using backend.Data;
using backend.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Npgsql;

namespace backend.Features;

/// <summary>
/// Monthly AI token quotas. Every call draws from the pool of the workspace's owner (the payer), whatever
/// workspace it is made in; <see cref="AiQuotaOptions.MonthlyTokenLimitPerOwner"/> sets the pool's size, and
/// without it the pool has no limit. A collaborator can also have a limit in one workspace
/// (<see cref="AiTokenAllocation"/>), which counts only their tokens in that workspace.
/// </summary>
public interface IAiQuota
{
    /// <summary>Whether <paramref name="member"/> may make an AI call now. Reads only; nothing is reserved.</summary>
    Task<AiQuotaCheck> CheckAsync(WorkspaceMember member, CancellationToken ct = default);

    /// <summary>Adds one call's tokens to the caller's total for the month in the owner's pool.</summary>
    Task RecordAsync(WorkspaceMember member, AiTokenUsage usage, CancellationToken ct = default);

    /// <summary>This month's usage of the user's own pool, by workspace, and of other owners' pools they draw from.</summary>
    Task<AiUsageSummaryDto> GetSummaryAsync(Guid userId, CancellationToken ct = default);

    /// <summary>
    /// This month's usage in one workspace. Owners and admins get every member's total; anyone else gets their own
    /// and one combined total for everyone else.
    /// </summary>
    Task<AiWorkspaceUsageDto> GetWorkspaceSummaryAsync(WorkspaceMember member, CancellationToken ct = default);

    /// <summary>Whether <paramref name="member"/> can use AI in the workspace now, and how many tokens are left.</summary>
    Task<AiAllowanceDto> GetAllowanceAsync(WorkspaceMember member, CancellationToken ct = default);

    /// <summary>
    /// Sets a member's monthly limit in <paramref name="caller"/>'s workspace, or removes it (Unlimited) when
    /// <paramref name="monthlyTokenLimit"/> is null, if <see cref="WorkspaceRules.CanSetAiLimit"/> allows it.
    /// </summary>
    Task<AiLimitResult> SetLimitAsync(
        WorkspaceMember caller,
        Guid memberUserId,
        long? monthlyTokenLimit,
        CancellationToken ct = default);
}

public static class AiUsagePeriod
{
    /// <summary>The first day of <paramref name="utcNow"/>'s month. Usage resets when this changes.</summary>
    public static DateOnly StartOf(DateTime utcNow) => new(utcNow.Year, utcNow.Month, 1);
}

public enum AiQuotaDenial
{
    /// <summary>The owner's pool for the month is used up.</summary>
    PoolExhausted,

    /// <summary>The caller reached the limit an owner or admin gave them in this workspace.</summary>
    MemberCapReached,
}

/// <param name="PoolLimit">The owner's monthly pool; null when it has no limit.</param>
public sealed record AiQuotaCheck(
    AiQuotaDenial? Denial,
    long? PoolLimit,
    long PoolUsed,
    long? MemberLimit,
    long MemberUsed)
{
    public bool Allowed => Denial is null;

    public const string PoolExhaustedCode = "ai_quota_exceeded";
    public const string MemberCapReachedCode = "ai_member_cap_reached";
}

public sealed class AiQuotaService(DataContext context, IOptions<AiQuotaOptions> options) : IAiQuota
{
    private long? PoolLimit => options.Value.MonthlyTokenLimitPerOwner;

    public async Task<AiQuotaCheck> CheckAsync(WorkspaceMember member, CancellationToken ct = default)
    {
        var period = AiUsagePeriod.StartOf(DateTime.UtcNow);
        var poolLimit = PoolLimit;

        // One round trip: the pool total, the caller's use in this workspace and their limit here. The aggregate
        // always returns one row, and both sums read the counter table's primary key. SUM of bigint is numeric in
        // Postgres, hence the casts back.
        var usage = await context.Database.SqlQuery<QuotaUsageRow>($"""
            SELECT
              COALESCE(SUM(c."InputTokens" + c."OutputTokens"), 0)::bigint AS "PoolUsed",
              COALESCE(SUM(c."InputTokens" + c."OutputTokens") FILTER (
                WHERE c."WorkspaceId" = {member.WorkspaceId} AND c."ActorUserId" = {member.UserId}), 0)::bigint AS "MemberUsed",
              (SELECT a."MonthlyTokenLimit" FROM "AiTokenAllocations" a
                WHERE a."WorkspaceId" = {member.WorkspaceId} AND a."MemberUserId" = {member.UserId}) AS "MemberLimit"
            FROM "AiUsageCounters" c
            WHERE c."PayerUserId" = {member.OwnerId} AND c."PeriodStart" = {period}
            """).SingleAsync(ct);

        if (poolLimit is long limit && usage.PoolUsed >= limit)
            return new AiQuotaCheck(AiQuotaDenial.PoolExhausted, poolLimit, usage.PoolUsed, null, 0);

        // The owner has no cap of their own; their limit is the pool.
        if (member.IsAccountOwner)
            return new AiQuotaCheck(null, poolLimit, usage.PoolUsed, null, 0);

        var denial = usage.MemberLimit is long cap && usage.MemberUsed >= cap
            ? AiQuotaDenial.MemberCapReached
            : (AiQuotaDenial?)null;
        return new AiQuotaCheck(denial, poolLimit, usage.PoolUsed, usage.MemberLimit, usage.MemberUsed);
    }

    private sealed class QuotaUsageRow
    {
        public long PoolUsed { get; init; }
        public long MemberUsed { get; init; }
        public long? MemberLimit { get; init; }
    }

    public async Task RecordAsync(WorkspaceMember member, AiTokenUsage usage, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        var period = AiUsagePeriod.StartOf(now);

        // The upsert adds atomically: concurrent calls each add their own tokens instead of overwriting each other's.
        // No per-call row or count is kept; the monthly token total is all the quota and the AI usage tab need.
        await context.Database.ExecuteSqlAsync($"""
            INSERT INTO "AiUsageCounters" ("PayerUserId", "PeriodStart", "WorkspaceId", "ActorUserId",
                                           "InputTokens", "OutputTokens", "UpdatedAt")
            VALUES ({member.OwnerId}, {period}, {member.WorkspaceId}, {member.UserId},
                    {(long)usage.InputTokens}, {(long)usage.OutputTokens}, {now})
            ON CONFLICT ("PayerUserId", "PeriodStart", "WorkspaceId", "ActorUserId") DO UPDATE SET
              "InputTokens" = "AiUsageCounters"."InputTokens" + EXCLUDED."InputTokens",
              "OutputTokens" = "AiUsageCounters"."OutputTokens" + EXCLUDED."OutputTokens",
              "UpdatedAt" = EXCLUDED."UpdatedAt"
            """, ct);
    }

    public async Task<AiUsageSummaryDto> GetSummaryAsync(Guid userId, CancellationToken ct = default)
    {
        var period = AiUsagePeriod.StartOf(DateTime.UtcNow);

        var poolRows = await context.AiUsageCounters
            .AsNoTracking()
            .Where(c => c.PayerUserId == userId && c.PeriodStart == period)
            .ToListAsync(ct);

        // A deleted workspace's rows stay in the pool until the purge, so the total stays right. They have no name to
        // show, so they are combined into one row with no id, which the client shows as deleted workspaces.
        var workspaceIds = poolRows.Select(r => r.WorkspaceId).Distinct().ToList();
        var ownedWorkspaceIds = workspaceIds.Count == 0
            ? []
            : await context.Workspaces
                .AsNoTracking()
                .Where(w => w.OwnerId == userId && workspaceIds.Contains(w.Id))
                .Select(w => w.Id)
                .ToListAsync(ct);

        var sharedRows = await context.AiUsageCounters
            .AsNoTracking()
            .Where(c => c.ActorUserId == userId && c.PayerUserId != userId && c.PeriodStart == period)
            .ToListAsync(ct);

        return new AiUsageSummaryDto
        {
            PeriodStart = period,
            Pool = new AiPoolUsageDto
            {
                Limit = PoolLimit,
                Used = poolRows.Sum(r => r.InputTokens + r.OutputTokens),
                Workspaces = poolRows
                    .GroupBy(r => ownedWorkspaceIds.Contains(r.WorkspaceId) ? r.WorkspaceId : (Guid?)null)
                    .Select(g => new AiWorkspaceTotalDto
                    {
                        WorkspaceId = g.Key,
                        InputTokens = g.Sum(r => r.InputTokens),
                        OutputTokens = g.Sum(r => r.OutputTokens),
                    })
                    .OrderByDescending(w => w.TotalTokens)
                    .ToList(),
            },
            // One row per owner; limits are per workspace and shown on each workspace's AI usage tab.
            SharedPools = sharedRows
                .GroupBy(r => r.PayerUserId)
                .Select(g => new AiSharedPoolUsageDto
                {
                    OwnerUserId = g.Key,
                    InputTokens = g.Sum(r => r.InputTokens),
                    OutputTokens = g.Sum(r => r.OutputTokens),
                })
                .OrderByDescending(p => p.TotalTokens)
                .ToList(),
        };
    }

    public async Task<AiWorkspaceUsageDto> GetWorkspaceSummaryAsync(
        WorkspaceMember member,
        CancellationToken ct = default)
    {
        var period = AiUsagePeriod.StartOf(DateTime.UtcNow);

        // Reads a prefix of the counter table's primary key (payer, month, workspace).
        var rows = await context.AiUsageCounters
            .AsNoTracking()
            .Where(c => c.PayerUserId == member.OwnerId
                && c.PeriodStart == period
                && c.WorkspaceId == member.WorkspaceId)
            .ToListAsync(ct);
        var used = rows.Sum(r => r.InputTokens + r.OutputTokens);

        if (member.Can(WorkspaceCapability.ViewMemberAiUsage))
        {
            // Like "Former member" in the activity log: someone no longer in this workspace keeps their tokens in the
            // total, but their id is withheld. Everyone who left is combined into one row, so those rows can't be
            // told apart either. Rejoining brings the id, and the name, back.
            // Every current member gets a row, used AI or not, so they can be given a limit ahead of time.
            var currentMembers = await context.WorkspaceAccesses
                .AsNoTracking()
                .Where(wa => wa.WorkspaceId == member.WorkspaceId)
                .Select(wa => new { wa.UserId, wa.Permission })
                .ToListAsync(ct);
            var permissions = currentMembers.ToDictionary(
                m => m.UserId,
                m => WorkspaceRules.EffectivePermission(m.UserId, member.OwnerId, m.Permission));
            var allocations = await context.AiTokenAllocations
                .AsNoTracking()
                .Where(a => a.WorkspaceId == member.WorkspaceId)
                .ToDictionaryAsync(a => a.MemberUserId, a => a.MonthlyTokenLimit, ct);

            var tokensByActor = rows
                .GroupBy(r => r.ActorUserId)
                .ToDictionary(g => g.Key, g => (Input: g.Sum(r => r.InputTokens), Output: g.Sum(r => r.OutputTokens)));

            var members = permissions
                .Select(p =>
                {
                    var tokens = tokensByActor.GetValueOrDefault(p.Key);
                    return new AiMemberUsageDto
                    {
                        UserId = p.Key,
                        InputTokens = tokens.Input,
                        OutputTokens = tokens.Output,
                        MonthlyTokenLimit = allocations.TryGetValue(p.Key, out var limit) ? limit : null,
                        CanSetLimit = member.IsShared && WorkspaceRules.CanSetAiLimit(member.Permission, p.Value),
                    };
                })
                .ToList();

            // Deleted accounts keep their combined row. Everyone else who has no access any more is combined
            // into one row without an id.
            var gone = rows
                .Where(r => !permissions.ContainsKey(r.ActorUserId))
                .GroupBy(r => r.ActorUserId == AiUsageCounter.DeletedAccountsActorId
                    ? AiUsageCounter.DeletedAccountsActorId
                    : (Guid?)null)
                .Select(g => new AiMemberUsageDto
                {
                    UserId = g.Key,
                    InputTokens = g.Sum(r => r.InputTokens),
                    OutputTokens = g.Sum(r => r.OutputTokens),
                });

            return new AiWorkspaceUsageDto
            {
                PeriodStart = period,
                PoolLimit = PoolLimit,
                Used = used,
                CanSeeMembers = true,
                Members = [.. members.Concat(gone).OrderByDescending(m => m.TotalTokens)],
            };
        }

        // Everyone else sees only their own row, with their limit here, and one combined figure for the rest, never
        // anyone else's id.
        var own = rows.Where(r => r.ActorUserId == member.UserId).ToList();
        var ownLimit = await context.AiTokenAllocations
            .AsNoTracking()
            .Where(a => a.WorkspaceId == member.WorkspaceId && a.MemberUserId == member.UserId)
            .Select(a => (long?)a.MonthlyTokenLimit)
            .SingleOrDefaultAsync(ct);
        var ownRow = new AiMemberUsageDto
        {
            UserId = member.UserId,
            InputTokens = own.Sum(r => r.InputTokens),
            OutputTokens = own.Sum(r => r.OutputTokens),
            MonthlyTokenLimit = ownLimit,
        };

        return new AiWorkspaceUsageDto
        {
            PeriodStart = period,
            PoolLimit = PoolLimit,
            Used = used,
            CanSeeMembers = false,
            Members = [ownRow],
            OthersTokens = used - ownRow.TotalTokens,
        };
    }

    public async Task<AiAllowanceDto> GetAllowanceAsync(WorkspaceMember member, CancellationToken ct = default)
    {
        var check = await CheckAsync(member, ct);
        long? poolLeft = check.PoolLimit is long poolLimit ? Math.Max(0, poolLimit - check.PoolUsed) : null;
        long? memberLeft = check.MemberLimit is long memberLimit ? Math.Max(0, memberLimit - check.MemberUsed) : null;
        var remaining = poolLeft is long pool && memberLeft is long own
            ? Math.Min(pool, own)
            : poolLeft ?? memberLeft;

        return new AiAllowanceDto
        {
            Allowed = check.Allowed,
            Denial = check.Denial switch
            {
                AiQuotaDenial.PoolExhausted => AiQuotaCheck.PoolExhaustedCode,
                AiQuotaDenial.MemberCapReached => AiQuotaCheck.MemberCapReachedCode,
                _ => null,
            },
            Remaining = remaining,
            MonthlyTokenLimit = check.MemberLimit,
        };
    }

    public async Task<AiLimitResult> SetLimitAsync(
        WorkspaceMember caller,
        Guid memberUserId,
        long? monthlyTokenLimit,
        CancellationToken ct = default)
    {
        var workspaceId = caller.WorkspaceId;
        var target = await context.WorkspaceAccesses
            .AsNoTracking()
            .Where(wa => wa.WorkspaceId == workspaceId && wa.UserId == memberUserId)
            .Select(wa => (WorkspacePermission?)wa.Permission)
            .SingleOrDefaultAsync(ct);
        if (target is not WorkspacePermission checkedPermission)
            return AiLimitResult.MemberNotFound;
        if (!WorkspaceRules.CanSetAiLimit(
                caller.Permission,
                WorkspaceRules.EffectivePermission(memberUserId, caller.OwnerId, checkedPermission)))
            return AiLimitResult.NotAllowed;

        // Both writes only apply while the member is still at the level that was checked, like a permission change,
        // so an admin can't change the limit of someone the owner has just made admin.
        if (monthlyTokenLimit is not long limit)
        {
            var deleted = await context.AiTokenAllocations
                .Where(a => a.WorkspaceId == workspaceId
                    && a.MemberUserId == memberUserId
                    && context.WorkspaceAccesses.Any(wa => wa.WorkspaceId == workspaceId
                        && wa.UserId == memberUserId
                        && wa.Permission == checkedPermission))
                .ExecuteDeleteAsync(ct);
            if (deleted > 0)
                return AiLimitResult.Saved;
            // Nothing deleted: either there was no limit, or the member's access changed since the check.
            var unchanged = await context.WorkspaceAccesses.AnyAsync(
                wa => wa.WorkspaceId == workspaceId && wa.UserId == memberUserId && wa.Permission == checkedPermission,
                ct);
            return unchanged ? AiLimitResult.Saved : AiLimitResult.AccessChanged;
        }

        try
        {
            var written = await context.Database.ExecuteSqlAsync($"""
                INSERT INTO "AiTokenAllocations" ("WorkspaceId", "MemberUserId", "MonthlyTokenLimit", "UpdatedAt")
                SELECT wa."WorkspaceId", wa."UserId", {limit}, {DateTime.UtcNow}
                FROM "WorkspaceAccesses" wa
                WHERE wa."WorkspaceId" = {workspaceId} AND wa."UserId" = {memberUserId}
                  AND wa."Permission" = {(int)checkedPermission}
                ON CONFLICT ("WorkspaceId", "MemberUserId") DO UPDATE SET
                  "MonthlyTokenLimit" = EXCLUDED."MonthlyTokenLimit",
                  "UpdatedAt" = EXCLUDED."UpdatedAt"
                """, ct);
            return written > 0 ? AiLimitResult.Saved : AiLimitResult.AccessChanged;
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.ForeignKeyViolation)
        {
            // The member lost access while the insert ran: the limit has nothing to belong to.
            return AiLimitResult.AccessChanged;
        }
    }
}

public enum AiLimitResult
{
    Saved,

    /// <summary>The user has no access to the workspace.</summary>
    MemberNotFound,

    /// <summary><see cref="WorkspaceRules.CanSetAiLimit"/> refuses it, such as an admin limiting an admin.</summary>
    NotAllowed,

    /// <summary>The member's access changed or went between the check and the write; nothing was written.</summary>
    AccessChanged,
}

public sealed class AiUsageSummaryDto
{
    public DateOnly PeriodStart { get; init; }

    /// <summary>The caller's own pool: its monthly limit and how much each of their workspaces used.</summary>
    public required AiPoolUsageDto Pool { get; init; }

    /// <summary>Other owners' pools the caller drew from this month, as a collaborator.</summary>
    public List<AiSharedPoolUsageDto> SharedPools { get; init; } = [];
}

public sealed class AiPoolUsageDto
{
    /// <summary>The monthly pool; null when it has no limit.</summary>
    public long? Limit { get; init; }
    public long Used { get; init; }

    /// <summary>Most tokens first. One row with no id combines the owner's deleted workspaces.</summary>
    public List<AiWorkspaceTotalDto> Workspaces { get; init; } = [];
}

public sealed class AiWorkspaceTotalDto
{
    /// <summary>The workspace, or null for the owner's deleted workspaces combined.</summary>
    public Guid? WorkspaceId { get; init; }
    public long InputTokens { get; init; }
    public long OutputTokens { get; init; }
    public long TotalTokens => InputTokens + OutputTokens;
}

/// <summary>This month's AI usage in one workspace, from its owner's pool.</summary>
public sealed class AiWorkspaceUsageDto
{
    public DateOnly PeriodStart { get; init; }

    /// <summary>The owner's monthly tokens, shared by all their workspaces; null when the pool has no limit.</summary>
    public long? PoolLimit { get; init; }

    /// <summary>Tokens used in this workspace this month, by everyone.</summary>
    public long Used { get; init; }

    /// <summary>
    /// True for the owner and admins: <see cref="Members"/> then lists everyone. Otherwise it holds only the caller,
    /// and <see cref="OthersTokens"/> combines everyone else.
    /// </summary>
    public bool CanSeeMembers { get; init; }

    /// <summary>
    /// Most tokens first. For owners and admins, every current member (with or without usage) plus combined rows for
    /// people who left and for deleted accounts.
    /// </summary>
    public List<AiMemberUsageDto> Members { get; init; } = [];

    /// <summary>Everyone but the caller combined; null when <see cref="CanSeeMembers"/> is true.</summary>
    public long? OthersTokens { get; init; }
}

public sealed class AiMemberUsageDto
{
    /// <summary>
    /// The person, or <see cref="AiUsageCounter.DeletedAccountsActorId"/> for deleted accounts combined. Null for
    /// everyone no longer in the workspace combined, whom the client shows as former collaborators.
    /// </summary>
    public Guid? UserId { get; init; }
    public long InputTokens { get; init; }
    public long OutputTokens { get; init; }
    public long TotalTokens => InputTokens + OutputTokens;

    /// <summary>The member's monthly limit in this workspace; null for Unlimited.</summary>
    public long? MonthlyTokenLimit { get; init; }

    /// <summary>Whether the caller may change this member's limit (<see cref="WorkspaceRules.CanSetAiLimit"/>).</summary>
    public bool CanSetLimit { get; init; }
}

public sealed class AiSharedPoolUsageDto
{
    public Guid OwnerUserId { get; init; }
    public long InputTokens { get; init; }
    public long OutputTokens { get; init; }
    public long TotalTokens => InputTokens + OutputTokens;
}

/// <summary>Whether the caller can use AI in a workspace now. The UI checks it before a call; the call checks again.</summary>
public sealed class AiAllowanceDto
{
    public bool Allowed { get; init; }

    /// <summary>The same code a refused call returns; null while allowed.</summary>
    public string? Denial { get; init; }

    /// <summary>
    /// Tokens left for the caller here: the pool's, or their limit's when that is less. Null when neither has a
    /// limit.
    /// </summary>
    public long? Remaining { get; init; }

    /// <summary>The caller's limit in this workspace; null for Unlimited.</summary>
    public long? MonthlyTokenLimit { get; init; }
}
