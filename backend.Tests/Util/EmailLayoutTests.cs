using backend.Models;
using backend.Services;
using Xunit;

namespace backend.Tests.Util;

/// <summary>How an email looks as plain text and as HTML, whatever it is about.</summary>
public class EmailLayoutTests
{
    private static readonly EmailContent Content = new()
    {
        Language = WorkspaceLocale.En,
        Subject = "A subject",
        Intro = "An intro",
        List = ["One", "Two"],
        Button = new EmailButton("Open", "https://kunbord.example.com/?a=1&b=2"),
        Footer = "A footer",
    };

    [Fact]
    public void TheText_HasEveryPart_AndTheLinkOnItsOwnLine() =>
        Assert.Equal(
            "An intro\n\n- One\n- Two\n\nOpen:\nhttps://kunbord.example.com/?a=1&b=2\n\nA footer",
            Write(Content).Text);

    [Fact]
    public void WithoutAList_ThereIsNoGapInTheText_AndNoneInTheHtml()
    {
        var email = Write(Content with { List = [] });

        Assert.StartsWith("An intro\n\nOpen:\n", email.Text);
        Assert.DoesNotContain("<ul", email.Html);
    }

    [Fact]
    public void WithoutAButton_ThereIsNoLink()
    {
        var email = Write(Content with { Button = null });

        Assert.Null(email.Link);
        Assert.EndsWith("- Two\n\nA footer", email.Text);
        Assert.DoesNotContain("<a ", email.Html);
    }

    [Theory]
    [InlineData(WorkspaceLocale.En, "en")]
    [InlineData(WorkspaceLocale.No, "no")]
    public void TheHtml_NamesItsLanguage_AndShowsTheLogo(WorkspaceLocale language, string code)
    {
        var html = Write(Content with { Language = language }).Html;

        Assert.Contains($"<html lang=\"{code}\">", html);
        Assert.Contains($"src=\"cid:{EmailLogo.ContentId}\"", html);
        // Shown while a client blocks images.
        Assert.Contains("alt=\"Kunbord\"", html);
    }

    [Fact]
    public void TheHtml_LoadsNothingFromTheInternet()
    {
        var html = Write(Content).Html;

        Assert.Equal(1, html.Split("http").Length - 1);
        Assert.Contains("href=\"https://kunbord.example.com/?a=1&amp;b=2\"", html);
    }

    [Fact]
    public void EveryPart_IsEncodedInTheHtml()
    {
        const string markup = "<b>\"x\"</b>";
        var html = Write(new EmailContent
        {
            Language = WorkspaceLocale.En,
            Subject = markup,
            Intro = markup,
            List = [markup],
            Button = new EmailButton(markup, $"https://kunbord.example.com/{markup}"),
            Footer = markup,
        }).Html;

        Assert.DoesNotContain("<b>", html);
        Assert.Equal(6, html.Split("&lt;b&gt;&quot;x&quot;&lt;/b&gt;").Length - 1);
    }

    [Fact]
    public void TheLogo_IsAPng() => Assert.Equal([0x89, (byte)'P', (byte)'N', (byte)'G'], EmailLogo.Png[..4]);

    private static EmailMessage Write(EmailContent content) =>
        EmailLayout.Write(Guid.NewGuid(), "person@example.com", content);
}
