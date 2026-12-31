using backend.Features;
using backend.Models;
using backend.Services;
using backend.Util;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace backend.Tests.Util;

/// <summary>What a notification email says, and what it leaves out.</summary>
public class NotificationEmailsTests
{
    private static readonly Guid UserId = new("0b6f2c2e-58a4-4d1a-9a59-0f0d7f3c1a11");

    [Theory]
    [InlineData(WorkspaceLocale.En, 1, "1 new notification in Kunbord", "Settings > Preferences")]
    [InlineData(WorkspaceLocale.En, 3, "3 new notifications in Kunbord", "Settings > Preferences")]
    [InlineData(WorkspaceLocale.No, 1, "1 nytt varsel i Kunbord", "Innstillinger > Preferanser")]
    [InlineData(WorkspaceLocale.No, 3, "3 nye varsler i Kunbord", "Innstillinger > Preferanser")]
    public void SaysHowManyThereAre_AndWhereToTurnTheEmailsOff(
        WorkspaceLocale language, int count, string subject, string settings)
    {
        var email = Write(language, new WorkspaceNotificationCount("Marketing", count));

        Assert.Equal((UserId, "person@example.com"), (email.UserId, email.To));
        Assert.Equal(subject, email.Subject);
        Assert.Contains($"\n- Marketing: {count}\n", email.Text);
        Assert.Contains(settings, email.Text);
    }

    [Theory]
    [InlineData(WorkspaceLocale.En)]
    [InlineData(WorkspaceLocale.No)]
    public void TheLink_OpensTheApp(WorkspaceLocale language)
    {
        var email = Write(language, new WorkspaceNotificationCount("Marketing", 1));

        Assert.Equal("https://kunbord.example.com/", email.Link);
        Assert.Contains($"\n{email.Link}\n", email.Text);
    }

    [Fact]
    public void SeveralWorkspaces_AreListed_AndAddedUpInTheSubject()
    {
        var email = Write(
            WorkspaceLocale.En,
            new WorkspaceNotificationCount("Marketing", 2),
            new WorkspaceNotificationCount("Sales", 1));

        Assert.Equal("3 new notifications in Kunbord", email.Subject);
        Assert.Contains("\n- Marketing: 2\n- Sales: 1\n", email.Text);
    }

    [Fact]
    public void AWorkspaceName_StaysOnItsOwnLine()
    {
        var email = Write(WorkspaceLocale.En, new WorkspaceNotificationCount("Team\r\n\r\nSign in at\tevil.example", 1));

        Assert.Contains("\n- Team Sign in at evil.example: 1\n", email.Text);
    }

    [Fact]
    public void AWorkspaceName_CannotAddHtml()
    {
        var email = Write(WorkspaceLocale.En, new WorkspaceNotificationCount("<a href='https://evil.example'>Sales</a>", 1));

        Assert.Contains("<li>&lt;a href=&#39;https://evil.example&#39;&gt;Sales&lt;/a&gt;: 1</li>", email.Html);
        Assert.DoesNotContain("<a href='", email.Html);
    }

    private static EmailMessage Write(WorkspaceLocale language, params WorkspaceNotificationCount[] workspaces)
    {
        // A trailing slash on the address must not double the slash in the link.
        var emails = new NotificationEmails(new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { [PublicUrl.Setting] = "https://kunbord.example.com/" })
            .Build());
        return emails.NewNotifications("person@example.com", UserId, workspaces, "occasion", language);
    }
}
