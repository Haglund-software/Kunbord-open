using System.Text;
using backend.Models;
using Microsoft.AspNetCore.WebUtilities;

namespace backend.Features;

/// <summary>
/// Writes the account emails in English or Norwegian. Their links open frontend pages under <c>PUBLIC_URL</c>, the same
/// ones for both, and carry the user id, an Identity token and the language to show the page in, never the email address.
/// </summary>
public sealed class AuthEmails(IConfiguration configuration)
{
    public const string ConfirmEmailPath = "confirm-email";
    public const string ResetPasswordPath = "reset-password";
    public const string ConfirmEmailChangePath = "confirm-email-change";

    /// <summary>The address people open Kunbord on, e.g. <c>https://kunbord.example.com</c>.</summary>
    public const string PublicUrlKey = "PUBLIC_URL";

    /// <summary>How long a link works. Identity's token lifetime is set from it, so the emails cannot promise more.</summary>
    public const int LinkLifetimeHours = 24;

    public AuthEmail ConfirmEmail(string to, Guid userId, string token, WorkspaceLocale language)
    {
        var link = Link(ConfirmEmailPath, userId, token, language);
        return language == WorkspaceLocale.No
            ? new AuthEmail(userId, to, "Bekreft e-postadressen din for Kunbord",
                $"Åpne denne lenken for å bekrefte e-postadressen din:\n\n{link}\n\n"
                + $"Lenken virker i {LinkLifetimeHours} timer. Hvis du ikke har opprettet en Kunbord-konto, kan du se bort fra denne e-posten.",
                link)
            : new AuthEmail(userId, to, "Confirm your email for Kunbord",
                $"Open this link to confirm your email address:\n\n{link}\n\n"
                + $"The link works for {LinkLifetimeHours} hours. If you did not create a Kunbord account, you can ignore this email.",
                link);
    }

    public AuthEmail ResetPassword(string to, Guid userId, string token, WorkspaceLocale language)
    {
        var link = Link(ResetPasswordPath, userId, token, language);
        return language == WorkspaceLocale.No
            ? new AuthEmail(userId, to, "Tilbakestill passordet ditt for Kunbord",
                $"Noen har bedt om å tilbakestille passordet til Kunbord-kontoen din. Åpne denne lenken for å velge et nytt:\n\n{link}\n\n"
                + $"Lenken virker i {LinkLifetimeHours} timer. Hvis det ikke var deg, kan du se bort fra denne e-posten; passordet ditt er det samme.",
                link)
            : new AuthEmail(userId, to, "Reset your Kunbord password",
                $"Someone asked to reset the password for your Kunbord account. Open this link to choose a new one:\n\n{link}\n\n"
                + $"The link works for {LinkLifetimeHours} hours. If it was not you, you can ignore this email; your password stays the same.",
                link);
    }

    public AuthEmail ConfirmEmailChange(string to, Guid userId, string token, WorkspaceLocale language)
    {
        var link = Link(ConfirmEmailChangePath, userId, token, language);
        return language == WorkspaceLocale.No
            ? new AuthEmail(userId, to, "Bekreft den nye e-postadressen din for Kunbord",
                $"Åpne denne lenken for å bruke denne adressen for Kunbord-kontoen din:\n\n{link}\n\n"
                + $"Lenken virker i {LinkLifetimeHours} timer. Hvis du ikke ba om dette, kan du se bort fra denne e-posten.",
                link)
            : new AuthEmail(userId, to, "Confirm your new email for Kunbord",
                $"Open this link to use this address for your Kunbord account:\n\n{link}\n\n"
                + $"The link works for {LinkLifetimeHours} hours. If you did not ask for this, you can ignore this email.",
                link);
    }

    /// <summary>Identity tokens hold characters a URL cannot; the link carries them base64url-encoded.</summary>
    public static string EncodeToken(string token) => WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(token));

    /// <summary>Reverses <see cref="EncodeToken"/>; null when the code was not one of ours.</summary>
    public static string? DecodeToken(string code)
    {
        try
        {
            return Encoding.UTF8.GetString(WebEncoders.Base64UrlDecode(code));
        }
        catch (FormatException)
        {
            return null;
        }
    }

    private string Link(string path, Guid userId, string token, WorkspaceLocale language)
    {
        var publicUrl = (configuration[PublicUrlKey] ?? string.Empty).TrimEnd('/');
        return QueryHelpers.AddQueryString(
            $"{publicUrl}/{path}",
            new Dictionary<string, string?>
            {
                ["userId"] = userId.ToString(),
                ["code"] = EncodeToken(token),
                // One of the frontend's locales; validateEmailLinkSearch reads it.
                ["language"] = language == WorkspaceLocale.No ? "no" : "en",
            });
    }
}
