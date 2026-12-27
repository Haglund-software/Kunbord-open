using System.Data;
using System.Security.Cryptography;
using System.Text.Json;
using backend.Authorization;
using backend.Data;
using backend.Models;
using backend.Services;
using Microsoft.EntityFrameworkCore;
using ZiggyCreatures.Caching.Fusion;

namespace backend.Features;

/// <summary>
/// User profile, preferences and account removal. The public read methods are cached. The database work is in
/// the private <see cref="QueryOnly"/> class.
/// </summary>
public sealed class UserQuery(
    IFusionCache cache,
    DataContext context,
    ILogger<UserQuery> logger,
    WorkspaceQuery workspaceQuery,
    ICryptoService crypto)
{
    private readonly QueryOnly _db = new(context, logger, crypto);

    private static string UserPreferencesKey(Guid ownerId) => $"user-preferences:{ownerId}";
    private static string UserInfoKey(Guid userId) => $"user-info:{userId}";
    private const string AllUsersKey = "all-users";
    private static readonly TimeSpan UserPreferencesTtl = TimeSpan.FromHours(1);
    private static readonly TimeSpan UserInfoTtl = TimeSpan.FromHours(1);
    private static readonly TimeSpan AllUsersTtl = TimeSpan.FromMinutes(10);

    // ---- Preferences ----

    public Task<UserPreferencesDto> GetUserPreferencesAsync(Guid ownerId, CancellationToken ct = default) =>
        cache.GetOrSetAsync<UserPreferencesDto>(
            UserPreferencesKey(ownerId),
            (_, token) => _db.FetchUserPreferencesFromDbAsync(ownerId, token),
            options => options.SetDuration(UserPreferencesTtl),
            token: ct
        ).AsTask();

    public async Task<UserPreferencesDto> UpdateUserPreferencesAsync(
        Guid ownerId,
        WorkspaceLocale? locale,
        AppTheme? theme,
        bool? animationsEnabled,
        bool? showItemCount,
        bool? showBoardDescriptions,
        bool? stripedBoards,
        bool? enableBoardTableView,
        CancellationToken ct = default)
    {
        var dto = await _db.UpdateUserPreferencesAsync(
            ownerId,
            locale,
            theme,
            animationsEnabled,
            showItemCount,
            showBoardDescriptions,
            stripedBoards,
            enableBoardTableView,
            ct);

        await cache.SetAsync(
            UserPreferencesKey(ownerId),
            dto,
            options => options.SetDuration(UserPreferencesTtl),
            token: ct);
        return dto;
    }

    public Task InvalidateUserPreferencesAsync(Guid ownerId, CancellationToken ct = default) =>
        cache.RemoveAsync(UserPreferencesKey(ownerId), token: ct).AsTask();

    // ---- Profile ----

    public Task<UserInfoDto?> GetUserInfoAsync(Guid userId, CancellationToken ct = default) =>
        cache.GetOrSetAsync<UserInfoDto?>(
            UserInfoKey(userId),
            (_, token) => _db.FetchUserInfoFromDbAsync(userId, token),
            options => options.SetDuration(UserInfoTtl).KeepInMemoryOnly(),
            token: ct
        ).AsTask();

    /// <summary>Null when the account no longer exists.</summary>
    public async Task<UserInfoDto?> UpdateUserInfoAsync(
        Guid userId,
        string username,
        Guid? avatarColorId,
        CancellationToken ct = default)
    {
        var dto = await _db.UpdateUserInfoAsync(userId, username, avatarColorId, ct);

        await InvalidateUserInfoAsync(userId, ct);
        await workspaceQuery.InvalidateWorkspaceAccessForUserAsync(userId, ct);

        return dto;
    }

    /// <summary>
    /// Every account on this Kunbord, the Owner first and then by name. One entry for all callers: the list is the
    /// same for everyone.
    /// </summary>
    public Task<List<UserListEntryDto>> GetAllUsersAsync(CancellationToken ct = default) =>
        cache.GetOrSetAsync<List<UserListEntryDto>>(
            AllUsersKey,
            (_, token) => _db.FetchAllUsersFromDbAsync(token),
            options => options.SetDuration(AllUsersTtl).KeepInMemoryOnly(),
            token: ct
        ).AsTask();

    /// <summary>Evicts the user's profile, and the list of all users, which holds a copy of it.</summary>
    public async Task InvalidateUserInfoAsync(Guid userId, CancellationToken ct = default)
    {
        await cache.RemoveAsync(UserInfoKey(userId), token: ct);
        await InvalidateAllUsersAsync(ct);
    }

    /// <summary>
    /// Call after creating an account or changing who has the Owner role; profile changes and deletions go through
    /// <see cref="InvalidateUserInfoAsync"/>.
    /// </summary>
    public Task InvalidateAllUsersAsync(CancellationToken ct = default) =>
        cache.RemoveAsync(AllUsersKey, token: ct).AsTask();

    // ---- Account removal ----

    /// <summary>
    /// Removes everything tied to a deleted account in one transaction, so a failure leaves nothing
    /// half-deleted and a retry simply runs again: owned workspaces (cascading to their content,
    /// members and invites), memberships in other workspaces, invite links the user created, assignments
    /// and "archived by" marks on other owners' items, the user's id on activity-log entries and on AI usage in
    /// other owners' pools, preferences, and last the user row itself (with its profile and sign-in data).
    /// Cache invalidation and realtime notifications are left to the caller, after commit.
    /// </summary>
    public Task<DeletedUserAccountResult> DeleteUserAccountAsync(Guid userId, CancellationToken ct = default) =>
        _db.DeleteUserAccountAsync(userId, ct);

    /// <summary>
    /// The only class that talks to the database for users. A Dapper version replaces these bodies.
    /// </summary>
    private sealed class QueryOnly(DataContext context, ILogger<UserQuery> logger, ICryptoService crypto)
    {
        public async Task<UserPreferencesDto> FetchUserPreferencesFromDbAsync(Guid ownerId, CancellationToken ct)
        {
            var existing = await context.UserPreferences
                .AsNoTracking()
                .Where(l => l.OwnerId == ownerId)
                .Select(l => new UserPreferencesDto
                {
                    Locale = l.Locale,
                    Theme = l.Theme,
                    AnimationsEnabled = l.AnimationsEnabled,
                    ShowItemCount = l.ShowItemCount,
                    ShowBoardDescriptions = l.ShowBoardDescriptions,
                    StripedBoards = l.StripedBoards,
                    EnableBoardTableView = l.EnableBoardTableView,
                })
                .FirstOrDefaultAsync(ct);

            if (existing != null)
                return existing;

            var created = new UserPreferences
            {
                Id = Guid.CreateVersion7(),
                OwnerId = ownerId,
            };

            context.UserPreferences.Add(created);
            try
            {
                await context.SaveChangesAsync(ct);
            }
            catch (DbUpdateException)
            {
                context.Entry(created).State = EntityState.Detached;
                var raced = await context.UserPreferences
                    .AsNoTracking()
                    .Where(l => l.OwnerId == ownerId)
                    .Select(l => new UserPreferencesDto
                    {
                        Locale = l.Locale,
                        Theme = l.Theme,
                        AnimationsEnabled = l.AnimationsEnabled,
                        ShowItemCount = l.ShowItemCount,
                        ShowBoardDescriptions = l.ShowBoardDescriptions,
                        StripedBoards = l.StripedBoards,
                        EnableBoardTableView = l.EnableBoardTableView,
                    })
                    .FirstOrDefaultAsync(ct);
                if (raced != null)
                    return raced;
                throw;
            }

            return UserPreferencesDto.FromEntity(created);
        }

        public async Task<UserPreferencesDto> UpdateUserPreferencesAsync(
            Guid ownerId,
            WorkspaceLocale? locale,
            AppTheme? theme,
            bool? animationsEnabled,
            bool? showItemCount,
            bool? showBoardDescriptions,
            bool? stripedBoards,
            bool? enableBoardTableView,
            CancellationToken ct)
        {
            var entity = await context.UserPreferences
                .FirstOrDefaultAsync(l => l.OwnerId == ownerId, ct);

            var inserted = false;
            if (entity == null)
            {
                entity = new UserPreferences
                {
                    Id = Guid.CreateVersion7(),
                    OwnerId = ownerId,
                };
                context.UserPreferences.Add(entity);
                inserted = true;
            }

            entity.Apply(
                locale,
                theme,
                animationsEnabled,
                showItemCount,
                showBoardDescriptions,
                stripedBoards,
                enableBoardTableView);

            try
            {
                await context.SaveChangesAsync(ct);
            }
            catch (DbUpdateException ex) when (inserted)
            {
                context.Entry(entity).State = EntityState.Detached;
                entity = await context.UserPreferences
                    .FirstOrDefaultAsync(l => l.OwnerId == ownerId, ct);
                if (entity == null)
                {
                    logger.LogError(ex, "Failed to update preferences for {OwnerId}", ownerId);
                    throw;
                }

                entity.Apply(
                    locale,
                    theme,
                    animationsEnabled,
                    showItemCount,
                    showBoardDescriptions,
                    stripedBoards,
                    enableBoardTableView);

                try
                {
                    await context.SaveChangesAsync(ct);
                }
                catch (DbUpdateException retryEx)
                {
                    logger.LogError(retryEx, "Failed to update preferences for {OwnerId}", ownerId);
                    throw;
                }
            }
            catch (DbUpdateException ex)
            {
                logger.LogError(ex, "Failed to update preferences for {OwnerId}", ownerId);
                throw;
            }

            return UserPreferencesDto.FromEntity(entity);
        }

        public async Task<UserInfoDto?> FetchUserInfoFromDbAsync(Guid userId, CancellationToken ct)
        {
            // Only the profile columns: the row also holds the password hash and the other sign-in data.
            var row = await context.Users
                .AsNoTracking()
                .Where(u => u.Id == userId)
                .Select(u => new { u.Id, u.DisplayName, u.DataKey, u.AvatarColor })
                .FirstOrDefaultAsync(ct);

            return row is null
                ? null
                : ToUserInfoDto(row.Id, UserProfileCrypto.DecryptDisplayName(row.DisplayName, row.DataKey, crypto), row.AvatarColor);
        }

        public async Task<List<UserListEntryDto>> FetchAllUsersFromDbAsync(CancellationToken ct)
        {
            // Only the profile columns, as in FetchUserInfoFromDbAsync, and who the Owner is.
            var rows = await context.Users
                .AsNoTracking()
                .Select(u => new
                {
                    u.Id,
                    u.DisplayName,
                    u.DataKey,
                    u.AvatarColor,
                    IsOwner = context.UserRoles.Any(r => r.UserId == u.Id && r.RoleId == InstanceRoles.OwnerId),
                })
                .ToListAsync(ct);

            // Display names are encrypted, so they can only be mapped and sorted once the rows are in memory.
            return rows
                .Select(row => new UserListEntryDto
                {
                    Id = row.Id,
                    Username = UserProfileCrypto.DecryptDisplayName(row.DisplayName, row.DataKey, crypto),
                    AvatarColor = row.AvatarColor != null ? ColorDto.FromEntity(row.AvatarColor) : null,
                    Role = row.IsOwner ? InstanceRoles.Owner : InstanceRoles.Member,
                })
                .OrderByDescending(u => u.Role == InstanceRoles.Owner)
                .ThenBy(u => u.Username, StringComparer.OrdinalIgnoreCase)
                .ThenBy(u => u.Id)
                .ToList();
        }

        public async Task<UserInfoDto?> UpdateUserInfoAsync(
            Guid userId,
            string username,
            Guid? avatarColorId,
            CancellationToken ct)
        {
            var user = await context.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
            if (user is null)
                return null;

            UserProfileCrypto.SetDisplayName(user, username, crypto);
            user.AvatarColorId = avatarColorId;
            // A new stamp, as Identity sets on its own saves: the save only succeeds if the row still has the old one,
            // and an Identity save that loaded the row before this one then fails instead of writing the old name
            // back. A lost race surfaces as a DbUpdateConcurrencyException (save_failed).
            user.ConcurrencyStamp = Guid.NewGuid().ToString();

            await context.SaveChangesAsync(ct);

            var avatarColor = avatarColorId is Guid colorId
                ? await context.Colors.AsNoTracking().FirstOrDefaultAsync(c => c.Id == colorId, ct)
                : null;
            return ToUserInfoDto(user.Id, username, avatarColor);
        }

        public async Task<DeletedUserAccountResult> DeleteUserAccountAsync(Guid userId, CancellationToken ct)
        {
            await using var transaction = await context.Database.BeginTransactionAsync(
                IsolationLevel.Serializable, ct);
            try
            {
                var ownedWorkspaceIds = await context.Workspaces
                    .Where(w => w.OwnerId == userId)
                    .Select(w => w.Id)
                    .ToListAsync(ct);

                var ownedWorkspaceMembers = await context.WorkspaceAccesses
                    .AsNoTracking()
                    .Where(wa => wa.Workspace.OwnerId == userId && wa.UserId != userId)
                    .Select(wa => new WorkspaceMemberRef(wa.WorkspaceId, wa.UserId))
                    .ToListAsync(ct);

                // Other owners' workspaces this user is still visible in: as a member, an invite creator,
                // an assignee, or the person who archived an item. A user removed earlier can still be assigned.
                var otherWorkspaceIds = new HashSet<Guid>();
                otherWorkspaceIds.UnionWith(await context.WorkspaceAccesses
                    .AsNoTracking()
                    .Where(wa => wa.UserId == userId && wa.Workspace.OwnerId != userId)
                    .Select(wa => wa.WorkspaceId)
                    .ToListAsync(ct));
                otherWorkspaceIds.UnionWith(await context.WorkspaceInvites
                    .AsNoTracking()
                    .Where(i => i.OwnerId == userId && i.Workspace.OwnerId != userId)
                    .Select(i => i.WorkspaceId)
                    .ToListAsync(ct));
                otherWorkspaceIds.UnionWith(await context.Items
                    .AsNoTracking()
                    .Where(i => i.AssigneeUserId == userId && i.Board.Workspace.OwnerId != userId)
                    .Select(i => i.Board.WorkspaceId)
                    .ToListAsync(ct));
                otherWorkspaceIds.UnionWith(await context.ArchivedItems
                    .AsNoTracking()
                    .Where(a => (a.AssigneeUserId == userId || a.ArchivedByUserId == userId)
                                && a.Archive.Workspace.OwnerId != userId)
                    .Select(a => a.Archive.WorkspaceId)
                    .ToListAsync(ct));

                await context.Items
                    .Where(i => i.AssigneeUserId == userId)
                    .ExecuteUpdateAsync(s => s.SetProperty(i => i.AssigneeUserId, (Guid?)null), ct);
                await context.ArchivedItems
                    .Where(a => a.AssigneeUserId == userId)
                    .ExecuteUpdateAsync(s => s.SetProperty(a => a.AssigneeUserId, (Guid?)null), ct);
                await context.ArchivedItems
                    .Where(a => a.ArchivedByUserId == userId)
                    .ExecuteUpdateAsync(s => s.SetProperty(a => a.ArchivedByUserId, (Guid?)null), ct);

                // Activity-log entries in other owners' workspaces stay, but anonymous. Owned workspaces' logs go
                // with the workspace (cascade). Assignee changes first: finding them relies on the ids cleared next.
                await EraseLoggedAssigneeAsync(userId, otherWorkspaceIds, ct);
                await context.WorkspaceLogs
                    .Where(l => l.ActorUserId == userId)
                    .ExecuteUpdateAsync(s => s.SetProperty(l => l.ActorUserId, (Guid?)null), ct);
                await context.WorkspaceLogs
                    .Where(l => l.SubjectUserId == userId)
                    .ExecuteUpdateAsync(s => s.SetProperty(l => l.SubjectUserId, (Guid?)null), ct);

                // AI tokens the user drew from other owners' pools move to that owner's anonymous row for the
                // workspace and month, so the owner's total (and quota) stays the same and the user's id goes. Rows
                // in the user's own pool go with the user row (cascade). One statement: the moved rows have distinct
                // (payer, month, workspace) keys.
                await context.Database.ExecuteSqlAsync($"""
                    WITH moved AS (
                      DELETE FROM "AiUsageCounters"
                      WHERE "ActorUserId" = {userId} AND "PayerUserId" <> {userId}
                      RETURNING "PayerUserId", "PeriodStart", "WorkspaceId", "InputTokens", "OutputTokens", "UpdatedAt"
                    )
                    INSERT INTO "AiUsageCounters" ("PayerUserId", "PeriodStart", "WorkspaceId", "ActorUserId",
                                                   "InputTokens", "OutputTokens", "UpdatedAt")
                    SELECT "PayerUserId", "PeriodStart", "WorkspaceId", {AiUsageCounter.DeletedAccountsActorId},
                           "InputTokens", "OutputTokens", "UpdatedAt"
                    FROM moved
                    ON CONFLICT ("PayerUserId", "PeriodStart", "WorkspaceId", "ActorUserId") DO UPDATE SET
                      "InputTokens" = "AiUsageCounters"."InputTokens" + EXCLUDED."InputTokens",
                      "OutputTokens" = "AiUsageCounters"."OutputTokens" + EXCLUDED."OutputTokens",
                      "UpdatedAt" = GREATEST("AiUsageCounters"."UpdatedAt", EXCLUDED."UpdatedAt")
                    """, ct);

                // The user's own inbox goes; their id on other people's notifications is erased.
                await context.Notifications
                    .Where(n => n.OwnerId == userId)
                    .ExecuteDeleteAsync(ct);
                await context.Notifications
                    .Where(n => n.ActorUserId == userId)
                    .ExecuteUpdateAsync(s => s.SetProperty(n => n.ActorUserId, (Guid?)null), ct);

                await context.WorkspaceInvites
                    .Where(i => i.OwnerId == userId)
                    .ExecuteDeleteAsync(ct);
                await context.WorkspaceAccesses
                    .Where(wa => wa.UserId == userId)
                    .ExecuteDeleteAsync(ct);
                await context.Workspaces
                    .Where(w => w.OwnerId == userId)
                    .ExecuteDeleteAsync(ct);

                await context.UserPreferences
                    .Where(p => p.OwnerId == userId)
                    .ExecuteDeleteAsync(ct);
                // Takes the profile with it (it is on this row), and cascades to the user's own AI usage rows, their
                // settings per workspace and the sign-in tables (roles, logins, tokens).
                await context.Users
                    .Where(u => u.Id == userId)
                    .ExecuteDeleteAsync(ct);

                await transaction.CommitAsync(ct);
                return new DeletedUserAccountResult(ownedWorkspaceIds, ownedWorkspaceMembers, otherWorkspaceIds.ToList());
            }
            catch
            {
                await transaction.RollbackAsync(ct);
                throw;
            }
        }

        /// <summary>
        /// A logged assignee change keeps both ids inside the encrypted payload, where clearing
        /// <see cref="WorkspaceLog.ActorUserId"/> can't reach. Replaces <paramref name="userId"/> there with
        /// <see cref="WorkspaceActivityLog.DeletedAccountUserId"/>. An assignee is a member when the change is
        /// logged, so only the workspaces the user is still visible in (<paramref name="visibleIn"/>), or whose log
        /// still names them as actor or subject (joining, leaving, being removed), can hold such an entry.
        /// </summary>
        private async Task EraseLoggedAssigneeAsync(Guid userId, IEnumerable<Guid> visibleIn, CancellationToken ct)
        {
            var loggedIn = await context.WorkspaceLogs
                .AsNoTracking()
                .Where(l => (l.ActorUserId == userId || l.SubjectUserId == userId) && l.Workspace.OwnerId != userId)
                .Select(l => l.WorkspaceId)
                .Distinct()
                .ToListAsync(ct);
            var workspaceIds = loggedIn.Union(visibleIn).ToList();
            if (workspaceIds.Count == 0) return;

            var entries = await context.WorkspaceLogs
                .Where(l => workspaceIds.Contains(l.WorkspaceId) && l.Action == WorkspaceLogAction.ItemUpdated)
                .ToListAsync(ct);
            if (entries.Count == 0) return;

            var dataKeys = await context.Workspaces
                .AsNoTracking()
                .Where(w => workspaceIds.Contains(w.Id))
                .ToDictionaryAsync(w => w.Id, w => w.DataKey, ct);
            foreach (var entry in entries)
            {
                var dataKey = dataKeys[entry.WorkspaceId];
                try
                {
                    var erased = WorkspaceActivityLog.WithoutAssignee(crypto.Decrypt(entry.Payload, dataKey), userId);
                    if (erased is not null)
                        entry.Payload = crypto.Encrypt(erased, dataKey);
                }
                catch (Exception ex) when (ex is CryptographicException or FormatException or JsonException)
                {
                    // One unreadable entry must not block the account's deletion; the purge removes it in time.
                    logger.LogWarning(ex, "Could not erase a deleted account from log entry {LogId}", entry.Id);
                }
            }
            await context.SaveChangesAsync(ct);
        }

        private static UserInfoDto ToUserInfoDto(Guid userId, string username, Color? avatarColor) =>
            new()
            {
                Id = userId,
                Username = username,
                AvatarColor = avatarColor != null ? ColorDto.FromEntity(avatarColor) : null,
            };
    }
}
