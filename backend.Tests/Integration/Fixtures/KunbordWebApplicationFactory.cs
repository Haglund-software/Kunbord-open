using backend.Data;
using backend.Jobs;
using backend.Services;
using backend.SignalR;
using backend.Startup;
using backend.Tests.Integration.Auth;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Testcontainers.PostgreSql;
using backend.Features;

namespace backend.Tests.Integration.Fixtures;

public class KunbordWebApplicationFactory : WebApplicationFactory<Program>
{
    /// <summary>The monthly AI token pool per workspace owner in the tests. Production leaves it unset (no pool).</summary>
    public const long AiPoolLimit = 100_000;

    private readonly PostgreSqlContainer _postgres;
    private readonly string _database;
    private readonly string _username;
    private readonly string _password;
    private readonly Dictionary<string, string?> _previousEnvValues = new();

    public KunbordWebApplicationFactory(
        PostgreSqlContainer postgres,
        string database,
        string username,
        string password)
    {
        _postgres = postgres;
        _database = database;
        _username = username;
        _password = password;
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");

        // Environment variables override Development user secrets (Database:Host=localhost, etc.).
        // Blank, not removed: a DATABASE_URL user secret would win over these and point the tests at a real database.
        SetEnvOverride("DATABASE_URL", " ");
        SetEnvOverride("Database__Host", $"{_postgres.Hostname}:{_postgres.GetMappedPublicPort(5432)}");
        SetEnvOverride("Database__Schema", _database);
        SetEnvOverride("Database__Username", _username);
        SetEnvOverride("Database__Password", _password);
        SetEnvOverride("Database__SslMode", "Disable");
        SetEnvOverride("Database__ChannelBinding", "Disable");
        // Blank, not removed: a removed variable lets a developer's REDIS_URL user secret through, and the tests then
        // wait on that Redis. CachingSetup treats a blank value as no Redis.
        SetEnvOverride("REDIS_URL", " ");
        // Blank for the same reason: a developer's email provider would require confirmed addresses.
        SetEnvOverride("Smtp__Host", " ");
        SetEnvOverride("RESEND_API_KEY", " ");
        SetEnvOverride("ENCRYPTION_MASTER_KEY_1", "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=");
        SetEnvOverride("ENCRYPTION_BLIND_INDEX_KEY", "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBA=");
        SetEnvOverride("AiQuota__MonthlyTokenLimitPerOwner", AiPoolLimit.ToString(System.Globalization.CultureInfo.InvariantCulture));

        builder.ConfigureTestServices(services =>
        {
            // Requests sign in with the X-Test-User header. Without it, the real session cookie decides, so the auth
            // endpoint tests can sign up and sign in like the frontend.
            services.AddAuthentication(options =>
                {
                    options.DefaultScheme = TestAuthHandler.SchemeName;
                    options.DefaultAuthenticateScheme = TestAuthHandler.SchemeName;
                    options.DefaultChallengeScheme = TestAuthHandler.SchemeName;
                    options.DefaultForbidScheme = TestAuthHandler.SchemeName;
                })
                .AddScheme<AuthenticationSchemeOptions, TestAuthHandler>(TestAuthHandler.SchemeName, options =>
                    options.ForwardDefaultSelector = context =>
                        context.Request.Headers.ContainsKey(TestAuthHandler.HeaderName)
                            ? null
                            : IdentityConstants.ApplicationScheme);
            // Recheck the account on every request, so a changed password or a deleted account shows at once.
            services.Configure<SecurityStampValidatorOptions>(options => options.ValidationInterval = TimeSpan.Zero);
            // Anyone may sign up, and the limits stay out of the way; tests of the other modes and of the limits
            // set their own.
            services.Configure<AuthOptions>(options =>
            {
                options.Registration = RegistrationMode.Open;
                options.SignInRequestsPerMinute = 100_000;
                options.EmailRequestsPerHour = 100_000;
            });
            services.RemoveAll<IAuthEmailSender>();
            services.AddSingleton<IAuthEmailSender, FakeAuthEmailSender>();
            services.RemoveAll<ICallNeonAi>();
            services.AddSingleton<ICallNeonAi, FakeNeonAi>();
            services.RemoveAll<IWorkspaceRealtimeNotifier>();
            services.AddSingleton<SentRealtimeEvents>();
            services.AddScoped<WorkspaceRealtimeNotifier>();
            services.AddScoped<IWorkspaceRealtimeNotifier, RecordingRealtimeNotifier>();
            // No timed job runs behind a test's back. A test of one runs it itself.
            services.RemoveAll<TimedJob>();
            // Tests use each DbContext from one thread, so the EF thread-safety check is pure overhead here.
            // Production keeps the check.
            services.ConfigureDbContext<DataContext>(options => options.EnableThreadSafetyChecks(false));
            services.AddHttpContextAccessor();
            services.ConfigureDbContext<DataContext>((provider, options) => options.AddInterceptors(
                new DisconnectAfterCommit(provider.GetRequiredService<IHttpContextAccessor>()),
                new CommitTogether(provider.GetRequiredService<IHttpContextAccessor>())));
        });
    }

    /// <summary>Every test client sends the CSRF header, like the frontend.</summary>
    protected override void ConfigureClient(HttpClient client)
    {
        base.ConfigureClient(client);
        client.DefaultRequestHeaders.Add(CsrfSetup.HeaderName, "1");
    }

    private void SetEnvOverride(string key, string? value)
    {
        if (!_previousEnvValues.ContainsKey(key))
            _previousEnvValues[key] = Environment.GetEnvironmentVariable(key);
        Environment.SetEnvironmentVariable(key, value);
    }

    protected override void Dispose(bool disposing)
    {
        foreach (var (key, previousValue) in _previousEnvValues)
            Environment.SetEnvironmentVariable(key, previousValue);
        base.Dispose(disposing);
    }
}
