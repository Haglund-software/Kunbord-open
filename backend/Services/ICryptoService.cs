namespace backend.Services;

public interface ICryptoService
{
    /// <summary>Whether <c>ENCRYPTION_MASTER_KEY_{version}</c> is configured, so keys wrapped with it can be read.</summary>
    bool HasMasterKey(byte version);

    /// <summary>A keyed hash of a username, stored so the database can enforce unique usernames. Exact match: case counts.</summary>
    byte[] HashUsername(string username);

    /// <summary>
    /// A keyed hash of an email address, base64, stored so sign-in can find the account and the database can enforce
    /// unique addresses. Pass the address as Identity normalizes it, so that case does not count.
    /// </summary>
    string HashEmail(string normalizedEmail);

    /// <summary>A new random data key, wrapped with the current master key. Store it in the owning row's <c>DataKey</c>.</summary>
    byte[] CreateDataKey();

    /// <summary>
    /// The same data key wrapped with the current master key, or <paramref name="dataKey"/> itself when it already is.
    /// Used when rotating master keys.
    /// </summary>
    byte[] RewrapDataKey(byte[] dataKey);

    /// <summary>
    /// Encrypts content with a workspace's or profile's wrapped <paramref name="dataKey"/>. Null or empty text is
    /// returned as is, so optional fields stay empty rather than becoming ciphertext.
    /// </summary>
    string Encrypt(string plaintext, byte[] dataKey);

    /// <summary>
    /// Reverses <see cref="Encrypt"/>; null or empty text is returned as is. Throws a
    /// <see cref="System.Security.Cryptography.CryptographicException"/> when the key or ciphertext is wrong.
    /// </summary>
    string Decrypt(string ciphertext, byte[] dataKey);
}
