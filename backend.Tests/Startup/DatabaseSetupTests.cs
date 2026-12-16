using backend.Data;
using backend.Startup;
using Npgsql;
using Xunit;

namespace backend.Tests.Startup;

public class DatabaseSetupTests
{
    private static DatabaseSettings Settings(string host = "db.example.com", string password = "secret") => new()
    {
        Host = host,
        Schema = "kunbord",
        Username = "app",
        Password = password,
        SslMode = SslMode.Require,
        ChannelBinding = ChannelBinding.Require,
        

    };

    [Theory]
    [InlineData("db.example.com", "db.example.com", 5432)]
    [InlineData("localhost:5433", "localhost", 5433)]
    [InlineData("localhost:", "localhost", 5432)]
    public void ParseHostPort_SplitsOptionalPort(string input, string expectedHost, int expectedPort)
    {
        Assert.Equal((expectedHost, expectedPort), DatabaseSetup.ParseHostPort(input));
    }

    [Fact]
    public void ParseHostPort_InvalidPort_Throws()
    {
        Assert.Throws<InvalidOperationException>(() => DatabaseSetup.ParseHostPort("localhost:abc"));
    }

    [Fact]
    public void BuildConnectionString_EscapesSpecialCharactersInPassword()
    {
        const string password = "p;a=ss'word";

        var parsed = new NpgsqlConnectionStringBuilder(
            DatabaseSetup.BuildConnectionString(Settings(password: password), isDevelopment: false));

        Assert.Equal(password, parsed.Password);
        Assert.Equal("kunbord", parsed.Database);
        Assert.Equal(SslMode.Require, parsed.SslMode);
        Assert.Equal(ChannelBinding.Require, parsed.ChannelBinding);
        Assert.Equal(15, parsed.Timeout);
        Assert.Equal(5, parsed.CommandTimeout);
        Assert.Equal(GssEncryptionMode.Disable, parsed.GssEncryptionMode);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void BuildConnectionString_IncludesErrorDetailOnlyInDevelopment(bool isDevelopment)
    {
        var parsed = new NpgsqlConnectionStringBuilder(
            DatabaseSetup.BuildConnectionString(Settings(host: "localhost:5433"), isDevelopment));

        Assert.Equal(isDevelopment, parsed.IncludeErrorDetail);
        Assert.Equal(5433, parsed.Port);
    }
}
