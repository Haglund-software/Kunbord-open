namespace backend.Features;

/// <summary>
/// What the API shows of the caller's email: enough to recognize it, so the address itself is only sent when they ask
/// for it (<c>POST api/auth/reveal-email</c>).
/// </summary>
public static class EmailMask
{
    /// <summary><c>v****@provider.com</c>. Always four stars, so the mask does not tell how long the address is.</summary>
    public static string Mask(string email) => $"{email[0]}****{email[email.LastIndexOf('@')..]}";
}
