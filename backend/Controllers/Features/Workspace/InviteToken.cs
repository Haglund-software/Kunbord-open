using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.WebUtilities;

namespace backend.Features;

public static class InviteToken
{
    public const int MaxLength = 200;

    public static string GenerateToken()
    {
        var bytes = RandomNumberGenerator.GetBytes(32);
        return WebEncoders.Base64UrlEncode(bytes);
    }

    public static string HashToken(string token)
    {
        var digest = SHA256.HashData(Encoding.UTF8.GetBytes(token));
        return Convert.ToHexString(digest);
    }

    public static bool Matches(string storedHash, string providedToken)
    {
        if (providedToken.Length > MaxLength)
            return false;

        var storedBytes = Encoding.UTF8.GetBytes(storedHash);
        var providedBytes = Encoding.UTF8.GetBytes(HashToken(providedToken));
        if (storedBytes.Length != providedBytes.Length)
            return false;

        return CryptographicOperations.FixedTimeEquals(storedBytes, providedBytes);
    }
}
