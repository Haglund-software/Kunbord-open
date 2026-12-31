using backend.Models;
using backend.Services;
using backend.Util;

namespace backend.Features;

/// <summary>What one notification email says about one workspace.</summary>
public sealed record WorkspaceNotificationCount(string WorkspaceName, int Count);

/// <summary>
/// Writes the notification emails in English or Norwegian. An email is readable for the mail provider and everyone who
/// gets into the inbox, so it only says how many notifications there are and in which workspaces. What they are about,
/// and who caused them, stays in Kunbord.
/// </summary>
public sealed class NotificationEmails(IConfiguration configuration)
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
        var list = workspaces.Select(w => $"{OnOneLine(w.WorkspaceName)}: {w.Count}").ToList();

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

    /// <summary>Someone else chose the name: line breaks in it must not pass for text of ours.</summary>
    private static string OnOneLine(string name) =>
        string.Join(' ', name.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
}
