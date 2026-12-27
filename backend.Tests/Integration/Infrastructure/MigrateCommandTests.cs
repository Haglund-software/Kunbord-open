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
        Assert.Equal([BoardChainConstraint.Name, ItemChainConstraint.Name], constraints.Order());

        Assert.Equal(0, await MigrateCommand.RunAsync(services, NullLogger.Instance, ct));
        Assert.Equal(applied, await context.Database.GetAppliedMigrationsAsync(ct));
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
        var changed = await AddUserAsync("changed", itemCount: false, descriptions: true, striped: false, table: true);
        // Never changed any of them.
        var unchanged = await AddUserAsync("unchanged", itemCount: true, descriptions: true, striped: true, table: false);
        // The row is only created when the app is first opened.
        var withoutPreferences = await AddUserAsync("new");
        var own = await AddWorkspaceAsync(changed);
        var shared = await AddWorkspaceAsync(unchanged, unchanged, changed, withoutPreferences);
        await AddWorkspaceAsync(unchanged);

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

        async Task<Guid> AddUserAsync(
            string name, bool? itemCount = null, bool descriptions = true, bool striped = true, bool table = false)
        {
            var user = new User { Id = Guid.NewGuid() };
            var crypto = services.GetRequiredService<ICryptoService>();
            UserProfileCrypto.InitializeProfile(user, name, $"{name}@example.com", crypto);
            await context.Database.ExecuteSqlAsync($"""
                INSERT INTO "AspNetUsers" ("Id", "UserName", "NormalizedUserName", "Email", "NormalizedEmail",
                                           "EmailConfirmed", "PhoneNumberConfirmed", "TwoFactorEnabled",
                                           "LockoutEnabled", "AccessFailedCount", "DataKey", "DisplayName",
                                           "DisplayNameHash")
                VALUES ({user.Id}, {user.UserName}, {user.UserName!.ToUpperInvariant()}, {user.Email},
                        {user.NormalizedEmail}, TRUE, FALSE, FALSE, TRUE, 0,
                        {user.DataKey}, {user.DisplayName}, {user.DisplayNameHash})
                """, ct);
            if (itemCount is not null)
                await context.Database.ExecuteSqlAsync($"""
                    INSERT INTO "UserPreferences" ("Id", "OwnerId", "ShowItemCount", "ShowBoardDescriptions",
                                                   "StripedBoards", "EnableBoardTableView")
                    VALUES ({Guid.NewGuid()}, {user.Id}, {itemCount.Value}, {descriptions}, {striped}, {table})
                    """, ct);
            return user.Id;
        }

        async Task<Guid> AddWorkspaceAsync(Guid ownerId, params Guid[] members)
        {
            var id = Guid.NewGuid();
            var dataKey = services.GetRequiredService<ICryptoService>().CreateDataKey();
            await context.Database.ExecuteSqlAsync($"""
                INSERT INTO "Workspaces" ("Id", "OwnerId", "Name", "DataKey") VALUES ({id}, {ownerId}, 'x', {dataKey})
                """, ct);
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
        var existing = await AddUserAsync("existing");

        Assert.Equal(0, await MigrateCommand.RunAsync(services, NullLogger.Instance, ct));
        // The same insert, which doesn't name the new columns.
        var added = await AddUserAsync("added");

        var accounts = await context.Users.AsNoTracking()
            .ToDictionaryAsync(u => u.Id, u => (u.CanUseAi, u.CanCreateWorkspaces), ct);
        Assert.Equal((true, true), accounts[existing]);
        Assert.Equal((false, true), accounts[added]);
        Assert.True((await context.InstanceSettings.AsNoTracking().SingleAsync(ct)).AiEnabled);

        async Task<Guid> AddUserAsync(string name)
        {
            var user = new User { Id = Guid.NewGuid() };
            var crypto = services.GetRequiredService<ICryptoService>();
            UserProfileCrypto.InitializeProfile(user, name, $"{name}@example.com", crypto);
            await context.Database.ExecuteSqlAsync($"""
                INSERT INTO "AspNetUsers" ("Id", "UserName", "NormalizedUserName", "Email", "NormalizedEmail",
                                           "EmailConfirmed", "PhoneNumberConfirmed", "TwoFactorEnabled",
                                           "LockoutEnabled", "AccessFailedCount", "DataKey", "DisplayName",
                                           "DisplayNameHash")
                VALUES ({user.Id}, {user.UserName}, {user.UserName!.ToUpperInvariant()}, {user.Email},
                        {user.NormalizedEmail}, TRUE, FALSE, FALSE, TRUE, 0,
                        {user.DataKey}, {user.DisplayName}, {user.DisplayNameHash})
                """, ct);
            return user.Id;
        }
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
