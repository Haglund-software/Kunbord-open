using System.Text;
using backend.Models;
using backend.Services;
using backend.Util;
using Microsoft.AspNetCore.WebUtilities;

namespace backend.Features;

/// <summary>
/// Writes the account emails in English or Norwegian. Their links open frontend pages under <c>PUBLIC_URL</c>, the same
/// ones for both, and carry the language to show the page in, never the email address. The links that confirm something
/// also carry the user id and an Identity token.
/// </summary>
public sealed class AuthEmails(IConfiguration configuration)
{
    public const string ConfirmEmailPath = "confirm-email";
    public const string ResetPasswordPath = "reset-password";
    public const string ConfirmEmailChangePath = "confirm-email-change";
    public const string ForgotPasswordPath = "forgot-password";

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

    /// <summary>Tells someone that their password is new, in case it was not them.</summary>
    public EmailMessage PasswordChanged(string to, Guid userId, WorkspaceLocale language)
    {
        var link = ForgotPasswordLink(language);
        return EmailLayout.Write(userId, to, language == WorkspaceLocale.No
            ? new EmailContent
            {
                Language = language,
                Subject = "Passordet ditt for Kunbord er endret",
                Intro = "Passordet til Kunbord-kontoen din er endret.",
                Button = new EmailButton("Tilbakestill passordet", link),
                Footer = "Hvis det var deg, trenger du ikke å gjøre noe. Hvis det ikke var deg, bør du tilbakestille passordet med en "
                    + "gang. Da blir alle som er logget inn på kontoen, logget ut.",
            }
            : new EmailContent
            {
                Language = language,
                Subject = "Your Kunbord password was changed",
                Intro = "The password for your Kunbord account was changed.",
                Button = new EmailButton("Reset password", link),
                Footer = "If it was you, you do not have to do anything. If it was not you, reset the password right away. That signs "
                    + "out everyone who is signed in to the account.",
            }, NewOccasion());
    }

    /// <summary>
    /// Tells someone that another address was asked for, in case it was not them. Sent before the change, because after it
    /// this address cannot get into the account any more. A new password also makes the link that completes the change stop
    /// working.
    /// </summary>
    public EmailMessage EmailChangeRequested(string to, Guid userId, WorkspaceLocale language)
    {
        var link = ForgotPasswordLink(language);
        return EmailLayout.Write(userId, to, language == WorkspaceLocale.No
            ? new EmailContent
            {
                Language = language,
                Subject = "Noen har bedt om å endre e-postadressen til Kunbord-kontoen din",
                Intro = "Noen har bedt om å bruke en annen e-postadresse for Kunbord-kontoen din. Den endres når den nye adressen er "
                    + "bekreftet.",
                Button = new EmailButton("Tilbakestill passordet", link),
                Footer = "Hvis det var deg, trenger du ikke å gjøre noe. Hvis det ikke var deg, bør du tilbakestille passordet med en "
                    + "gang. Da blir ikke adressen endret, og alle som er logget inn på kontoen, blir logget ut.",
            }
            : new EmailContent
            {
                Language = language,
                Subject = "Someone asked to change the email address of your Kunbord account",
                Intro = "Someone asked to use another email address for your Kunbord account. It changes once the new address is "
                    + "confirmed.",
                Button = new EmailButton("Reset password", link),
                Footer = "If it was you, you do not have to do anything. If it was not you, reset the password right away. That stops "
                    + "the change, and signs out everyone who is signed in to the account.",
            }, NewOccasion());
    }

    /// <summary>
    /// Tells the address an account had before that it is no longer the account's, in case it was not its owner who changed
    /// it. No link: this address cannot get into the account any more.
    /// </summary>
    public EmailMessage EmailChanged(string to, Guid userId, WorkspaceLocale language) =>
        EmailLayout.Write(userId, to, language == WorkspaceLocale.No
            ? new EmailContent
            {
                Language = language,
                Subject = "E-postadressen til Kunbord-kontoen din er endret",
                Intro = "Kunbord-kontoen din bruker nå en annen e-postadresse, og du kan ikke lenger logge inn med denne.",
                Footer = "Hvis det var deg, trenger du ikke å gjøre noe. Hvis det ikke var deg, bør du kontakte den som drifter Kunbord "
                    + "for dere, med en gang.",
            }
            : new EmailContent
            {
                Language = language,
                Subject = "The email address of your Kunbord account was changed",
                Intro = "Your Kunbord account now uses another email address, and you can no longer sign in with this one.",
                Footer = "If it was you, you do not have to do anything. If it was not you, contact the person who runs your Kunbord "
                    + "right away.",
            }, NewOccasion());

    /// <summary>
    /// For the emails that are sent without being asked for. Not a reset link, because they should not be a way into the
    /// account.
    /// </summary>
    private string ForgotPasswordLink(WorkspaceLocale language) =>
        QueryHelpers.AddQueryString(
            PublicUrl.To(configuration, ForgotPasswordPath), "language", EmailLayout.LanguageCode(language));

    /// <summary>These emails have no token in them, so two changes on one day would otherwise count as one email.</summary>
    private static string NewOccasion() => Guid.NewGuid().ToString();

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
