using backend.Data;
using Microsoft.AspNetCore.WebUtilities;
using Npgsql;

namespace backend.Startup;

/// <summary>
/// Reads <c>DATABASE_URL</c>, the <c>postgresql://user:password@host:port/database?sslmode=...</c> address that Neon
/// and other Postgres hosts hand out. Npgsql only accepts key=value connection strings, so the URL is copied into
/// <see cref="DatabaseSettings"/>. The errors never repeat the URL, because it holds the password.
/// </summary>
internal static class DatabaseUrl
{
    public const string SettingName = "DATABASE_URL";

    /// <summary>
    /// Overwrites the connection details in <paramref name="settings"/>. SSL mode and channel binding keep their
    /// value when the URL doesn't mention them, as do the timeouts and the pool size, which a URL can't set.
    /// </summary>
    public static void Apply(string url, DatabaseSettings settings)
    {
        if (!Uri.TryCreate(url.Trim(), UriKind.Absolute, out var uri) || uri.Scheme is not ("postgresql" or "postgres"))
            throw InvalidFormat();

        var credentials = uri.UserInfo.Split(':', 2);
        var database = uri.AbsolutePath.TrimStart('/');
        if (uri.Host.Length == 0 || credentials[0].Length == 0 || database.Length == 0)
            throw InvalidFormat();

        var port = uri.Port > 0 ? uri.Port : DatabaseSetup.DefaultPort;
        settings.Host = $"{uri.Host}:{port}";
        settings.Schema = Uri.UnescapeDataString(database);
        settings.Username = Uri.UnescapeDataString(credentials[0]);
        settings.Password = credentials.Length == 2 ? Uri.UnescapeDataString(credentials[1]) : string.Empty;

        foreach (var (option, value) in QueryHelpers.ParseQuery(uri.Query))
        {
            switch (option)
            {
                case "sslmode":
                    settings.SslMode = ParseSslMode(value.ToString());
                    break;
                case "channel_binding":
                    settings.ChannelBinding = ParseChannelBinding(value.ToString());
                    break;
                default:
                    // Not skipped: an ignored option could be one the connection's security depends on.
                    throw new InvalidOperationException(
                        $"{SettingName} has the option '{option}', which Kunbord doesn't support. Remove it; "
                        + "sslmode and channel_binding are the supported ones.");
            }
        }
    }

    private static SslMode ParseSslMode(string value) => value switch
    {
        "disable" => SslMode.Disable,
        "allow" => SslMode.Allow,
        "prefer" => SslMode.Prefer,
        "require" => SslMode.Require,
        "verify-ca" => SslMode.VerifyCA,
        "verify-full" => SslMode.VerifyFull,
        _ => throw new InvalidOperationException(
            $"{SettingName} has an unknown sslmode. Use disable, allow, prefer, require, verify-ca or verify-full."),
    };

    private static ChannelBinding ParseChannelBinding(string value) => value switch
    {
        "disable" => ChannelBinding.Disable,
        "prefer" => ChannelBinding.Prefer,
        "require" => ChannelBinding.Require,
        _ => throw new InvalidOperationException(
            $"{SettingName} has an unknown channel_binding. Use disable, prefer or require."),
    };

    private static InvalidOperationException InvalidFormat() => new(
        $"{SettingName} must look like postgresql://user:password@host:5432/database. Special characters in the "
        + "password, such as @ : / ? #, must be percent-encoded.");
}
