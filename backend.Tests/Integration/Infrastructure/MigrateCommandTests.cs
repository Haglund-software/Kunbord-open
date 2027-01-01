using backend.Authorization;
using backend.Data;
using backend.Jobs;
using backend.Models;
using backend.Services;
using backend.Startup;
using backend.Tests.Integration.Fixtures;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;
using Xunit;

namespace backend.Tests.Integration.Infrastructure;

/// <summary>
/// Runs every real migration on an empty database, as a new installation does. The other integration tests build
/// their schema from the model and never run migrations.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class MigrateCommandTests(PostgresIntegrationFixture fixture)
{
    private const string BeforeUserReferences = "20261227145029_AddGlobalPermissions";
    private const string BeforeOwnerMemberships = "20261227170307_AddUserReferences";

    [Fact]
    public async Task EmptyDatabase_GetsEveryMigration_AndASecondRunChangesNothing()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var services = CreateServices(await CreateEmptyDatabaseAsync(ct));

        Assert.Equal(0, await MigrateCommand.RunAsync(services, NullLogger.Instance, ct));

        await using var scope = services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();
        var applied = (await context.Database.GetAppliedMigrationsAsync(ct)).ToList();
        Assert.Equal(context.Database.GetMigrations(), applied);
        Assert.NotEmpty(await context.Colors.ToListAsync(ct));

        // What EF can't scaffold (DatabaseObjects): easy to lose when the migrations are regenerated.
        var functions = await context.Database
            .SqlQuery<string>($"SELECT proname::text AS \"Value\" FROM pg_proc WHERE pronamespace = 'public'::regnamespace")
            .ToListAsync(ct);
        Assert.Equal(DatabaseObjects.UpSql.Count(sql => sql.Contains("CREATE OR REPLACE FUNCTION")), functions.Count);
        var constraints = await context.Database
            .SqlQuery<string>($"SELECT conname::text AS \"Value\" FROM pg_constraint WHERE condeferrable")
            .ToListAsync(ct);
        Assert.Equal(
            new[] { BoardChainConstraint.Name, ItemChainConstraint.Name, WorkspaceOwnerConstraint.Name }.Order(),
            constraints.Order());
        Assert.Equal([DataContext.EmailEncryptedConstraint], await UnvalidatedConstraintsAsync(context, ct));

        Assert.Equal(0, await MigrateCommand.RunAsync(services, NullLogger.Instance, ct));
        Assert.Equal(applied, await context.Database.GetAppliedMigrationsAsync(ct));
    }

    /// <summary>
    /// The migrations have their own copies of the SQL in DatabaseObjects, and only the tests run that list. So a change to it
    /// without a migration would reach no real database.
    /// </summary>
    [Fact]
    public async Task DatabaseObjects_ChangeNothingInAMigratedDatabase()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var services = CreateServices(await CreateEmptyDatabaseAsync(ct));
        await using var scope = services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<DataContext>().Database;
        await database.MigrateAsync(ct);
        var migrated = await DefinitionsAsync();

        foreach (var sql in DatabaseObjects.UpSql)
            await database.ExecuteSqlRawAsync(sql, ct);

        Assert.Equal(migrated, await DefinitionsAsync());

        Task<List<string>> DefinitionsAsync() => database
            .SqlQuery<string>($"""
                SELECT pg_get_functiondef(oid) AS "Value" FROM pg_proc WHERE pronamespace = 'public'::regnamespace
                UNION ALL
                SELECT conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint
                WHERE connamespace = 'public'::regnamespace
                UNION ALL
                SELECT indexdef FROM pg_indexes WHERE schemaname = 'public'
                ORDER BY 1
                """)
            .ToListAsync(ct);
    }

    /// <summary>
    /// Up to 0.1.0, InitialCreate also created the functions that jobs/ called. It no longer does, so this creates them the
    /// way an existing installation has them, with the role's grant.
    /// </summary>
    [Fact]
    public async Task ExistingDatabase_LosesTheOldPurgeFunctions_SoTheirRoleCanBeDropped()
    {
        var ct = TestContext.Current.CancellationToken;
        var connectionString = await CreateEmptyDatabaseAsync(ct);
        await using var services = CreateServices(connectionString);
        await using var scope = services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<DataContext>().Database;
        await database.MigrateAsync("20261226173854_AddJobRuns", ct);
        var role = $"jobs_{Guid.NewGuid():N}";
        await ExecuteAsync(connectionString, $"CREATE ROLE {role}", ct);
        foreach (var function in (string[])
            ["purge_workspace_logs", "purge_notifications", "purge_workspace_invites", "purge_ai_usage_counters"])
        {
            await ExecuteAsync(connectionString, $"""
                CREATE FUNCTION public.{function}(p_batch int DEFAULT 5000) RETURNS bigint LANGUAGE sql AS 'SELECT 0::bigint';
                GRANT EXECUTE ON FUNCTION public.{function}(int) TO {role};
                """, ct);
        }

        Assert.Equal(0, await MigrateCommand.RunAsync(services, NullLogger.Instance, ct));

        Assert.Empty(await database
            .SqlQuery<string>($"SELECT proname::text AS \"Value\" FROM pg_proc WHERE proname LIKE 'purge\\_%'")
            .ToListAsync(ct));
        // Fails while the role still has a grant on anything.
        await ExecuteAsync(connectionString, $"DROP ROLE {role}", ct);
    }

    /// <summary>
    /// What boards show was one choice per user, in UserPreferences, and is now one per user and workspace. Raw SQL,
    /// because the model no longer matches the old tables.
    /// </summary>
    [Fact]
    public async Task ExistingBoardChoices_AreCopiedToEveryWorkspaceTheUserIsIn()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var services = CreateServices(await CreateEmptyDatabaseAsync(ct));
        await using var scope = services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();
        await context.Database.MigrateAsync("20261226201716_DropPurgeFunctions", ct);

        // Changed three of them, and owns a private workspace without an access row.
        var changed = await AddUserWithChoicesAsync("changed", itemCount: false, descriptions: true, striped: false, table: true);
        // Never changed any of them.
        var unchanged = await AddUserWithChoicesAsync("unchanged", itemCount: true, descriptions: true, striped: true, table: false);
        // The row is only created when the app is first opened.
        var withoutPreferences = await AddUserAsync(scope.ServiceProvider, "new");
        var own = await AddWorkspaceAsync(scope.ServiceProvider, changed);
        var shared = await AddSharedWorkspaceAsync(unchanged, unchanged, changed, withoutPreferences);
        await AddWorkspaceAsync(scope.ServiceProvider, unchanged);

        Assert.Equal(0, await MigrateCommand.RunAsync(services, NullLogger.Instance, ct));

        var copied = await context.UserWorkspaceSettings.AsNoTracking().ToListAsync(ct);
        Assert.Equal(
            new[] { own, shared }.Order(),
            copied.Select(s => s.WorkspaceId).Order());
        Assert.All(copied, settings =>
        {
            Assert.Equal(changed, settings.UserId);
            Assert.False(settings.ShowItemCount);
            Assert.True(settings.ShowBoardDescriptions);
            Assert.False(settings.StripedBoards);
            Assert.True(settings.ShowBoardTableSwitch);
        });

        async Task<Guid> AddUserWithChoicesAsync(string name, bool itemCount, bool descriptions, bool striped, bool table)
        {
            var id = await AddUserAsync(scope.ServiceProvider, name);
            await context.Database.ExecuteSqlAsync($"""
                INSERT INTO "UserPreferences" ("Id", "OwnerId", "ShowItemCount", "ShowBoardDescriptions",
                                               "StripedBoards", "EnableBoardTableView")
                VALUES ({Guid.NewGuid()}, {id}, {itemCount}, {descriptions}, {striped}, {table})
                """, ct);
            return id;
        }

        async Task<Guid> AddSharedWorkspaceAsync(Guid ownerId, params Guid[] members)
        {
            var id = await AddWorkspaceAsync(scope.ServiceProvider, ownerId, publicity: 1);
            foreach (var userId in members)
            {
                var permission = (int)(userId == ownerId ? WorkspacePermission.Owner : WorkspacePermission.Read);
                await context.Database.ExecuteSqlAsync($"""
                    INSERT INTO "WorkspaceAccesses" ("UserId", "WorkspaceId", "Permission")
                    VALUES ({userId}, {id}, {permission})
                    """, ct);
            }
            return id;
        }
    }

    /// <summary>
    /// People who had an account before the global permissions keep AI and creating workspaces; the columns' defaults are
    /// for new accounts.
    /// </summary>
    [Fact]
    public async Task ExistingAccounts_KeepAiAndCreatingWorkspaces_WhileNewOnesStartWithoutAi()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var services = CreateServices(await CreateEmptyDatabaseAsync(ct));
        await using var scope = services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();
        await context.Database.MigrateAsync("20261227102901_DropGlobalBoardChoices", ct);
        var existing = await AddUserAsync(scope.ServiceProvider, "existing");

        Assert.Equal(0, await MigrateCommand.RunAsync(services, NullLogger.Instance, ct));
        // The same insert, which doesn't name the new columns.
        var added = await AddUserAsync(scope.ServiceProvider, "added");

        var accounts = await context.Users.AsNoTracking()
            .ToDictionaryAsync(u => u.Id, u => (u.CanUseAi, u.CanCreateWorkspaces), ct);
        Assert.Equal((true, true), accounts[existing]);
        Assert.Equal((false, true), accounts[added]);
        Assert.True((await context.InstanceSettings.AsNoTracking().SingleAsync(ct)).AiEnabled);
    }

    /// <summary>
    /// Rows that only the app's own code kept right: ids of accounts that are gone, numbers the enums don't have, and an
    /// account with several roles. The migration repairs them, because Compose runs it with nobody watching.
    /// </summary>
    [Fact]
    public async Task ExistingRows_AreRepaired_BeforeTheKeysAndChecksAreAdded()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var services = CreateServices(await CreateEmptyDatabaseAsync(ct));
        await using var scope = services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();
        await context.Database.MigrateAsync(BeforeUserReferences, ct);

        var owner = await AddUserAsync(scope.ServiceProvider, "owner");
        var member = await AddUserAsync(scope.ServiceProvider, "member");
        var oddMember = await AddUserAsync(scope.ServiceProvider, "odd");
        var gone = Guid.NewGuid();
        await AddRolesAsync(owner, InstanceRoles.MemberId, InstanceRoles.OwnerId, InstanceRoles.AdminId);
        await AddRolesAsync(member, InstanceRoles.MemberId, InstanceRoles.AdminId);

        var workspace = await AddWorkspaceAsync(scope.ServiceProvider, owner, publicity: 1);
        var oddWorkspace = await AddWorkspaceAsync(scope.ServiceProvider, owner, publicity: 9);
        await AddAccessAsync(workspace, member, permission: 2, emailInterval: 24);
        await AddAccessAsync(workspace, oddMember, permission: 42, emailInterval: 5);
        await AddAccessAsync(workspace, gone, permission: 1, emailInterval: 0);
        var invite = await AddInviteAsync(owner, permission: 42);
        await AddInviteAsync(gone, permission: 0);

        var board = Guid.NewGuid();
        await context.Database.ExecuteSqlAsync($"""
            INSERT INTO "Boards" ("Id", "Name", "WorkspaceId") VALUES ({board}, 'x', {workspace})
            """, ct);
        var item = await AddItemAsync(previous: null, priority: 5, member);
        var oddItem = await AddItemAsync(previous: item, priority: 99, gone);
        var archive = Guid.NewGuid();
        await context.Database.ExecuteSqlAsync($"""
            INSERT INTO "WorkspaceArchives" ("Id", "WorkspaceId") VALUES ({archive}, {workspace})
            """, ct);
        var archived = await AddArchivedItemAsync(priority: 1, member, owner);
        var oddArchived = await AddArchivedItemAsync(priority: -1, gone, gone);

        var log = await AddLogAsync(owner, member);
        var oddLog = await AddLogAsync(gone, gone);
        var notification = await AddNotificationAsync(member, owner);
        var fromNobody = await AddNotificationAsync(member, gone);
        await AddNotificationAsync(gone, owner);
        await context.Database.ExecuteSqlAsync($"""
            INSERT INTO "UserPreferences" ("Id", "OwnerId", "Locale", "Theme")
            VALUES ({Guid.NewGuid()}, {owner}, 1, 2), ({Guid.NewGuid()}, {member}, 7, 8)
            """, ct);

        Assert.Equal(0, await MigrateCommand.RunAsync(services, NullLogger.Instance, ct));

        Assert.Equal(
            new Dictionary<Guid, Guid> { [owner] = InstanceRoles.OwnerId, [member] = InstanceRoles.AdminId },
            await context.UserRoles.AsNoTracking().ToDictionaryAsync(r => r.UserId, r => r.RoleId, ct));

        Assert.Equal(
            new Dictionary<Guid, WorkspacePublicity>
            {
                [workspace] = (WorkspacePublicity)1,
                [oddWorkspace] = WorkspacePublicity.Private,
            },
            await context.Workspaces.AsNoTracking().ToDictionaryAsync(w => w.Id, w => w.Publicity, ct));

        // Besides the owner's own.
        var accesses = await context.WorkspaceAccesses.AsNoTracking()
            .Where(a => a.UserId != owner)
            .ToDictionaryAsync(a => (a.WorkspaceId, a.UserId), ct);
        Assert.Equal(2, accesses.Count);
        var access = accesses[(workspace, member)];
        Assert.Equal((2, 24), ((int)access.Permission, (int)access.EmailInterval));
        Assert.NotNull(access.LastNotificationEmailAt);
        var oddAccess = accesses[(workspace, oddMember)];
        Assert.Equal((WorkspacePermission.Read, 0), (oddAccess.Permission, (int)oddAccess.EmailInterval));
        Assert.Null(oddAccess.LastNotificationEmailAt);

        var keptInvite = await context.WorkspaceInvites.AsNoTracking().SingleAsync(ct);
        Assert.Equal((invite, WorkspacePermission.Read), (keptInvite.Id, keptInvite.DefaultPermission));

        var items = await context.Items.AsNoTracking().ToDictionaryAsync(i => i.Id, i => (i.Priority, i.AssigneeUserId), ct);
        Assert.Equal(((ItemPriority)5, member), items[item]);
        Assert.Equal((ItemPriority.None, null), items[oddItem]);
        var archivedItems = await context.ArchivedItems.AsNoTracking()
            .ToDictionaryAsync(i => i.Id, i => (i.Priority, i.AssigneeUserId, i.ArchivedByUserId), ct);
        Assert.Equal(((ItemPriority)1, member, owner), archivedItems[archived]);
        Assert.Equal((ItemPriority.None, null, null), archivedItems[oddArchived]);

        var logs = await context.WorkspaceLogs.AsNoTracking()
            .ToDictionaryAsync(l => l.Id, l => (l.ActorUserId, l.SubjectUserId), ct);
        Assert.Equal((owner, member), logs[log]);
        Assert.Equal((null, null), logs[oddLog]);
        Assert.Equal(
            new Dictionary<Guid, Guid?> { [notification] = owner, [fromNobody] = null },
            await context.Notifications.AsNoTracking().ToDictionaryAsync(n => n.Id, n => n.ActorUserId, ct));

        var preferences = await context.UserPreferences.AsNoTracking()
            .ToDictionaryAsync(p => p.OwnerId, p => ((int)p.Locale, (int)p.Theme), ct);
        Assert.Equal((1, 2), preferences[owner]);
        Assert.Equal((0, 0), preferences[member]);

        Assert.Equal([DataContext.EmailEncryptedConstraint], await UnvalidatedConstraintsAsync(context, ct));

        Task AddRolesAsync(Guid userId, params Guid[] roleIds) => context.Database.ExecuteSqlAsync($"""
            INSERT INTO "AspNetUserRoles" ("UserId", "RoleId") SELECT {userId}, unnest({roleIds})
            """, ct);

        Task AddAccessAsync(Guid workspaceId, Guid userId, int permission, int emailInterval) =>
            context.Database.ExecuteSqlAsync($"""
                INSERT INTO "WorkspaceAccesses" ("UserId", "WorkspaceId", "Permission", "EmailInterval",
                                                 "LastNotificationEmailAt")
                VALUES ({userId}, {workspaceId}, {permission}, {emailInterval}, now())
                """, ct);

        async Task<Guid> AddInviteAsync(Guid ownerId, int permission)
        {
            var id = Guid.NewGuid();
            await context.Database.ExecuteSqlAsync($"""
                INSERT INTO "WorkspaceInvites" ("Id", "OwnerId", "WorkspaceId", "DefaultPermission", "Hash", "Expiration")
                VALUES ({id}, {ownerId}, {workspace}, {permission}, {id.ToString("N")}, now() + interval '1 day')
                """, ct);
            return id;
        }

        async Task<Guid> AddItemAsync(Guid? previous, int priority, Guid assignee)
        {
            var id = Guid.NewGuid();
            await context.Database.ExecuteSqlAsync($"""
                INSERT INTO "Items" ("Id", "Name", "Description", "Priority", "Variant", "EditCount", "MovedCount",
                                     "DifferentBoardCount", "BoardId", "Props", "PreviousItem", "AssigneeUserId")
                VALUES ({id}, 'x', '', {priority}, 0, 0, 0, 0, {board}, jsonb_build_object(), {previous}, {assignee})
                """, ct);
            return id;
        }

        async Task<Guid> AddArchivedItemAsync(int priority, Guid assignee, Guid archivedBy)
        {
            var id = Guid.NewGuid();
            await context.Database.ExecuteSqlAsync($"""
                INSERT INTO "ArchivedItems" ("Id", "ArchiveId", "Name", "Description", "Priority", "Variant", "EditCount",
                                             "MovedCount", "DifferentBoardCount", "ArchivedAt", "Props", "AssigneeUserId",
                                             "ArchivedByUserId")
                VALUES ({id}, {archive}, 'x', '', {priority}, 0, 0, 0, 0, now(), jsonb_build_object(), {assignee}, {archivedBy})
                """, ct);
            return id;
        }

        async Task<Guid> AddLogAsync(Guid actor, Guid subject)
        {
            var id = Guid.NewGuid();
            await context.Database.ExecuteSqlAsync($"""
                INSERT INTO "WorkspaceLogs" ("Id", "WorkspaceId", "Action", "EntityType", "Payload", "ActorUserId",
                                             "SubjectUserId")
                VALUES ({id}, {workspace}, 0, 0, '', {actor}, {subject})
                """, ct);
            return id;
        }

        async Task<Guid> AddNotificationAsync(Guid recipient, Guid actor)
        {
            var id = Guid.NewGuid();
            await context.Database.ExecuteSqlAsync($"""
                INSERT INTO "Notifications" ("Id", "OwnerId", "Kind", "Category", "ActorUserId")
                VALUES ({id}, {recipient}, 0, 0, {actor})
                """, ct);
            return id;
        }
    }

    /// <summary>
    /// The owner is now a member like everyone else, and only OwnerId says who owns a workspace. Before, the owner's row
    /// could be missing or say something else, and someone else's could say Owner.
    /// </summary>
    [Fact]
    public async Task ExistingOwners_BecomeMembers_AndNoRowSaysOwner()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var services = CreateServices(await CreateEmptyDatabaseAsync(ct));
        await using var scope = services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();
        await context.Database.MigrateAsync(BeforeOwnerMemberships, ct);

        var owner = await AddUserAsync(scope.ServiceProvider, "owner");
        var member = await AddUserAsync(scope.ServiceProvider, "member");
        var created = new DateTime(2026, 3, 1, 12, 0, 0, DateTimeKind.Utc);
        var joined = new DateTime(2026, 5, 1, 12, 0, 0, DateTimeKind.Utc);
        // Private, so without an owner's row, and with a row left by someone who joined as it was made private.
        var personal = await AddWorkspaceAsync(scope.ServiceProvider, owner);
        await AddAccessAsync(personal, member, permission: 1);
        // The owner's row says Read, and a member's says Owner.
        var odd = await AddWorkspaceAsync(scope.ServiceProvider, owner, publicity: 1);
        await AddAccessAsync(odd, owner, permission: 0, emailInterval: 24);
        await AddAccessAsync(odd, member, permission: 4);
        // Shared the way the app does it.
        var normal = await AddWorkspaceAsync(scope.ServiceProvider, owner, publicity: 1);
        await AddAccessAsync(normal, owner, permission: 4, emailInterval: 6);
        await AddAccessAsync(normal, member, permission: 2);
        var other = await AddWorkspaceAsync(scope.ServiceProvider, member);
        await context.Database.ExecuteSqlAsync($"""UPDATE "Workspaces" SET "CreatedAt" = {created}""", ct);

        var ownerInvite = await AddInviteAsync(permission: 4);
        var editInvite = await AddInviteAsync(permission: 1);
        await AddSettingsAsync(owner, personal);
        await AddSettingsAsync(member, personal);
        await AddSettingsAsync(owner, odd);
        await AddSettingsAsync(member, normal);
        // Not a member there.
        await AddSettingsAsync(owner, other);

        Assert.Equal(0, await MigrateCommand.RunAsync(services, NullLogger.Instance, ct));

        // The new rows date from the workspace's creation. The others keep everything but a wrong permission, except the row
        // left in the private workspace, which is gone.
        Assert.Equal(
            new Dictionary<(Guid, Guid), (WorkspacePermission, DateTime, int)>
            {
                [(personal, owner)] = (WorkspacePermission.Admin, created, 0),
                [(odd, owner)] = (WorkspacePermission.Admin, joined, 24),
                [(odd, member)] = (WorkspacePermission.Admin, joined, 0),
                [(normal, owner)] = (WorkspacePermission.Admin, joined, 6),
                [(normal, member)] = (WorkspacePermission.Delete, joined, 0),
                [(other, member)] = (WorkspacePermission.Admin, created, 0),
            },
            await context.WorkspaceAccesses.AsNoTracking().ToDictionaryAsync(
                a => (a.WorkspaceId, a.UserId), a => (a.Permission, a.JoinedAt, (int)a.EmailInterval), ct));
        Assert.Equal(
            new Dictionary<Guid, Guid> { [personal] = owner, [odd] = owner, [normal] = owner, [other] = member },
            await context.Workspaces.AsNoTracking().ToDictionaryAsync(w => w.Id, w => w.OwnerId, ct));
        Assert.Equal(
            new Dictionary<Guid, WorkspacePermission>
            {
                [ownerInvite] = WorkspacePermission.Read,
                [editInvite] = WorkspacePermission.Edit,
            },
            await context.WorkspaceInvites.AsNoTracking().ToDictionaryAsync(i => i.Id, i => i.DefaultPermission, ct));
        Assert.Equal(
            new HashSet<(Guid, Guid)> { (owner, personal), (owner, odd), (member, normal) },
            (await context.UserWorkspaceSettings.AsNoTracking().ToListAsync(ct))
                .Select(s => (s.UserId, s.WorkspaceId)).ToHashSet());
        Assert.Equal([DataContext.EmailEncryptedConstraint], await UnvalidatedConstraintsAsync(context, ct));

        foreach (var sql in (FormattableString[])
            [
                $"""UPDATE "WorkspaceAccesses" SET "Permission" = 4 WHERE "UserId" = {owner}""",
                $"""UPDATE "WorkspaceInvites" SET "DefaultPermission" = 4""",
            ])
        {
            var refused = await Assert.ThrowsAsync<PostgresException>(() => context.Database.ExecuteSqlAsync(sql, ct));
            Assert.Equal(PostgresErrorCodes.CheckViolation, refused.SqlState);
        }

        // Back to the older version, which looks for the Owner permission, and forward again.
        await context.Database.MigrateAsync(BeforeOwnerMemberships, ct);
        Assert.Equal(
            new HashSet<(Guid, Guid)> { (personal, owner), (odd, owner), (normal, owner), (other, member) },
            // Only these columns: the table doesn't have the ones of later migrations.
            (await context.WorkspaceAccesses
                .Where(a => a.Permission == WorkspacePermission.Owner)
                .Select(a => new { a.WorkspaceId, a.UserId })
                .ToListAsync(ct))
                .Select(a => (a.WorkspaceId, a.UserId)).ToHashSet());
        Assert.Equal(0, await MigrateCommand.RunAsync(services, NullLogger.Instance, ct));
        Assert.False(await context.WorkspaceAccesses.AnyAsync(a => a.Permission == WorkspacePermission.Owner, ct));

        Task AddAccessAsync(Guid workspaceId, Guid userId, int permission, int emailInterval = 0) =>
            context.Database.ExecuteSqlAsync($"""
                INSERT INTO "WorkspaceAccesses" ("UserId", "WorkspaceId", "Permission", "EmailInterval", "JoinedAt")
                VALUES ({userId}, {workspaceId}, {permission}, {emailInterval}, {joined})
                """, ct);

        async Task<Guid> AddInviteAsync(int permission)
        {
            var id = Guid.NewGuid();
            await context.Database.ExecuteSqlAsync($"""
                INSERT INTO "WorkspaceInvites" ("Id", "OwnerId", "WorkspaceId", "DefaultPermission", "Hash", "Expiration")
                VALUES ({id}, {owner}, {normal}, {permission}, {id.ToString("N")}, now() + interval '1 day')
                """, ct);
            return id;
        }

        Task AddSettingsAsync(Guid userId, Guid workspaceId) => context.Database.ExecuteSqlAsync($"""
            INSERT INTO "UserWorkspaceSettings" ("UserId", "WorkspaceId", "ShowItemCount", "ShowBoardDescriptions",
                                                 "StripedBoards", "ShowBoardTableSwitch")
            VALUES ({userId}, {workspaceId}, FALSE, FALSE, FALSE, TRUE)
            """, ct);
    }

    /// <summary>
    /// It still holds people's work, so it is neither deleted nor allowed to stop the update. Its two keys, to the account
    /// and to the owner's access row, are left unvalidated, which still refuses new ones.
    /// </summary>
    [Fact]
    public async Task AWorkspaceWhoseOwnerIsGone_IsKept_AndDoesNotStopTheUpdate()
    {
        const string ownerKey = "FK_Workspaces_AspNetUsers_OwnerId";
        var ct = TestContext.Current.CancellationToken;
        await using var services = CreateServices(await CreateEmptyDatabaseAsync(ct));
        await using var scope = services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();
        await context.Database.MigrateAsync(BeforeUserReferences, ct);
        var gone = Guid.NewGuid();
        var ownerless = await AddWorkspaceAsync(scope.ServiceProvider, gone);
        var member = await AddUserAsync(scope.ServiceProvider, "member");
        var newMember = await AddUserAsync(scope.ServiceProvider, "new");
        await context.Database.ExecuteSqlAsync($"""
            INSERT INTO "WorkspaceAccesses" ("UserId", "WorkspaceId", "Permission") VALUES ({member}, {ownerless}, 1)
            """, ct);

        Assert.Equal(0, await MigrateCommand.RunAsync(services, NullLogger.Instance, ct));

        var kept = await context.Workspaces.AsNoTracking().SingleAsync(ct);
        Assert.Equal((ownerless, gone), (kept.Id, kept.OwnerId));
        Assert.Equal(
            new[] { DataContext.EmailEncryptedConstraint, ownerKey, WorkspaceOwnerConstraint.Name }.Order(),
            (await UnvalidatedConstraintsAsync(context, ct)).Order());

        Assert.Equal(member, (await context.WorkspaceAccesses.AsNoTracking().SingleAsync(ct)).UserId);

        // Its members can go on using it, and come and go.
        Assert.Equal(1, await context.Database.ExecuteSqlAsync($"""
            UPDATE "Workspaces" SET "Name" = 'y' WHERE "Id" = {ownerless}
            """, ct));
        await context.Database.ExecuteSqlAsync($"""
            INSERT INTO "WorkspaceAccesses" ("UserId", "WorkspaceId", "Permission") VALUES ({newMember}, {ownerless}, 0)
            """, ct);
        await context.Database.ExecuteSqlAsync($"""DELETE FROM "WorkspaceAccesses" WHERE "UserId" = {newMember}""", ct);

        var refused = await Assert.ThrowsAsync<PostgresException>(() => AddWorkspaceAsync(scope.ServiceProvider, Guid.NewGuid()));
        Assert.Equal((PostgresErrorCodes.ForeignKeyViolation, ownerKey), (refused.SqlState, refused.ConstraintName));
        // An owner who exists, but without an access row.
        refused = await Assert.ThrowsAsync<PostgresException>(() => AddWorkspaceAsync(scope.ServiceProvider, member));
        Assert.Equal(
            (PostgresErrorCodes.ForeignKeyViolation, WorkspaceOwnerConstraint.Name),
            (refused.SqlState, refused.ConstraintName));

        // One of its members can take it over.
        await context.Database.ExecuteSqlAsync($"""UPDATE "Workspaces" SET "OwnerId" = {member}""", ct);
        Assert.Equal(member, (await context.Workspaces.AsNoTracking().SingleAsync(ct)).OwnerId);
    }

    [Fact]
    public async Task FailedMigration_ReturnsAnErrorExitCode()
    {
        var ct = TestContext.Current.CancellationToken;
        var connectionString = await CreateEmptyDatabaseAsync(ct);
        // A table the first migration creates, so that migration fails.
        await ExecuteAsync(connectionString, "CREATE TABLE \"Workspaces\" (\"Id\" int)", ct);
        await using var services = CreateServices(connectionString);

        Assert.Equal(1, await MigrateCommand.RunAsync(services, NullLogger.Instance, ct));
    }

    /// <summary>The host only finds an invalid setting after MIGRATE_ON_START, when the old version may no longer work.</summary>
    [Fact]
    public async Task InvalidSetting_FailsBeforeTheDatabaseChanges()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var services = CreateServices(await CreateEmptyDatabaseAsync(ct), collection => collection
            .AddOptions<RetentionOptions>()
            .Configure(retention => retention.InviteDays = -1)
            .ValidateDataAnnotations()
            .ValidateOnStart());

        Assert.Equal(1, await MigrateCommand.RunAsync(services, NullLogger.Instance, ct));

        await using var scope = services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<DataContext>().Database;
        Assert.Empty(await database.GetAppliedMigrationsAsync(ct));
    }

    /// <summary>With MIGRATE_ON_START the app serves from the same pool, so requests must not inherit the long timeout.</summary>
    [Fact]
    public async Task PooledContext_GetsItsCommandTimeoutBackAfterMigrating()
    {
        var ct = TestContext.Current.CancellationToken;
        var connectionString = await CreateEmptyDatabaseAsync(ct);
        await using var services = new ServiceCollection()
            .AddSingleton(fixture.Factory.Services.GetRequiredService<ICryptoService>())
            .AddDbContextPool<DataContext>(options =>
                options.UseNpgsql(connectionString, npgsql => npgsql.SetPostgresVersion(17, 0)))
            .BuildServiceProvider();

        Assert.Equal(0, await MigrateCommand.RunAsync(services, NullLogger.Instance, ct));

        await using var scope = services.CreateAsyncScope();
        Assert.Null(scope.ServiceProvider.GetRequiredService<DataContext>().Database.GetCommandTimeout());
    }

    [Theory]
    [InlineData(true, "migrate")]
    [InlineData(false)]
    [InlineData(false, "--urls", "http://localhost:5000")]
    public void OnlyTheMigrateArgument_RequestsIt(bool expected, params string[] args)
    {
        Assert.Equal(expected, MigrateCommand.IsRequested(args));
    }

    [Theory]
    [InlineData(null, false)]
    [InlineData("", false)]
    [InlineData("false", false)]
    [InlineData("true", true)]
    [InlineData("True", true)]
    public void MigratingOnStart_IsOffUnlessSetToTrue(string? value, bool expected)
    {
        Assert.Equal(expected, MigrateCommand.IsEnabledOnStart(OnStart(value)));
    }

    [Fact]
    public void MigratingOnStart_RefusesAValueThatIsNotTrueOrFalse()
    {
        Assert.Throws<InvalidOperationException>(() => MigrateCommand.IsEnabledOnStart(OnStart("yes")));
    }

    private static IConfiguration OnStart(string? value) => new ConfigurationBuilder()
        .AddInMemoryCollection(new Dictionary<string, string?> { [MigrateCommand.OnStartSettingName] = value })
        .Build();

    /// <summary>
    /// An account as a sign-up saves it. Raw SQL that names only the columns every version has, so it works at any
    /// migration.
    /// </summary>
    private static async Task<Guid> AddUserAsync(IServiceProvider services, string name)
    {
        var user = new User { Id = Guid.NewGuid() };
        UserProfileCrypto.InitializeProfile(
            user, name, $"{name}@example.com", services.GetRequiredService<ICryptoService>());
        await services.GetRequiredService<DataContext>().Database.ExecuteSqlAsync($"""
            INSERT INTO "AspNetUsers" ("Id", "UserName", "NormalizedUserName", "Email", "NormalizedEmail",
                                       "EmailConfirmed", "PhoneNumberConfirmed", "TwoFactorEnabled",
                                       "LockoutEnabled", "AccessFailedCount", "DataKey", "DisplayName",
                                       "DisplayNameHash")
            VALUES ({user.Id}, {user.UserName}, {user.UserName!.ToUpperInvariant()}, {user.Email},
                    {user.NormalizedEmail}, TRUE, FALSE, FALSE, TRUE, 0,
                    {user.DataKey}, {user.DisplayName}, {user.DisplayNameHash})
            """, TestContext.Current.CancellationToken);
        return user.Id;
    }

    private static async Task<Guid> AddWorkspaceAsync(IServiceProvider services, Guid ownerId, int publicity = 0)
    {
        var id = Guid.NewGuid();
        var dataKey = services.GetRequiredService<ICryptoService>().CreateDataKey();
        await services.GetRequiredService<DataContext>().Database.ExecuteSqlAsync($"""
            INSERT INTO "Workspaces" ("Id", "OwnerId", "Name", "DataKey", "Publicity")
            VALUES ({id}, {ownerId}, 'x', {dataKey}, {publicity})
            """, TestContext.Current.CancellationToken);
        return id;
    }

    private static Task<List<string>> UnvalidatedConstraintsAsync(DataContext context, CancellationToken ct) =>
        context.Database
            .SqlQuery<string>($"""
                SELECT conname::text AS "Value" FROM pg_constraint
                WHERE NOT convalidated AND connamespace = 'public'::regnamespace
                """)
            .ToListAsync(ct);

    private async Task<string> CreateEmptyDatabaseAsync(CancellationToken ct)
    {
        var name = $"migrate_{Guid.NewGuid():N}";
        await ExecuteAsync(fixture.ConnectionString, $"CREATE DATABASE {name}", ct);
        return new NpgsqlConnectionStringBuilder(fixture.ConnectionString) { Database = name }.ConnectionString;
    }

    private static async Task ExecuteAsync(string connectionString, string sql, CancellationToken ct)
    {
        await using var dataSource = NpgsqlDataSource.Create(connectionString);
        await using var command = dataSource.CreateCommand(sql);
        await command.ExecuteNonQueryAsync(ct);
    }

    private ServiceProvider CreateServices(string connectionString, Action<IServiceCollection>? configure = null)
    {
        var services = new ServiceCollection()
            .AddSingleton(fixture.Factory.Services.GetRequiredService<ICryptoService>())
            .AddDbContext<DataContext>(options =>
                options.UseNpgsql(connectionString, npgsql => npgsql.SetPostgresVersion(17, 0)));
        configure?.Invoke(services);
        return services.BuildServiceProvider();
    }
}
