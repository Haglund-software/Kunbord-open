using backend.Data;
using backend.Models;
using backend.Services;
using backend.Startup;
using backend.Tests.Integration.Fixtures;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;
using Xunit;

namespace backend.Tests.Integration.Infrastructure;

/// <summary>
/// What <c>migrate</c> does to accounts that are already in the database: from before emails were encrypted, and with
/// hashes made with another <c>ENCRYPTION_BLIND_INDEX_KEY</c>.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class AccountEncryptionTests(PostgresIntegrationFixture fixture)
{
    private const string MigrationBefore = "20261223172555_AddEmailNotificationInterval";
    private const string Password = "correct horse battery";
    private const string MasterKey = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
    private const string OldKey = "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBA=";
    private const string NewKey = "CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCA=";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task ReadableEmails_AreEncrypted_AndTheAccountsStillWork()
    {
        var database = await CreateEmptyDatabaseAsync();
        await using var services = CreateServices(database, OldKey);
        var id = Guid.NewGuid();
        await using (var scope = services.CreateAsyncScope())
        {
            await scope.ServiceProvider.GetRequiredService<DataContext>()
                .GetService<IMigrator>().MigrateAsync(MigrationBefore, cancellationToken: Ct);
            await InsertReadableAccountAsync(scope.ServiceProvider, id, "sam", "Sam@Example.com", pendingEmail: "new@example.com");
        }

        Assert.Equal(0, await MigrateCommand.RunAsync(services, NullLogger.Instance, Ct));

        var row = await RowAsync(services, id);
        Assert.DoesNotContain("@", row.Email + row.NormalizedEmail + row.UserName + row.NormalizedUserName);
        await using (var scope = services.CreateAsyncScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<User>>();
            var user = await users.FindByEmailAsync("sam@example.com");
            Assert.Equal(id, user?.Id);
            Assert.Equal("Sam@Example.com", await users.GetEmailAsync(user!));
            Assert.True(await users.CheckPasswordAsync(user!, Password));
            // The same stamp: nobody is signed out.
            Assert.Equal("stamp", user!.SecurityStamp);

            var token = await scope.ServiceProvider.GetRequiredService<DataContext>().UserTokens.AsNoTracking().SingleAsync(Ct);
            Assert.DoesNotContain("@", token.Value);
            Assert.Equal("new@example.com", await users.GetAuthenticationTokenAsync(user, "Kunbord", "PendingEmail"));
            // Identity agrees with what was written, so its next save works.
            Assert.True((await users.UpdateAsync(user)).Succeeded);
        }
    }

    [Fact]
    public async Task RunningAgain_ChangesNothing()
    {
        var database = await CreateEmptyDatabaseAsync();
        await using var services = CreateServices(database, OldKey);
        Assert.Equal(0, await MigrateCommand.RunAsync(services, NullLogger.Instance, Ct));
        var id = await CreateAccountAsync(services, "sam", "sam@example.com");
        var before = await RowAsync(services, id);

        Assert.Equal(0, await MigrateCommand.RunAsync(services, NullLogger.Instance, Ct));

        // Every save of the row sets a new stamp.
        Assert.Equal(before.ConcurrencyStamp, (await RowAsync(services, id)).ConcurrencyStamp);
    }

    [Fact]
    public async Task ANewKey_RecomputesTheHashes_SoSignInAndUniqueNamesKeepWorking()
    {
        var database = await CreateEmptyDatabaseAsync();
        await using var before = CreateServices(database, OldKey);
        Assert.Equal(0, await MigrateCommand.RunAsync(before, NullLogger.Instance, Ct));
        var id = await CreateAccountAsync(before, "sam", "sam@example.com");
        var old = await RowAsync(before, id);

        await using var after = CreateServices(database, NewKey);
        Assert.Null(await FindIdAsync(after, "sam@example.com"));
        Assert.Equal(0, await MigrateCommand.RunAsync(after, NullLogger.Instance, Ct));

        Assert.Equal(id, await FindIdAsync(after, "sam@example.com"));
        var row = await RowAsync(after, id);
        Assert.Equal(after.GetRequiredService<ICryptoService>().HashUsername("sam"), row.DisplayNameHash);
        // Only the hashes: what is encrypted does not depend on this key.
        Assert.Equal(old.Email, row.Email);
        Assert.Equal(old.DisplayName, row.DisplayName);
        Assert.Equal(old.SecurityStamp, row.SecurityStamp);

        var duplicate = await Assert.ThrowsAsync<DbUpdateException>(() => CreateAccountAsync(after, "sam", "other@example.com"));
        Assert.Equal(PostgresErrorCodes.UniqueViolation, Assert.IsType<PostgresException>(duplicate.InnerException).SqlState);
    }

    /// <summary>Possible when the key changed without migrate: the second sign-up didn't see the first account.</summary>
    [Fact]
    public async Task ANameTakenTwiceUnderTwoKeys_DoesNotStopTheUpdate()
    {
        var database = await CreateEmptyDatabaseAsync();
        await using var before = CreateServices(database, OldKey);
        Assert.Equal(0, await MigrateCommand.RunAsync(before, NullLogger.Instance, Ct));
        var first = await CreateAccountAsync(before, "sam", "sam@example.com");
        var other = await CreateAccountAsync(before, "kim", "kim@example.com");
        await using var after = CreateServices(database, NewKey);
        var second = await CreateAccountAsync(after, "sam", "sam@example.com");
        var firstRow = await RowAsync(before, first);

        Assert.Equal(0, await MigrateCommand.RunAsync(after, NullLogger.Instance, Ct));

        // The account whose hashes were right keeps them, the clashing one keeps its old ones, and the rest move over.
        Assert.Equal(second, await FindIdAsync(after, "sam@example.com"));
        Assert.Equal(other, await FindIdAsync(after, "kim@example.com"));
        Assert.Equal(firstRow.DisplayNameHash, (await RowAsync(after, first)).DisplayNameHash);
    }

    [Theory]
    [InlineData("ENCRYPTION_MASTER_KEY_1")]
    [InlineData("ENCRYPTION_BLIND_INDEX_KEY")]
    public async Task WithoutAKey_ItFailsBeforeChangingTheDatabase(string missing)
    {
        var database = await CreateEmptyDatabaseAsync();
        await using var services = CreateServices(database, OldKey, without: missing);

        Assert.Equal(1, await MigrateCommand.RunAsync(services, NullLogger.Instance, Ct));

        await using var scope = services.CreateAsyncScope();
        Assert.Empty(await scope.ServiceProvider.GetRequiredService<DataContext>().Database.GetAppliedMigrationsAsync(Ct));
    }

    /// <summary>Otherwise the new constraint would stop a version that is still serving from saving accounts.</summary>
    [Fact]
    public async Task WithAnotherMasterKey_ItFailsBeforeChangingTheDatabase()
    {
        var database = await CreateEmptyDatabaseAsync();
        var id = Guid.NewGuid();
        await using var before = CreateServices(database, OldKey);
        await using (var scope = before.CreateAsyncScope())
        {
            await scope.ServiceProvider.GetRequiredService<DataContext>()
                .GetService<IMigrator>().MigrateAsync(MigrationBefore, cancellationToken: Ct);
            await InsertReadableAccountAsync(scope.ServiceProvider, id, "sam", "sam@example.com", pendingEmail: "new@example.com");
        }
        await using var after = CreateServices(database, OldKey, masterKey: NewKey);

        Assert.Equal(1, await MigrateCommand.RunAsync(after, NullLogger.Instance, Ct));

        await using var check = before.CreateAsyncScope();
        var context = check.ServiceProvider.GetRequiredService<DataContext>();
        // Only the email: the table doesn't have the columns of later migrations.
        Assert.Equal("sam@example.com", await context.Users.Where(u => u.Id == id).Select(u => u.Email).SingleAsync(Ct));
        var applied = await context.Database.GetAppliedMigrationsAsync(Ct);
        Assert.Equal(MigrationBefore, applied.Last());
    }

    /// <summary>An account as the versions before email encryption saved it.</summary>
    private static async Task InsertReadableAccountAsync(
        IServiceProvider services, Guid id, string username, string email, string pendingEmail)
    {
        var crypto = services.GetRequiredService<ICryptoService>();
        var profile = new User { Id = id, DataKey = crypto.CreateDataKey() };
        UserProfileCrypto.SetDisplayName(profile, username, crypto);
        var passwordHash = new PasswordHasher<User>().HashPassword(profile, Password);
        var normalized = email.ToUpperInvariant();

        var database = services.GetRequiredService<DataContext>().Database;
        await database.ExecuteSqlAsync($"""
            INSERT INTO "AspNetUsers" ("Id", "UserName", "NormalizedUserName", "Email", "NormalizedEmail",
                                       "EmailConfirmed", "PasswordHash", "SecurityStamp", "ConcurrencyStamp",
                                       "PhoneNumberConfirmed", "TwoFactorEnabled", "LockoutEnabled", "AccessFailedCount",
                                       "DataKey", "DisplayName", "DisplayNameHash")
            VALUES ({id}, {email}, {normalized}, {email}, {normalized},
                    TRUE, {passwordHash}, 'stamp', 'stamp', FALSE, FALSE, TRUE, 0,
                    {profile.DataKey}, {profile.DisplayName}, {profile.DisplayNameHash})
            """, Ct);
        await database.ExecuteSqlAsync($"""
            INSERT INTO "AspNetUserTokens" ("UserId", "LoginProvider", "Name", "Value")
            VALUES ({id}, 'Kunbord', 'PendingEmail', {pendingEmail})
            """, Ct);
    }

    private static async Task<Guid> CreateAccountAsync(IServiceProvider services, string username, string email)
    {
        await using var scope = services.CreateAsyncScope();
        var user = new User();
        UserProfileCrypto.InitializeProfile(user, username, email, scope.ServiceProvider.GetRequiredService<ICryptoService>());
        var result = await scope.ServiceProvider.GetRequiredService<UserManager<User>>().CreateAsync(user, Password);
        Assert.True(result.Succeeded, string.Join(", ", result.Errors.Select(e => e.Code)));
        return user.Id;
    }

    private static async Task<Guid?> FindIdAsync(IServiceProvider services, string email)
    {
        await using var scope = services.CreateAsyncScope();
        return (await scope.ServiceProvider.GetRequiredService<UserManager<User>>().FindByEmailAsync(email))?.Id;
    }

    private static async Task<User> RowAsync(IServiceProvider services, Guid id)
    {
        await using var scope = services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<DataContext>().Users.AsNoTracking().SingleAsync(u => u.Id == id, Ct);
    }

    private async Task<string> CreateEmptyDatabaseAsync()
    {
        var name = $"accounts_{Guid.NewGuid():N}";
        await using var dataSource = NpgsqlDataSource.Create(fixture.ConnectionString);
        await using var command = dataSource.CreateCommand($"CREATE DATABASE {name}");
        await command.ExecuteNonQueryAsync(Ct);
        return new NpgsqlConnectionStringBuilder(fixture.ConnectionString) { Database = name }.ConnectionString;
    }

    private static ServiceProvider CreateServices(
        string connectionString, string blindIndexKey, string masterKey = MasterKey, string? without = null)
    {
        var settings = new Dictionary<string, string?>
        {
            ["ENCRYPTION_MASTER_KEY_1"] = masterKey,
            ["ENCRYPTION_BLIND_INDEX_KEY"] = blindIndexKey,
        };
        if (without is not null)
            settings.Remove(without);

        var services = new ServiceCollection();
        services.AddLogging();
        services.AddSingleton<IConfiguration>(new ConfigurationBuilder().AddInMemoryCollection(settings).Build());
        services.AddSingleton<ICryptoService, CryptoService>();
        services.AddDbContext<DataContext>(options =>
            options.UseNpgsql(connectionString, npgsql => npgsql.SetPostgresVersion(17, 0)));
        services.AddIdentityCore<User>(options =>
            {
                options.User.RequireUniqueEmail = true;
                options.Password.RequireDigit = false;
                options.Password.RequireUppercase = false;
                options.Password.RequireNonAlphanumeric = false;
            })
            .AddRoles<IdentityRole<Guid>>()
            .AddEntityFrameworkStores<DataContext>()
            .AddUserStore<EncryptedUserStore>();
        return services.BuildServiceProvider();
    }
}
