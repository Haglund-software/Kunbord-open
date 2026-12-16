using backend.Data;
using backend.Services;
using backend.Tests.Integration.Fixtures;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace backend.Tests.Integration.Auth;

/// <summary>The keys behind sign-in cookies: kept in the database, encrypted, and still usable after a restart.</summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class DataProtectionKeyTests(PostgresIntegrationFixture fixture)
{
    private const string Purpose = "Kunbord.Tests.DataProtection";

    [Fact]
    public async Task Keys_AreStoredEncrypted_AndStillWorkAfterARestart()
    {
        var ct = TestContext.Current.CancellationToken;
        var protectedText = fixture.Factory.Services.GetRequiredService<IDataProtectionProvider>()
            .CreateProtector(Purpose)
            .Protect("signed in");

        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var context = scope.ServiceProvider.GetRequiredService<DataContext>();
            var keys = await context.DataProtectionKeys.AsNoTracking().ToListAsync(ct);
            Assert.NotEmpty(keys);
            Assert.All(keys, key =>
            {
                Assert.Contains(nameof(MasterKeyXmlDecryptor), key.Xml);
                Assert.DoesNotContain("<masterKey", key.Xml);
            });
        }

        // A second app has no keys in memory, so it must read them back from the database, as after a restart.
        using var restarted = fixture.Factory.WithWebHostBuilder(_ => { });
        var unprotected = restarted.Services.GetRequiredService<IDataProtectionProvider>()
            .CreateProtector(Purpose)
            .Unprotect(protectedText);

        Assert.Equal("signed in", unprotected);
    }
}
