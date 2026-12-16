using backend.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace backend.Startup;

public static class DatabaseSetup
{
    internal const int DefaultPort = 5432;

    // Neon (17.x) and the local postgres:17-alpine container share a major version. EF Core only uses
    // the version to decide which SQL features it may emit, so the minor version does not matter.
    private static readonly Version PostgresVersion = new(18, 0);

    public static WebApplicationBuilder AddKunbordDatabase(this WebApplicationBuilder builder)
    {
        var settings = ReadSettings(builder.Configuration);
        var isDevelopment = builder.Environment.IsDevelopment();
        var connectionString = BuildConnectionString(settings, isDevelopment);

        builder.Services.AddDbContextPool<DataContext>(options =>
        {
            options.UseNpgsql(connectionString, npgsql => npgsql.SetPostgresVersion(PostgresVersion));

            if (isDevelopment)
                options.EnableDetailedErrors().EnableSensitiveDataLogging();
        });

        return builder;
    }

    public static WebApplication LogDatabaseSettings(this WebApplication app)
    {
        var settings = ReadSettings(app.Configuration);
        var (host, port) = ParseHostPort(settings.Host);

        app.Logger.LogInformation("Database: Host={Host} Port={Port} Database={Database} SslMode={SslMode}",
            host, port, settings.Schema, settings.SslMode);

        if (app.Environment.IsProduction() && settings.SslMode < SslMode.Require)
            app.Logger.LogWarning("Database SslMode is {SslMode}; production should use Require or VerifyFull",
                settings.SslMode);

        return app;
    }

    /// <summary><c>DATABASE_URL</c> wins over the <c>Database</c> section when both are set.</summary>
    internal static DatabaseSettings ReadSettings(IConfiguration configuration)
    {
        var settings = configuration.GetSection(DatabaseSettings.SectionName).Get<DatabaseSettings>()
            ?? new DatabaseSettings();

        var url = configuration[DatabaseUrl.SettingName];
        if (!string.IsNullOrWhiteSpace(url))
            DatabaseUrl.Apply(url, settings);

        if (string.IsNullOrWhiteSpace(settings.Host))
            throw new InvalidOperationException($"Database configuration is missing: set {DatabaseUrl.SettingName}");

        return settings;
    }

    /// <summary>
    /// Builds the connection string with <see cref="NpgsqlConnectionStringBuilder"/>, so passwords
    /// containing <c>;</c> or <c>=</c> are escaped instead of corrupting the string.
    /// </summary>
    internal static string BuildConnectionString(DatabaseSettings settings, bool isDevelopment)
    {
        var (host, port) = ParseHostPort(settings.Host);

        var connectionString = new NpgsqlConnectionStringBuilder
        {
            Host = host,
            Port = port,
            Database = settings.Schema,
            Username = settings.Username,
            Password = settings.Password,
            SslMode = settings.SslMode,
            ChannelBinding = settings.ChannelBinding,
            // Neither Neon nor the local container offers GSS encryption; skip the probe, which on the
            // Alpine image also fails loading libgssapi_krb5 for every new physical connection.
            GssEncryptionMode = GssEncryptionMode.Disable,
            Timeout = settings.ConnectTimeoutSeconds,
            CommandTimeout = settings.CommandTimeoutSeconds,
            MaxPoolSize = settings.MaxPoolSize,
            // Shows up in Neon's pg_stat_activity and query insights.
            ApplicationName = "kunbord-backend",
            // Puts parameter values in PostgresException messages; never outside development.
            IncludeErrorDetail = isDevelopment,
        };

        return connectionString.ConnectionString;
    }

    internal static (string Host, int Port) ParseHostPort(string hostInput)
    {
        var separator = hostInput.LastIndexOf(':');
        if (separator < 0)
            return (hostInput, DefaultPort);

        var host = hostInput[..separator];
        var portText = hostInput[(separator + 1)..];
        if (portText.Length == 0)
            return (host, DefaultPort);

        return int.TryParse(portText, out var port)
            ? (host, port)
            : throw new InvalidOperationException($"Database:Host has an invalid port: '{portText}'");
    }
}
