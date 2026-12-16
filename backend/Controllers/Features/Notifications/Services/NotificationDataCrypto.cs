using System.Security.Cryptography;
using backend.Models;
using backend.Services;

namespace backend.Features;

/// <summary>
/// The names in <see cref="NotificationData"/> (workspace, board, item) are workspace content, so they are
/// stored encrypted with that workspace's data key, like the rest of its data. Ids and from/to values stay plain.
/// Deleting the workspace deletes its data key, which leaves those names unreadable (and shown as missing).
/// </summary>
public static class NotificationDataCrypto
{
    /// <summary>
    /// A copy with the names encrypted. Without a data key (no <see cref="NotificationData.WorkspaceId"/>, or the
    /// workspace is gone) the names are dropped rather than stored in plain text.
    /// </summary>
    public static NotificationData Encrypt(NotificationData data, byte[]? dataKey, ICryptoService crypto) =>
        data with
        {
            WorkspaceName = Protect(data.WorkspaceName, dataKey, crypto),
            BoardName = Protect(data.BoardName, dataKey, crypto),
            ItemName = Protect(data.ItemName, dataKey, crypto),
        };

    /// <summary>A copy with the names decrypted; a name that cannot be decrypted comes back null.</summary>
    public static NotificationData Decrypt(NotificationData data, byte[]? dataKey, ICryptoService crypto) =>
        data with
        {
            WorkspaceName = Unprotect(data.WorkspaceName, dataKey, crypto),
            BoardName = Unprotect(data.BoardName, dataKey, crypto),
            ItemName = Unprotect(data.ItemName, dataKey, crypto),
        };

    private static string? Protect(string? value, byte[]? dataKey, ICryptoService crypto) =>
        string.IsNullOrEmpty(value) || dataKey is null ? null : crypto.Encrypt(value, dataKey);

    private static string? Unprotect(string? value, byte[]? dataKey, ICryptoService crypto)
    {
        if (string.IsNullOrEmpty(value) || dataKey is null) return null;
        try
        {
            return crypto.Decrypt(value, dataKey);
        }
        catch (Exception ex) when (ex is CryptographicException or FormatException or ArgumentException)
        {
            return null;
        }
    }
}
