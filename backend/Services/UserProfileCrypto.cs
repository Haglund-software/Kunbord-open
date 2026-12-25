using backend.Models;
using Microsoft.AspNetCore.Identity;

namespace backend.Services;

/// <summary>
/// The display name and the email on <see cref="User"/> are personal data, so they are stored encrypted with the
/// account's own data key, next to a keyed hash that a unique index can compare. Every read and write of them goes
/// through here; Identity gets to the email through <see cref="EncryptedUserStore"/>.
/// </summary>
public static class UserProfileCrypto
{
    /// <summary>The normalizer Identity uses unless another is registered, for hashing an email outside Identity.</summary>
    private static readonly UpperInvariantLookupNormalizer Normalizer = new();

    public static string DecryptDisplayName(User user, ICryptoService crypto) =>
        DecryptDisplayName(user.DisplayName, user.DataKey, crypto);

    /// <summary>For queries that select only the two columns rather than the whole user row.</summary>
    public static string DecryptDisplayName(string encryptedDisplayName, byte[] dataKey, ICryptoService crypto) =>
        crypto.Decrypt(encryptedDisplayName, dataKey);

    /// <summary>For queries that select only the two columns rather than the whole user row.</summary>
    public static string DecryptEmail(string encryptedEmail, byte[] dataKey, ICryptoService crypto) =>
        crypto.Decrypt(encryptedEmail, dataKey);

    /// <summary>
    /// Gives a new account its data key, display name and email. Sign-up calls this before the user row is first saved.
    /// </summary>
    public static void InitializeProfile(User user, string displayName, string email, ICryptoService crypto)
    {
        user.DataKey = crypto.CreateDataKey();
        user.UserName = user.Id.ToString();
        SetDisplayName(user, displayName, crypto);
        SetEmail(user, email, crypto);
    }

    /// <summary>
    /// Encrypts the display name with <c>user.DataKey</c> and updates the hash behind the unique index.
    /// </summary>
    public static void SetDisplayName(User user, string displayName, ICryptoService crypto)
    {
        user.DisplayName = crypto.Encrypt(displayName, user.DataKey);
        user.DisplayNameHash = crypto.HashUsername(displayName);
    }

    /// <summary>
    /// Encrypts the email with <c>user.DataKey</c> and updates the hash that sign-in looks it up by.
    /// </summary>
    public static void SetEmail(User user, string email, ICryptoService crypto)
    {
        user.Email = crypto.Encrypt(email, user.DataKey);
        user.NormalizedEmail = HashEmail(email, crypto);
    }

    /// <summary>The hash of an email as it was typed; <see cref="ICryptoService.HashEmail"/> takes a normalized one.</summary>
    public static string HashEmail(string email, ICryptoService crypto) =>
        crypto.HashEmail(Normalizer.NormalizeEmail(email));
}
