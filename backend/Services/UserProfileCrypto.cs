using backend.Models;

namespace backend.Services;

/// <summary>
/// The display name on <see cref="User"/> is personal data, so it is stored encrypted with the account's own data
/// key. Every read and write of it goes through here.
/// </summary>
public static class UserProfileCrypto
{
    public static string DecryptDisplayName(User user, ICryptoService crypto) =>
        DecryptDisplayName(user.DisplayName, user.DataKey, crypto);

    /// <summary>For queries that select only the two columns rather than the whole user row.</summary>
    public static string DecryptDisplayName(string encryptedDisplayName, byte[] dataKey, ICryptoService crypto) =>
        crypto.Decrypt(encryptedDisplayName, dataKey);

    /// <summary>
    /// Gives a new account its data key and display name. Sign-up calls this before the user row is first saved.
    /// </summary>
    public static void InitializeProfile(User user, string displayName, ICryptoService crypto)
    {
        user.DataKey = crypto.CreateDataKey();
        SetDisplayName(user, displayName, crypto);
    }

    /// <summary>
    /// Encrypts the display name with <c>user.DataKey</c> and updates the hash behind the unique index.
    /// </summary>
    public static void SetDisplayName(User user, string displayName, ICryptoService crypto)
    {
        user.DisplayName = crypto.Encrypt(displayName, user.DataKey);
        user.DisplayNameHash = crypto.HashUsername(displayName);
    }
}
