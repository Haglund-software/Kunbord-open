using System.Text;
using backend.Models;
using backend.Services;
using backend.Util;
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

    /// <summary>How long a link works. Identity's token lifetime is set from it, so the emails cannot promise more.</summary>
    public const int LinkLifetimeHours = 24;

    private static readonly string EnglishLifetime = $"The link works for {LinkLifetimeHours} hours.";
    private static readonly string NorwegianLifetime = $"Lenken virker i {LinkLifetimeHours} timer.";

    public EmailMessage ConfirmEmail(string to, Guid userId, string token, WorkspaceLocale language)
    {
        var link = Link(ConfirmEmailPath, userId, token, language);
        return EmailLayout.Write(userId, to, language == WorkspaceLocale.No
            ? new EmailContent
            {
                Language = language,
                Subject = "Bekreft e-postadressen din for Kunbord",
                Intro = "Bekreft at denne e-postadressen er din, så er Kunbord-kontoen din klar til bruk.",
                Button = new EmailButton("Bekreft e-postadressen", link),
                Footer = $"{NorwegianLifetime} Hvis du ikke har opprettet en Kunbord-konto, kan du se bort fra denne e-posten.",
            }
            : new EmailContent
            {
                Language = language,
                Subject = "Confirm your email for Kunbord",
                Intro = "Confirm that this email address is yours, and your Kunbord account is ready to use.",
                Button = new EmailButton("Confirm email address", link),
                Footer = $"{EnglishLifetime} If you did not create a Kunbord account, you can ignore this email.",
            });
    }

    public EmailMessage ResetPassword(string to, Guid userId, string token, WorkspaceLocale language)
    {
        var link = Link(ResetPasswordPath, userId, token, language);
        return EmailLayout.Write(userId, to, language == WorkspaceLocale.No
            ? new EmailContent
            {
                Language = language,
                Subject = "Tilbakestill passordet ditt for Kunbord",
                Intro = "Noen har bedt om å tilbakestille passordet til Kunbord-kontoen din.",
                Button = new EmailButton("Velg nytt passord", link),
                Footer = $"{NorwegianLifetime} Hvis det ikke var deg, kan du se bort fra denne e-posten; passordet ditt er det samme.",
            }
            : new EmailContent
            {
                Language = language,
                Subject = "Reset your Kunbord password",
                Intro = "Someone asked to reset the password for your Kunbord account.",
                Button = new EmailButton("Choose a new password", link),
                Footer = $"{EnglishLifetime} If it was not you, you can ignore this email; your password stays the same.",
            });
    }

    public EmailMessage ConfirmEmailChange(string to, Guid userId, string token, WorkspaceLocale language)
    {
        var link = Link(ConfirmEmailChangePath, userId, token, language);
        return EmailLayout.Write(userId, to, language == WorkspaceLocale.No
            ? new EmailContent
            {
                Language = language,
                Subject = "Bekreft den nye e-postadressen din for Kunbord",
                Intro = "Bekreft at du vil bruke denne e-postadressen for Kunbord-kontoen din.",
                Button = new EmailButton("Bekreft ny e-postadresse", link),
                Footer = $"{NorwegianLifetime} Hvis du ikke ba om dette, kan du se bort fra denne e-posten.",
            }
            : new EmailContent
            {
                Language = language,
                Subject = "Confirm your new email for Kunbord",
                Intro = "Confirm that you want to use this email address for your Kunbord account.",
                Button = new EmailButton("Confirm new email address", link),
                Footer = $"{EnglishLifetime} If you did not ask for this, you can ignore this email.",
            });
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

    private string Link(string path, Guid userId, string token, WorkspaceLocale language) =>
        QueryHelpers.AddQueryString(
            PublicUrl.To(configuration, path),
            new Dictionary<string, string?>
            {
                ["userId"] = userId.ToString(),
                ["code"] = EncodeToken(token),
                // One of the frontend's locales; validateEmailLinkSearch reads it.
                ["language"] = EmailLayout.LanguageCode(language),
            });
}
