using Npgsql;

namespace backend.Data;

/// <summary>
/// Bound from the <c>Database</c> section (env vars <c>Database__Host</c>, <c>Database__Password</c>, ...), then
/// overwritten by <c>DATABASE_URL</c> when that is set (see <see cref="backend.Startup.DatabaseUrl"/>).
/// </summary>
public class DatabaseSettings
{
    public const string SectionName = "Database";

    /// <summary>Host name, optionally with a port (<c>host:5432</c>).</summary>
    public string Host { get; set; } = string.Empty;
    public string Username { get; set; } = string.Empty;
    /// <summary>Database name (historically called schema in the environment variables).</summary>
    public string Schema { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
    public SslMode SslMode { get; set; } = SslMode.Prefer;
    public ChannelBinding ChannelBinding { get; set; } = ChannelBinding.Prefer;

    /// <summary>Seconds to wait for a connection, which includes waking a suspended Neon compute.</summary>
    public int ConnectTimeoutSeconds { get; set; } = 15;
    public int CommandTimeoutSeconds { get; set; } = 5;

    /// <summary>
    /// Per-instance pool ceiling. Every replica opens its own pool, so keep replicas × this value
    /// under the Neon compute's connection limit, or use Neon's pooled (<c>-pooler</c>) endpoint.
    /// </summary>
    public int MaxPoolSize { get; set; } = 100;
    public bool EnableThreadSafetyChecks { get; set; } = true;

}
