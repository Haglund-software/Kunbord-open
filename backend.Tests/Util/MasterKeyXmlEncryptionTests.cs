using System.Security.Cryptography;
using System.Xml.Linq;
using backend.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace backend.Tests.Util;

/// <summary>How <see cref="MasterKeyXmlEncryptor"/> protects Data Protection keys at rest.</summary>
public class MasterKeyXmlEncryptionTests
{
    private const string Secret = "c2VjcmV0LWtleS1tYXRlcmlhbA==";

    private static readonly XElement KeyElement =
        new("masterKey", new XAttribute("version", "1"), new XElement("value", Secret));

    [Fact]
    public void Encrypt_HidesTheSecret_AndDecryptRestoresIt()
    {
        var crypto = Create(Enumerable.Repeat((byte)1, 32).ToArray());

        var encrypted = new MasterKeyXmlEncryptor(crypto).Encrypt(KeyElement);

        Assert.Equal(typeof(MasterKeyXmlDecryptor), encrypted.DecryptorType);
        Assert.DoesNotContain(Secret, encrypted.EncryptedElement.ToString());
        var decrypted = Decryptor(crypto).Decrypt(encrypted.EncryptedElement);
        Assert.True(XNode.DeepEquals(KeyElement, decrypted));
    }

    [Fact]
    public void Decrypt_WithAnotherMasterKey_Fails()
    {
        var encrypted = new MasterKeyXmlEncryptor(Create(Enumerable.Repeat((byte)1, 32).ToArray())).Encrypt(KeyElement);

        var other = Decryptor(Create(Enumerable.Repeat((byte)2, 32).ToArray()));

        Assert.ThrowsAny<CryptographicException>(() => other.Decrypt(encrypted.EncryptedElement));
    }

    [Fact]
    public void EachKey_GetsItsOwnDataKey()
    {
        var encryptor = new MasterKeyXmlEncryptor(Create(Enumerable.Repeat((byte)1, 32).ToArray()));

        var first = encryptor.Encrypt(KeyElement).EncryptedElement.Element(MasterKeyXmlEncryptor.DataKeyElementName)!.Value;
        var second = encryptor.Encrypt(KeyElement).EncryptedElement.Element(MasterKeyXmlEncryptor.DataKeyElementName)!.Value;

        Assert.NotEqual(first, second);
    }

    /// <summary>Data Protection creates the decryptor by type name, handing it the app's services.</summary>
    private static MasterKeyXmlDecryptor Decryptor(ICryptoService crypto) =>
        new(new ServiceCollection().AddSingleton(crypto).BuildServiceProvider());

    private static CryptoService Create(byte[] masterKey) =>
        new(new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ENCRYPTION_MASTER_KEY_1"] = Convert.ToBase64String(masterKey),
                ["ENCRYPTION_BLIND_INDEX_KEY"] = Convert.ToBase64String(Enumerable.Repeat((byte)3, 32).ToArray()),
            })
            .Build());
}
