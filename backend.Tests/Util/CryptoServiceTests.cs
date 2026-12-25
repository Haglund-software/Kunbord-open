using System.Security.Cryptography;
using backend.Services;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace backend.Tests.Util;

/// <summary>Envelope encryption in <see cref="CryptoService"/>: per-workspace data keys and master-key rotation.</summary>
public class CryptoServiceTests
{
    private static readonly string Key1 = Convert.ToBase64String(Enumerable.Repeat((byte)1, 32).ToArray());
    private static readonly string Key2 = Convert.ToBase64String(Enumerable.Repeat((byte)2, 32).ToArray());

    [Fact]
    public void Encrypt_ThenDecrypt_ReturnsThePlaintext()
    {
        var crypto = Create(("1", Key1));
        var dataKey = crypto.CreateDataKey();

        var ciphertext = crypto.Encrypt("Roadmap", dataKey);

        Assert.NotEqual("Roadmap", ciphertext);
        Assert.Equal("Roadmap", crypto.Decrypt(ciphertext, dataKey));
    }

    [Fact]
    public void DataKey_FromAnotherWorkspace_CannotDecrypt()
    {
        var crypto = Create(("1", Key1));
        var ciphertext = crypto.Encrypt("Roadmap", crypto.CreateDataKey());

        Assert.ThrowsAny<CryptographicException>(() => crypto.Decrypt(ciphertext, crypto.CreateDataKey()));
    }

    [Fact]
    public void CreateDataKey_WrapsWithTheHighestConfiguredVersion()
    {
        var dataKey = Create(("1", Key1), ("2", Key2)).CreateDataKey();

        Assert.Equal(61, dataKey.Length);
        Assert.Equal(2, dataKey[0]);
    }

    [Fact]
    public void HasMasterKey_IsTrueOnlyForConfiguredVersions()
    {
        var crypto = Create(("2", Key2));

        Assert.True(crypto.HasMasterKey(2));
        Assert.False(crypto.HasMasterKey(1));
    }

    [Fact]
    public void Rotation_OldDataKeysKeepWorking_AndRewrapMovesThemToTheNewMasterKey()
    {
        var before = Create(("1", Key1));
        var dataKey = before.CreateDataKey();
        var ciphertext = before.Encrypt("Roadmap", dataKey);

        // Step 1: the new master key is added next to the old one.
        var during = Create(("1", Key1), ("2", Key2));
        Assert.Equal("Roadmap", during.Decrypt(ciphertext, dataKey));

        // Step 2: re-wrap. The content itself is untouched.
        var rewrapped = during.RewrapDataKey(dataKey);
        Assert.Equal(2, rewrapped[0]);
        // Already current: the same array comes back, so re-running the re-wrap saves nothing.
        Assert.Same(rewrapped, during.RewrapDataKey(rewrapped));

        // Step 3: the old master key is removed.
        var after = Create(("2", Key2));
        Assert.Equal("Roadmap", after.Decrypt(ciphertext, rewrapped));
        Assert.ThrowsAny<CryptographicException>(() => after.Decrypt(ciphertext, dataKey));
    }

    [Fact]
    public void OldWorkspaceSalt_IsRejected()
    {
        var crypto = Create(("1", Key1));

        Assert.ThrowsAny<CryptographicException>(() => crypto.Decrypt("AAAA", RandomNumberGenerator.GetBytes(32)));
    }

    [Fact]
    public void NoNumberedMasterKey_FailsAtStartup()
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["ENCRYPTION_MASTER_KEY"] = Key1 })
            .Build();

        Assert.Throws<InvalidOperationException>(() => new CryptoService(configuration));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("AAAA")]
    public void BlindIndexKey_MustBePresentAnd32Bytes(string? blindIndexKey)
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ENCRYPTION_MASTER_KEY_1"] = Key1,
                ["ENCRYPTION_BLIND_INDEX_KEY"] = blindIndexKey,
            })
            .Build();

        Assert.Throws<InvalidOperationException>(() => new CryptoService(configuration));
    }

    [Fact]
    public void HashUsername_MatchesOnlyTheExactUsername()
    {
        var crypto = Create(("1", Key1));

        Assert.Equal(CryptoService.UsernameHashSize, crypto.HashUsername("alice").Length);
        Assert.Equal(crypto.HashUsername("alice"), crypto.HashUsername("alice"));
        Assert.NotEqual(crypto.HashUsername("alice"), crypto.HashUsername("Alice"));
    }

    [Fact]
    public void HashUsername_DoesNotDependOnTheMasterKey()
    {
        // Rotating a master key must not change hashes, or every username would stop matching.
        Assert.Equal(Create(("1", Key1)).HashUsername("alice"), Create(("2", Key2)).HashUsername("alice"));
    }

    [Fact]
    public void HashEmail_IsNotTheHashOfTheSameUsername()
    {
        // Someone's username can be somebody's email address. Equal hashes would show whose it is.
        var crypto = Create(("1", Key1));

        Assert.Equal(crypto.HashEmail("ALICE@EXAMPLE.COM"), crypto.HashEmail("ALICE@EXAMPLE.COM"));
        Assert.NotEqual(
            Convert.ToBase64String(crypto.HashUsername("ALICE@EXAMPLE.COM")), crypto.HashEmail("ALICE@EXAMPLE.COM"));
    }

    private static CryptoService Create(params (string Version, string Key)[] keys) =>
        new(new ConfigurationBuilder()
            .AddInMemoryCollection(keys.ToDictionary(k => $"ENCRYPTION_MASTER_KEY_{k.Version}", k => (string?)k.Key))
            .AddInMemoryCollection(new Dictionary<string, string?> { ["ENCRYPTION_BLIND_INDEX_KEY"] = Key1 })
            .Build());
}
