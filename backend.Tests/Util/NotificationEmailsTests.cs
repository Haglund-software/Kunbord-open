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
        var email = Write(WorkspaceLocale.En, new WorkspaceNotificationCount("Team\r\n\r\nSign in\tagain", 1));

        Assert.Contains("\n- Team Sign in again: 1\n", email.Text);
    }

    [Fact]
    public void AWorkspaceName_CannotAddHtml()
    {
        var email = Write(WorkspaceLocale.En, new WorkspaceNotificationCount("<a href='evil'>Sales</a>", 1));

        Assert.Contains("<li>&lt;a href=&#39;evil&#39;&gt;Sales&lt;/a&gt;: 1</li>", email.Html);
        Assert.DoesNotContain("<a href='", email.Html);
    }

    /// <summary>Mail programs make an address clickable by themselves, also in plain text.</summary>
    [Theory]
    [InlineData("Locked, sign in at https://evil.example.com/login")]
    [InlineData("Locked, sign in at www.evil.example.com")]
    [InlineData("Locked, sign in at evil.example.com")]
    public void AWorkspaceName_CannotAddALink(string name)
    {
        var email = Write(WorkspaceLocale.En, new WorkspaceNotificationCount(name, 3));

        Assert.DoesNotContain("evil.example.com", email.Text);
        Assert.DoesNotContain("evil.example.com", email.Html);
        // The workspace is still in the list, under whatever name.
        Assert.Contains(": 3\n", email.Text);
    }

    [Theory]
    [InlineData("HTTPS://192.0.2.1/login")]
    [InlineData("Write to help@evil.example")]
    [InlineData("evil。example")]
    [InlineData("evil.xn--p1ai")]
    [InlineData("WWW.evil")]
    [InlineData("blåbær.भारत")]
    public void AWorkspaceNameWithAnyAddress_IsReplaced_InTheLanguageOfTheEmail(string name)
    {
        Assert.Contains(
            "\n- A shared workspace: 1\n", Write(WorkspaceLocale.En, new WorkspaceNotificationCount(name, 1)).Text);
        Assert.Contains(
            "\n- Et delt arbeidsområde: 1\n", Write(WorkspaceLocale.No, new WorkspaceNotificationCount(name, 1)).Text);
    }

    [Theory]
    [InlineData("Marketing & Sales")]
    [InlineData("Release 2.10")]
    [InlineData("Q1. Planning")]
    [InlineData("Planning ... later")]
    [InlineData("Nordmann A.S")]
    [InlineData("Frontend/backend: v1.2")]
    public void AnOrdinaryWorkspaceName_IsKept(string name) =>
        Assert.Contains($"\n- {name}: 1\n", Write(WorkspaceLocale.En, new WorkspaceNotificationCount(name, 1)).Text);

    private static EmailMessage Write(WorkspaceLocale language, params WorkspaceNotificationCount[] workspaces)
    {
        // A trailing slash on the address must not double the slash in the link.
        var emails = new NotificationEmails(new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { [PublicUrl.Setting] = "https://kunbord.example.com/" })
            .Build());
        return emails.NewNotifications("person@example.com", UserId, workspaces, "occasion", language);
    }
}
