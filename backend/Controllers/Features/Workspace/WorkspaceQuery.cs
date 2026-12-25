using backend.Constants;
using System.Data;
using backend.Authorization;
using backend.Data;
using backend.Models;
using backend.Services;
using backend.Util;
using Microsoft.EntityFrameworkCore;
using ZiggyCreatures.Caching.Fusion;

namespace backend.Features;

/// <summary>
/// Workspace reads, their FusionCache entries, and the invalidation that keeps them current.
/// The public methods are the cached entry points. The database work is in the private
/// <see cref="QueryOnly"/> class, the only place that touches <see cref="DataContext"/>.
/// </summary>
public sealed class WorkspaceQuery(
    IFusionCache cache,
    DataContext context,
    ICryptoService crypto,
    ILogger<WorkspaceQuery> logger)
{
    private readonly QueryOnly _db = new(context, crypto, logger);

    private static string WorkspacesKey(Guid userId) => $"workspaces:v2:{userId}";
    private static string WorkspaceIdsKey(Guid userId) => $"workspace-ids:{userId}";
    private static string WorkspaceAccessKey(Guid workspaceId) => $"workspace-access:{workspaceId}";
    private static string WorkspaceInvitesKey(Guid workspaceId) => $"workspace-invites:{workspaceId}";
    private static string WorkspaceSettingsKey(Guid workspaceId) => $"workspace-settings:{workspaceId}";
    private static string WorkspaceDataKeyKey(Guid workspaceId) => $"workspace-key:{workspaceId}";
    private static readonly TimeSpan WorkspacesTtl = TimeSpan.FromHours(1);
    private static readonly TimeSpan WorkspacesEmptyTtl = TimeSpan.FromMinutes(1);
    private static readonly TimeSpan WorkspaceIdsTtl = TimeSpan.FromHours(1);
    private static readonly TimeSpan WorkspaceAccessTtl = TimeSpan.FromMinutes(30);
    private static readonly TimeSpan WorkspaceInvitesTtl = TimeSpan.FromHours(1);
    private static readonly TimeSpan WorkspaceSettingsTtl = TimeSpan.FromHours(1);

    // ---- Workspace list, per user ----

    public async Task<List<WorkspaceDto>> GetWorkspacesAsync(Guid userId, CancellationToken ct = default) =>
        await cache.GetOrSetAsync<List<WorkspaceDto>>(
            WorkspacesKey(userId),
            async (ctx, token) =>
            {
                var fetched = await _db.FetchWorkspacesFromDbAsync(userId, token);
                if (fetched.Count == 0) ctx.Options.Duration = WorkspacesEmptyTtl;
                return fetched;
            },
            options => options.SetDuration(WorkspacesTtl).KeepInMemoryOnly(),
            token: ct);

    public Task InvalidateWorkspacesAsync(Guid userId, CancellationToken ct = default) =>
        cache.RemoveAsync(WorkspacesKey(userId), token: ct).AsTask();

    /// <summary>
    /// The cached workspace list is per user and carries workspace-level fields (name, board count,
    /// member count), so a change to the workspace must evict it for every member, not only the caller.
    /// </summary>
    public async Task InvalidateWorkspaceListsForMembersAsync(
        Guid workspaceId,
        Guid callerUserId,
        CancellationToken ct = default)
    {
        var memberIds = await _db.GetWorkspaceMemberUserIdsAsync(workspaceId, ct);

        await Task.WhenAll(memberIds
            .Append(callerUserId)
            .Distinct()
            .Select(userId => InvalidateWorkspacesAsync(userId, ct)));
    }

    /// <summary>
    /// How often this user is emailed, for each shared workspace they are in. The names and the order come from the
    /// cached workspace list. The intervals are not cached, so changing one needs no invalidation.
    /// </summary>
    public async Task<List<WorkspaceEmailNotificationsDto>> GetEmailNotificationsAsync(
        Guid userId,
        CancellationToken ct = default)
    {
        var workspaces = await GetWorkspacesAsync(userId, ct);
        var intervals = await _db.FetchEmailIntervalsFromDbAsync(userId, ct);

        return
        [
            .. workspaces
                .Where(w => w.Publicity == WorkspacePublicity.Shared)
                .Select(w => new WorkspaceEmailNotificationsDto(
                    w.Id,
                    w.Name,
                    // An owner can lack an access row until something creates it. Emails are off until then.
                    intervals.GetValueOrDefault(w.Id, EmailNotificationInterval.Off)))
        ];
    }

    // ---- Access list and membership, per workspace ----

    public async Task<List<WorkspaceAccessDto>> GetWorkspaceAccessListAsync(
        Guid workspaceId,
        CancellationToken ct = default)
    {
        var accessList = await cache.GetOrSetAsync<List<WorkspaceAccessDto>>(
            WorkspaceAccessKey(workspaceId),
            (_, token) => _db.FetchWorkspaceAccessRowsFromDbAsync(workspaceId, token),
            options => options.SetDuration(WorkspaceAccessTtl).KeepInMemoryOnly(),
            token: ct);

        return accessList
            .OrderBy(a => a.Permission.Rank())
            .ThenBy(a => a.UserId)
            .ToList();
    }

    public async Task<IReadOnlySet<Guid>> GetWorkspaceMemberIdsAsync(
        Guid workspaceId,
        Guid ownerId,
        CancellationToken ct = default)
    {
        var accessList = await GetWorkspaceAccessListAsync(workspaceId, ct);
        var memberIds = accessList.Select(a => a.UserId).ToHashSet();
        memberIds.Add(ownerId);
        return memberIds;
    }

    public Task InvalidateWorkspaceAccessAsync(Guid workspaceId, CancellationToken ct = default) =>
        cache.RemoveAsync(WorkspaceAccessKey(workspaceId), token: ct).AsTask();

    /// <summary>Evicts the access list of every workspace this user is a member of or owns.</summary>
    public async Task InvalidateWorkspaceAccessForUserAsync(Guid userId, CancellationToken ct = default)
    {
        foreach (var workspaceId in await _db.GetAccessWorkspaceIdsForUserAsync(userId, ct))
            await InvalidateWorkspaceAccessAsync(workspaceId, ct);
    }

    public async Task EnsureWorkspaceOwnerAccessAsync(WorkspaceMember member, CancellationToken ct = default)
    {
        if (!member.IsShared)
            return;

        var created = await _db.EnsureWorkspaceOwnerAccessAsync(member, ct);

        if (created)
            await InvalidateWorkspaceAccessAsync(member.WorkspaceId, ct);
    }

    // ---- Invites, per workspace ----

    public Task<List<WorkspaceInviteDto>> GetWorkspaceInvitesAsync(Guid workspaceId, CancellationToken ct = default) =>
        cache.GetOrSetAsync<List<WorkspaceInviteDto>>(
            WorkspaceInvitesKey(workspaceId),
            (_, token) => _db.FetchWorkspaceInvitesFromDbAsync(workspaceId, token),
            options => options.SetDuration(WorkspaceInvitesTtl),
            token: ct
        ).AsTask();

    public Task InvalidateWorkspaceInvitesAsync(Guid workspaceId, CancellationToken ct = default) =>
        cache.RemoveAsync(WorkspaceInvitesKey(workspaceId), token: ct).AsTask();

    // ---- Data key, settings and counts, per workspace or owner ----

    /// <summary>
    /// The decrypted workspace name, or null when the workspace does not exist. Not cached, so a rename needs no
    /// invalidation; it is read once per AI item draft, which is rate limited.
    /// </summary>
    public Task<string?> GetWorkspaceNameAsync(Guid workspaceId, CancellationToken ct = default) =>
        _db.FetchWorkspaceNameFromDbAsync(workspaceId, ct);

    public Task<byte[]?> GetWorkspaceDataKeyAsync(Guid workspaceId, CancellationToken ct = default) =>
        cache.GetOrSetAsync<byte[]?>(
            WorkspaceDataKeyKey(workspaceId),
            (_, token) => _db.FetchWorkspaceDataKeyFromDbAsync(workspaceId, token),
            options => options.SetDuration(TimeSpan.FromHours(1)),
            token: ct
        ).AsTask();

    /// <summary>
    /// Call whenever a workspace is deleted: its content is only unreadable once no cache can return its key.
    /// </summary>
    public Task InvalidateWorkspaceDataKeyAsync(Guid workspaceId, CancellationToken ct = default) =>
        cache.RemoveAsync(WorkspaceDataKeyKey(workspaceId), token: ct).AsTask();

    public Task<WorkspaceSettingsDto> GetWorkspaceSettingsAsync(Guid workspaceId, CancellationToken ct = default) =>
        cache.GetOrSetAsync<WorkspaceSettingsDto>(
            WorkspaceSettingsKey(workspaceId),
            (_, token) => _db.FetchWorkspaceSettingsFromDbAsync(workspaceId, token),
            options => options.SetDuration(WorkspaceSettingsTtl),
            token: ct
        ).AsTask();

    public Task InvalidateWorkspaceSettingsAsync(Guid workspaceId, CancellationToken ct = default) =>
        cache.RemoveAsync(WorkspaceSettingsKey(workspaceId), token: ct).AsTask();

    public Task<int> GetOwnedWorkspaceCountAsync(Guid ownerId, CancellationToken ct = default) =>
        _db.GetOwnedWorkspaceCountAsync(ownerId, ct);

    // ---- Visibility of user info, based on shared workspaces ----

    public async Task<bool> CanViewUserInfoAsync(Guid viewerId, Guid subjectId, CancellationToken ct = default)
    {
        if (viewerId == subjectId)
            return true;

        var viewerIds = await GetWorkspaceIdsAsync(viewerId, ct);
        var subjectIds = await GetWorkspaceIdsAsync(subjectId, ct);
        return viewerIds.Intersect(subjectIds).Any();
    }

    public Task InvalidateCanViewUserInfoAsync(Guid userId, CancellationToken ct = default) =>
        cache.RemoveAsync(WorkspaceIdsKey(userId), token: ct).AsTask();

    public Task<List<Guid>> GetAccessibleWorkspaceIdsAsync(Guid userId, CancellationToken ct = default) =>
        GetWorkspaceIdsAsync(userId, ct);

    private Task<List<Guid>> GetWorkspaceIdsAsync(Guid userId, CancellationToken ct) =>
        cache.GetOrSetAsync<List<Guid>>(
            WorkspaceIdsKey(userId),
            (_, token) => _db.FetchWorkspaceIdsFromDbAsync(userId, token),
            options => options.SetDuration(WorkspaceIdsTtl).SetFailSafe(false),
            token: ct
        ).AsTask();

    // ---- Writes that are not cached reads ----

    public Task<EnsureDefaultWorkspaceResult> EnsureDefaultUserWorkspaceAsync(Guid userId, CancellationToken ct = default) =>
        _db.EnsureDefaultUserWorkspaceAsync(userId, ct);

    /// <summary>
    /// The only class that talks to the database for workspaces. The cached methods above call these. A
    /// Dapper version replaces this class's bodies and leaves the cached methods unchanged.
    /// </summary>
    private sealed class QueryOnly(DataContext context, ICryptoService crypto, ILogger<WorkspaceQuery> logger)
    {
        public async Task<List<WorkspaceDto>> FetchWorkspacesFromDbAsync(Guid userId, CancellationToken ct)
        {
            var workspaces = await context.Workspaces
                .AsNoTracking()
                .Where(w => w.OwnerId == userId
                    || w.WorkspaceAccess!.Any(wa =>
                        wa.UserId == userId))
                // Stable order: an UPDATE writes a new row version in Postgres, so without this
                // a workspace that was just renamed or shared moves around in the list.
                .OrderBy(w => w.CreatedAt)
                .ThenBy(w => w.Id)
                .Select(w => new
                {
                    w.Id,
                    w.Name,
                    w.DataKey,
                    w.Publicity,
                    w.OwnerId,
                    Access = w.WorkspaceAccess!
                        .Where(wa => wa.UserId == userId)
                        .Select(wa => (WorkspacePermission?)wa.Permission)
                        .FirstOrDefault(),
                    BoardCount = w.Boards!.Count,
                    NumberOfMembers = w.WorkspaceAccess!.Count(wa => wa.Permission != WorkspacePermission.Owner),
                    w.CreatedAt,
                    w.UpdatedAt
                })
                .ToListAsync(ct);

            return
            [
                .. workspaces.Select(w => new WorkspaceDto
                {
                    Id = w.Id,
                    Name = crypto.Decrypt(w.Name, w.DataKey),
                    Publicity = w.Publicity,
                    Access = w.Access ?? (w.OwnerId == userId ? WorkspacePermission.Owner : WorkspacePermission.Read),
                    BoardCount = w.BoardCount,
                    NumberOfMembers = w.NumberOfMembers,
                    CreatedAt = w.CreatedAt,
                    UpdatedAt = w.UpdatedAt,
                })
            ];
        }

        public async Task<Dictionary<Guid, EmailNotificationInterval>> FetchEmailIntervalsFromDbAsync(
            Guid userId,
            CancellationToken ct) =>
            await context.WorkspaceAccesses
                .AsNoTracking()
                .Where(wa => wa.UserId == userId)
                .Select(wa => new { wa.WorkspaceId, wa.EmailInterval })
                .ToDictionaryAsync(wa => wa.WorkspaceId, wa => wa.EmailInterval, ct);

        public async Task<List<Guid>> GetWorkspaceMemberUserIdsAsync(Guid workspaceId, CancellationToken ct) =>
            await context.WorkspaceAccesses
                .AsNoTracking()
                .Where(wa => wa.WorkspaceId == workspaceId)
                .Select(wa => wa.UserId)
                .ToListAsync(ct);

        public async Task<List<Guid>> GetAccessWorkspaceIdsForUserAsync(Guid userId, CancellationToken ct)
        {
            var memberWorkspaceIds = await context.WorkspaceAccesses
                .AsNoTracking()
                .Where(wa => wa.UserId == userId)
                .Select(wa => wa.WorkspaceId)
                .ToListAsync(ct);

            var ownedWorkspaceIds = await context.Workspaces
                .AsNoTracking()
                .Where(w => w.OwnerId == userId)
                .Select(w => w.Id)
                .ToListAsync(ct);

            return memberWorkspaceIds.Concat(ownedWorkspaceIds).Distinct().ToList();
        }

        public async Task<List<WorkspaceAccessDto>> FetchWorkspaceAccessRowsFromDbAsync(
            Guid workspaceId,
            CancellationToken ct)
        {
            var workspaceExists = await context.Workspaces
                .AsNoTracking()
                .AnyAsync(w => w.Id == workspaceId, ct);

            if (!workspaceExists)
                return [];

            // A left join, because access rows have no foreign key to the user: a missing account shows no name.
            var rows = await (
                from wa in context.WorkspaceAccesses.AsNoTracking()
                where wa.WorkspaceId == workspaceId
                join user in context.Users.AsNoTracking()
                    on wa.UserId equals user.Id into users
                from user in users.DefaultIfEmpty()
                select new
                {
                    wa.UserId,
                    wa.WorkspaceId,
                    wa.Permission,
                    DisplayName = user == null ? null : user.DisplayName,
                    DataKey = user == null ? null : user.DataKey,
                    AvatarColor = user == null ? null : user.AvatarColor,
                })
                .ToListAsync(ct);

            // Display names are encrypted, so they can only be mapped once the rows are in memory.
            return rows.Select(row => new WorkspaceAccessDto
            {
                Id = row.UserId,
                UserId = row.UserId,
                WorkspaceId = row.WorkspaceId,
                Permission = row.Permission,
                Username = row.DisplayName is null || row.DataKey is null
                    ? string.Empty
                    : UserProfileCrypto.DecryptDisplayName(row.DisplayName, row.DataKey, crypto),
                AvatarColor = row.AvatarColor != null ? ColorDto.FromEntity(row.AvatarColor) : null,
            }).ToList();
        }

        public async Task<List<WorkspaceInviteDto>> FetchWorkspaceInvitesFromDbAsync(Guid workspaceId, CancellationToken ct)
        {
            var invites = await context.WorkspaceInvites
                .AsNoTracking()
                .Where(i => i.WorkspaceId == workspaceId)
                .Select(i => new WorkspaceInviteDto
                {
                    Id = i.Id,
                    // Every access change invalidates this list, so the check stays current.
                    OwnerId = i.OwnerId == i.Workspace.OwnerId
                        || i.Workspace.WorkspaceAccess!.Any(a => a.UserId == i.OwnerId)
                            ? i.OwnerId
                            : null,
                    WorkspaceId = i.WorkspaceId,
                    DefaultPermission = i.DefaultPermission,
                    Expiration = i.Expiration,
                    RedeemedAt = i.RedeemedAt,
                })
                .ToListAsync(ct);

            return invites
                .OrderBy(i => i.RedeemedAt != null)
                .ThenBy(i => i.Expiration)
                .ToList();
        }

        public async Task<bool> EnsureWorkspaceOwnerAccessAsync(WorkspaceMember member, CancellationToken ct) =>
            await WorkspaceOwnerAccess.EnsureOwnerAccessAsync(context, member.OwnerId, member.WorkspaceId, ct);

        public async Task<string?> FetchWorkspaceNameFromDbAsync(Guid workspaceId, CancellationToken ct)
        {
            var workspace = await context.Workspaces
                .AsNoTracking()
                .Where(w => w.Id == workspaceId)
                .Select(w => new { w.Name, w.DataKey })
                .FirstOrDefaultAsync(ct);
            return workspace is null ? null : crypto.Decrypt(workspace.Name, workspace.DataKey);
        }

        public async Task<byte[]?> FetchWorkspaceDataKeyFromDbAsync(Guid workspaceId, CancellationToken ct) =>
            await context.Workspaces
                .AsNoTracking()
                .Where(w => w.Id == workspaceId)
                .Select(w => w.DataKey)
                .FirstOrDefaultAsync(ct);

        public async Task<WorkspaceSettingsDto> FetchWorkspaceSettingsFromDbAsync(Guid workspaceId, CancellationToken ct)
        {
            var settings = await context.WorkspaceSettings
                .AsNoTracking()
                .Where(s => s.WorkspaceId == workspaceId)
                .Select(s => new WorkspaceSettingsDto
                {
                    Id = s.Id,
                    CompletedOnboarding = s.CompletedOnboarding,
                    Preferences = s.Preferences,
                    LogRetentionDays = s.LogRetentionDays,
                })
                .FirstOrDefaultAsync(ct);

            if (settings != null)
                return settings;

            var newSettings = new WorkspaceSettings
            {
                Id = Guid.CreateVersion7(),
                WorkspaceId = workspaceId,
                Preferences = new WorkspacePreferences(),
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow,
            };

            context.WorkspaceSettings.Add(newSettings);
            await context.SaveChangesAsync(ct);
            return WorkspaceSettingsDto.FromEntity(newSettings);
        }

        public async Task<int> GetOwnedWorkspaceCountAsync(Guid ownerId, CancellationToken ct) =>
            await context.Workspaces
                .AsNoTracking()
                .Where(w => w.OwnerId == ownerId)
                .CountAsync(ct);

        public async Task<List<Guid>> FetchWorkspaceIdsFromDbAsync(Guid userId, CancellationToken ct) =>
            await context.Workspaces
                .AsNoTracking()
                .Where(w => w.OwnerId == userId
                    || w.WorkspaceAccess!.Any(wa => wa.UserId == userId))
                .Select(w => w.Id)
                .ToListAsync(ct);

        public async Task<EnsureDefaultWorkspaceResult> EnsureDefaultUserWorkspaceAsync(Guid userId, CancellationToken ct)
        {
            await using var transaction = await context.Database.BeginTransactionAsync(
                IsolationLevel.Serializable, ct);
            try
            {
                if (await context.Workspaces.AnyAsync(w => w.OwnerId == userId, ct))
                {
                    await transaction.CommitAsync(ct);
                    return EnsureDefaultWorkspaceResult.AlreadyExisted;
                }

                await AddDefaultWorkspaceEntitiesAsync(userId, ct);
                await context.SaveChangesAsync(ct);
                await transaction.CommitAsync(ct);
                return EnsureDefaultWorkspaceResult.Created;
            }
            catch (Exception ex) when (PostgresConcurrency.IsSerializationFailure(ex) || ex is DbUpdateException)
            {
                await transaction.RollbackAsync(ct);
                if (await UserHasWorkspaceAsync(userId, ct))
                    return EnsureDefaultWorkspaceResult.AlreadyExisted;

                if (ex is DbUpdateException dbEx)
                {
                    logger.LogWarning(dbEx, "EnsureDefaultUserWorkspace failed for {UserId}", userId);
                }
                else
                {
                    logger.LogWarning(ex, "EnsureDefaultUserWorkspace serialization conflict for {UserId}", userId);
                }

                return EnsureDefaultWorkspaceResult.Failed;
            }
            catch (Exception ex)
            {
                await transaction.RollbackAsync(ct);
                logger.LogError(ex, "EnsureDefaultUserWorkspace unexpected error for {UserId}", userId);
                throw;
            }
        }

        private async Task<bool> UserHasWorkspaceAsync(Guid userId, CancellationToken ct) =>
            await context.Workspaces.AnyAsync(w => w.OwnerId == userId, ct);

        private async Task AddDefaultWorkspaceEntitiesAsync(Guid userId, CancellationToken ct)
        {
            var workspaceId = Guid.CreateVersion7();
            var dataKey = crypto.CreateDataKey();

            await context.Workspaces.AddAsync(new Workspace
            {
                Id = workspaceId,
                OwnerId = userId,
                // Must match boardTemplates.setup.defaultWorkspaceName in the frontend english.ts.
                Name = crypto.Encrypt("Standard Workspace", dataKey),
                DataKey = dataKey,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow,
            }, ct);

            await context.WorkspaceSettings.AddAsync(new WorkspaceSettings
            {
                Id = Guid.CreateVersion7(),
                WorkspaceId = workspaceId,
                Preferences = new WorkspacePreferences(),
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow,
            }, ct);
        }
    }
}
