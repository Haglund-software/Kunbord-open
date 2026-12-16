using System.Xml.Linq;
using Microsoft.AspNetCore.DataProtection.XmlEncryption;

namespace backend.Services;

/// <summary>
/// Encrypts a Data Protection key's secret before it is stored: a fresh data key, wrapped with the current master key
/// (<c>ENCRYPTION_MASTER_KEY_{n}</c>), encrypts the secret, and both are stored together. Reading it back needs that
/// master key, like the rest of the encrypted data.
/// </summary>
public sealed class MasterKeyXmlEncryptor(ICryptoService crypto) : IXmlEncryptor
{
    internal const string ElementName = "encryptedWithMasterKey";
    internal const string DataKeyElementName = "dataKey";
    internal const string ValueElementName = "value";

    public EncryptedXmlInfo Encrypt(XElement plaintextElement)
    {
        ArgumentNullException.ThrowIfNull(plaintextElement);

        var dataKey = crypto.CreateDataKey();
        var ciphertext = crypto.Encrypt(plaintextElement.ToString(SaveOptions.DisableFormatting), dataKey);

        var element = new XElement(ElementName,
            new XComment(" Encrypted with ENCRYPTION_MASTER_KEY_n through Kunbord's CryptoService. "),
            new XElement(DataKeyElementName, Convert.ToBase64String(dataKey)),
            new XElement(ValueElementName, ciphertext));
        return new EncryptedXmlInfo(element, typeof(MasterKeyXmlDecryptor));
    }
}

/// <summary>
/// Reverses <see cref="MasterKeyXmlEncryptor"/>. Data Protection creates it by the type name stored with each key, so
/// renaming or moving this class makes the stored keys unreadable (everyone is signed out and old links stop working).
/// </summary>
public sealed class MasterKeyXmlDecryptor : IXmlDecryptor
{
    private readonly ICryptoService _crypto;

    /// <summary>The constructor Data Protection calls.</summary>
    public MasterKeyXmlDecryptor(IServiceProvider services) =>
        _crypto = services.GetRequiredService<ICryptoService>();

    public XElement Decrypt(XElement encryptedElement)
    {
        ArgumentNullException.ThrowIfNull(encryptedElement);

        var dataKey = Convert.FromBase64String(RequiredValue(encryptedElement, MasterKeyXmlEncryptor.DataKeyElementName));
        var plaintext = _crypto.Decrypt(RequiredValue(encryptedElement, MasterKeyXmlEncryptor.ValueElementName), dataKey);
        return XElement.Parse(plaintext);
    }

    private static string RequiredValue(XElement element, string name) =>
        element.Element(name)?.Value
        ?? throw new InvalidOperationException($"The encrypted Data Protection key has no <{name}> element.");
}
