using backend.Data;
using backend.Jobs;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Testcontainers.PostgreSql;
using Xunit;

namespace backend.Tests.Integration.Fixtures;

public class PostgresIntegrationFixture : IAsyncLifetime
{
    public const string Database = "kunbord_test";
    public const string Username = "postgres";
    public const string Password = "postgres";
    /// <summary>The test user <see cref="Client"/> signs in as.</summary>
    public string TestUserName { get; private set; } = null!;

    // The database is thrown away after the run, so skip durability work: data lives in tmpfs and
    // Postgres does not fsync or write full-page images.
    private readonly PostgreSqlContainer _postgres = new PostgreSqlBuilder("postgres:17")
        .WithDatabase(Database)
        .WithUsername(Username)
        .WithPassword(Password)
        .WithTmpfsMount("/var/lib/postgresql/data")
        .WithCommand("-c", "fsync=off", "-c", "synchronous_commit=off", "-c", "full_page_writes=off")
        .Build();

    public KunbordWebApplicationFactory Factory { get; private set; } = null!;
    public HttpClient Client { get; private set; } = null!;

    public string ConnectionString => _postgres.GetConnectionString();

    public async ValueTask InitializeAsync()
    {
        await _postgres.StartAsync();
        Factory = new KunbordWebApplicationFactory(_postgres, Database, Username, Password);
        await DatabaseBootstrap.InitializeAsync(_postgres.GetConnectionString());
        TestUserName = $"user_integration_{Guid.NewGuid():N}";
        Client = CreateClientForUser(TestUserName);
    }

    /// <summary>Signs in as the test user with this name; see <see cref="TestAuthHandler"/>.</summary>
    public HttpClient CreateClientForUser(string userName)
    {
        var client = Factory.CreateClient();
        client.DefaultRequestHeaders.Add(TestAuthHandler.HeaderName, userName);
        return client;
    }

    /// <summary>Signs in as a user whose id came from <see cref="TestUsers.Id"/>.</summary>
    public HttpClient CreateClientForUser(Guid userId) => CreateClientForUser(TestUsers.NameOf(userId));

    /// <summary>
    /// Runs one of the purges the way its job does, or with the periods in <paramref name="options"/>. It deletes from the
    /// whole database, so the returned number of rows can include those of other tests.
    /// </summary>
    public async Task<int> PurgeAsync(
        Func<RetentionPurge, CancellationToken, Task<int>> run, RetentionOptions? options = null)
    {
        using var scope = Factory.Services.CreateScope();
        var services = scope.ServiceProvider;
        var purge = options is null
            ? services.GetRequiredService<RetentionPurge>()
            : new RetentionPurge(
                services.GetRequiredService<DataContext>(),
                Options.Create(options),
                NullLogger<RetentionPurge>.Instance);
        return await run(purge, TestContext.Current.CancellationToken);
    }

    public async ValueTask DisposeAsync()
    {
        Client?.Dispose();
        await Factory.DisposeAsync();
        await _postgres.DisposeAsync();
    }
}
