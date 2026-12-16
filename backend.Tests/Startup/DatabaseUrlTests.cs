using backend.Data;
using backend.Startup;
using Microsoft.Extensions.Configuration;
using Npgsql;
using Xunit;

namespace backend.Tests.Startup;

public class DatabaseUrlTests
{
    private const string NeonHost = "ep-example-123456.eu-central-1.aws.neon.tech";

    private static DatabaseSettings Read(params (string Key, string? Value)[] values) =>
        DatabaseSetup.ReadSettings(new ConfigurationBuilder()
            .AddInMemoryCollection(values.ToDictionary(v => v.Key, v => v.Value))
            .Build());

    [Fact]
    public void NeonUrl_BecomesAnNpgsqlConnectionString()
    {
        var settings = Read(("DATABASE_URL",
            $"postgresql://alex:secret@{NeonHost}/kunbord?sslmode=verify-full&channel_binding=require"));

        var parsed = new NpgsqlConnectionStringBuilder(
            DatabaseSetup.BuildConnectionString(settings, isDevelopment: false));
        Assert.Equal(NeonHost, parsed.Host);
        Assert.Equal(5432, parsed.Port);
        Assert.Equal("kunbord", parsed.Database);
        Assert.Equal("alex", parsed.Username);
        Assert.Equal("secret", parsed.Password);
        Assert.Equal(SslMode.VerifyFull, parsed.SslMode);
        Assert.Equal(ChannelBinding.Require, parsed.ChannelBinding);
    }

    [Fact]
    public void PercentEncodedCredentials_AreDecoded()
    {
        var settings = Read(("DATABASE_URL", "postgres://my%40user:p%40s%3As%2F%3F%23%25%3B%3D%27@localhost:5433/my%20db"));

        var parsed = new NpgsqlConnectionStringBuilder(
            DatabaseSetup.BuildConnectionString(settings, isDevelopment: false));
        Assert.Equal("my@user", parsed.Username);
        Assert.Equal("p@s:s/?#%;='", parsed.Password);
        Assert.Equal("my db", parsed.Database);
        Assert.Equal(5433, parsed.Port);
    }

    [Theory]
    [InlineData("postgresql://app:pw@host.docker.internal/kunbord", "host.docker.internal:5432")]
    [InlineData("postgresql://app:pw@my_postgres:6543/kunbord", "my_postgres:6543")]
    [InlineData("  postgresql://app@localhost/kunbord  ", "localhost:5432")]
    public void Host_AlwaysCarriesThePort(string url, string expectedHost)
    {
        Assert.Equal(expectedHost, Read(("DATABASE_URL", url)).Host);
    }

    [Theory]
    [InlineData("disable", SslMode.Disable)]
    [InlineData("allow", SslMode.Allow)]
    [InlineData("prefer", SslMode.Prefer)]
    [InlineData("require", SslMode.Require)]
    [InlineData("verify-ca", SslMode.VerifyCA)]
    [InlineData("verify-full", SslMode.VerifyFull)]
    public void SslModes_UseThePostgresNames(string value, SslMode expected)
    {
        Assert.Equal(expected, Read(("DATABASE_URL", $"postgresql://app:pw@localhost/kunbord?sslmode={value}")).SslMode);
    }

    [Fact]
    public void Url_WinsOverTheDatabaseSection_ButKeepsWhatItCannotSet()
    {
        var settings = Read(
            ("DATABASE_URL", "postgresql://app:pw@from-url/kunbord"),
            ("Database:Host", "from-section"),
            ("Database:Username", "someone"),
            ("Database:SslMode", "VerifyFull"),
            ("Database:MaxPoolSize", "7"));

        Assert.Equal("from-url:5432", settings.Host);
        Assert.Equal("app", settings.Username);
        Assert.Equal(SslMode.VerifyFull, settings.SslMode);
        Assert.Equal(7, settings.MaxPoolSize);
    }

    [Theory]
    [InlineData(null)]
    [InlineData(" ")]
    public void WithoutAUrl_TheDatabaseSectionIsUsed(string? url)
    {
        Assert.Equal("from-section", Read(("DATABASE_URL", url), ("Database:Host", "from-section")).Host);
    }

    [Fact]
    public void NeitherSet_SaysWhatToSet()
    {
        var error = Assert.Throws<InvalidOperationException>(() => Read(("Database:MaxPoolSize", "7")));

        Assert.Contains("DATABASE_URL", error.Message);
    }

    [Theory]
    [InlineData("Host=localhost;Username=app;Password=hunter2")]
    [InlineData("mysql://app:hunter2@localhost/kunbord")]
    [InlineData("postgresql://app:hunter2@localhost")]
    [InlineData("postgresql://localhost/hunter2")]
    [InlineData("postgresql://app:hunter2#x@localhost/kunbord")]
    [InlineData("postgresql://app:hunter2/x@localhost/kunbord")]
    [InlineData("postgresql://app:hunter2@localhost/kunbord?sslmode=hunter2")]
    [InlineData("postgresql://app:hunter2@localhost/kunbord?channel_binding=hunter2")]
    [InlineData("postgresql://app:hunter2@localhost/kunbord?sslrootcert=ca.pem")]
    public void InvalidUrl_Throws_WithoutRepeatingThePassword(string url)
    {
        var error = Assert.Throws<InvalidOperationException>(() => Read(("DATABASE_URL", url)));

        Assert.Contains("DATABASE_URL", error.ToString());
        Assert.DoesNotContain("hunter2", error.ToString());
    }
}
