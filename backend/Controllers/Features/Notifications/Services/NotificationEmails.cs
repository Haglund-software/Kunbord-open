using System.Text.RegularExpressions;
using backend.Models;
using backend.Services;
using backend.Util;

namespace backend.Features;

/// <summary>What one notification email says about one workspace.</summary>
/// <param name="WorkspaceName">Null when it can't be read; the email then calls it "A shared workspace".</param>
public sealed record WorkspaceNotificationCount(string? WorkspaceName, int Count);

/// <summary>
/// Writes the notification emails in English or Norwegian. An email is readable for the mail provider and everyone who
/// gets into the inbox, so it only says how many notifications there are and in which workspaces. What they are about,
/// and who caused them, stays in Kunbord.
/// </summary>
public sealed partial class NotificationEmails(IConfiguration configuration)
{
    /// <param name="occasion">See <see cref="EmailMessage.Occasion"/>: two of these emails often have the same text.</param>
    public EmailMessage NewNotifications(
        string to,
        Guid userId,
        IReadOnlyList<WorkspaceNotificationCount> workspaces,
        string occasion,
        WorkspaceLocale language)
    {
        // The app itself, in the language of the reader's preferences.
        var link = PublicUrl.To(configuration);
        var total = workspaces.Sum(w => w.Count);
        var list = workspaces.Select(w => $"{SafeName(w.WorkspaceName, language)}: {w.Count}").ToList();

        return EmailLayout.Write(userId, to, language == WorkspaceLocale.No
            ? new EmailContent
            {
                Language = language,
                Subject = $"{NorwegianCount(total)} i Kunbord",
                Intro = $"Du har {NorwegianCount(total)} i Kunbord:",
                List = list,
                Button = new EmailButton("Åpne Kunbord", link),
                Footer = "Du får denne e-posten fordi du har slått på e-postvarsler. Du kan endre hvor ofte de kommer, eller slå "
                    + "dem av, i Kunbord under Innstillinger > Preferanser.",
            }
            : new EmailContent
            {
                Language = language,
                Subject = $"{EnglishCount(total)} in Kunbord",
                Intro = $"You have {EnglishCount(total)} in Kunbord:",
                List = list,
                Button = new EmailButton("Open Kunbord", link),
                Footer = "You get this email because you turned on email notifications. You can change how often they come, or "
                    + "turn them off, in Kunbord under Settings > Preferences.",
            }, occasion);
    }

    private static string EnglishCount(int count) => count == 1 ? "1 new notification" : $"{count} new notifications";

    private static string NorwegianCount(int count) => count == 1 ? "1 nytt varsel" : $"{count} nye varsler";

    /// <summary>
    /// Someone else chose the name, so it must not pass for text of ours: it stays on one line, and one with a web address in
    /// it is left out, because mail programs turn an address into a link by themselves.
    /// </summary>
    private static string SafeName(string? name, WorkspaceLocale language)
    {
        if (name is not null)
        {
            var onOneLine = string.Join(' ', name.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
            if (!WebAddress().IsMatch(onOneLine))
                return onOneLine;
        }

        return language == WorkspaceLocale.No ? "Et delt arbeidsområde" : "A shared workspace";
    }

    /// <summary>
    /// "https://", "www.", or a dot between a letter or digit and at least two letters, as in "example.com". That includes
    /// names like "Node.js": which endings are domains changes all the time. Browsers read the other three dots as a dot too.
    /// </summary>
    [GeneratedRegex(@"://|www\.|[\p{L}\p{M}\p{N}][.\u3002\uFF0E\uFF61][\p{L}\p{M}]{2}", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex WebAddress();
}
