using System.Net;
using backend.Features;
using backend.Models;
using backend.Services;
using backend.Util;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace backend.Tests.Util;

/// <summary>The account emails' links: where they open, and what they carry.</summary>
public class AuthEmailsTests
{
    private const string To = "person@example.com";
    private static readonly Guid UserId = new("0b6f2c2e-58a4-4d1a-9a59-0f0d7f3c1a11");

    // Identity tokens hold characters a URL cannot.
    private const string Token = "CfDJ8+a/token==";

    [Theory]
    [InlineData("confirm", "confirm-email", WorkspaceLocale.En, "en")]
    [InlineData("confirm", "confirm-email", WorkspaceLocale.No, "no")]
    [InlineData("reset", "reset-password", WorkspaceLocale.En, "en")]
    [InlineData("reset", "reset-password", WorkspaceLocale.No, "no")]
    [InlineData("change", "confirm-email-change", WorkspaceLocale.En, "en")]
    [InlineData("change", "confirm-email-change", WorkspaceLocale.No, "no")]
    public void Links_OpenThePageUnderThePublicAddress_WithTheUserIdTokenAndLanguage(
        string kind, string path, WorkspaceLocale language, string languageInLink)
    {
        var email = Write(kind, language);

        Assert.Equal(To, email.To);
        Assert.Equal(UserId, email.UserId);
        Assert.StartsWith($"https://kunbord.example.com/{path}?", email.Link);
        Assert.Contains($"\n{email.Link}\n", email.Text);
        Assert.Contains($"href=\"{WebUtility.HtmlEncode(email.Link)}\"", email.Html);
        var query = QueryHelpers.ParseQuery(new Uri(email.Link!).Query);
        Assert.Equal(UserId.ToString(), query["userId"].ToString());
        Assert.Equal(Token, AuthEmails.DecodeToken(query["code"].ToString()));
        Assert.Equal(languageInLink, query["language"].ToString());
    }

    [Theory]
    [InlineData("confirm")]
    [InlineData("reset")]
    [InlineData("change")]
    public void NorwegianEmails_AreInNorwegian_AndNoLinkCarriesTheEmailAddress(string kind)
    {
        var english = Write(kind, WorkspaceLocale.En);
        var norwegian = Write(kind, WorkspaceLocale.No);

        Assert.NotEqual(english.Subject, norwegian.Subject);
        Assert.DoesNotContain("person", norwegian.Link);
        Assert.DoesNotContain("person", english.Link);
    }

    [Theory]
    [InlineData(WorkspaceLocale.En, "en")]
    [InlineData(WorkspaceLocale.No, "no")]
    public void NoticesToTheAccountsAddress_LinkToForgotPassword_AndAreNoWayIntoTheAccount(
        WorkspaceLocale language, string languageInLink)
    {
        var emails = Emails();

        Assert.All([emails.PasswordChanged(To, UserId, language), emails.EmailChangeRequested(To, UserId, language)], email =>
        {
            Assert.Equal($"https://kunbord.example.com/forgot-password?language={languageInLink}", email.Link);
            Assert.DoesNotContain(UserId.ToString(), email.Html);
        });
    }

    [Fact]
    public void TheEmailNotice_HasNoLink_BecauseItsAddressCannotGetInAnyMore()
    {
        var email = Emails().EmailChanged(To, UserId, WorkspaceLocale.En);

        Assert.Null(email.Link);
        Assert.DoesNotContain("http", email.Text);
        Assert.DoesNotContain("href", email.Html);
    }

    [Fact]
    public void NoticesAboutTwoChanges_AreTwoEmails()
    {
        var emails = Emails();

        Assert.NotEqual(
            emails.PasswordChanged(To, UserId, WorkspaceLocale.En).Id,
            emails.PasswordChanged(To, UserId, WorkspaceLocale.En).Id);
        Assert.NotEqual(
            emails.EmailChangeRequested(To, UserId, WorkspaceLocale.En).Id,
            emails.EmailChangeRequested(To, UserId, WorkspaceLocale.En).Id);
        Assert.NotEqual(
            emails.EmailChanged(To, UserId, WorkspaceLocale.En).Id,
            emails.EmailChanged(To, UserId, WorkspaceLocale.En).Id);
    }

    [Fact]
    public void EncodedTokens_AreSafeInAUrl()
    {
        var code = AuthEmails.EncodeToken(Token);

        Assert.DoesNotContain('+', code);
        Assert.DoesNotContain('/', code);
        Assert.DoesNotContain('=', code);
    }

    [Theory]
    [InlineData("not base64!")]
    [InlineData("a")]
    public void DecodeToken_ReturnsNull_ForACodeThatIsNotBase64Url(string code) =>
        Assert.Null(AuthEmails.DecodeToken(code));

    private static EmailMessage Write(string kind, WorkspaceLocale language)
    {
        var emails = Emails();
        return kind switch
        {
            "confirm" => emails.ConfirmEmail(To, UserId, Token, language),
            "reset" => emails.ResetPassword(To, UserId, Token, language),
            _ => emails.ConfirmEmailChange(To, UserId, Token, language),
        };
    }

    /// <summary>A trailing slash on the address must not double the slash in the link.</summary>
    private static AuthEmails Emails() => new(new ConfigurationBuilder()
        .AddInMemoryCollection(new Dictionary<string, string?> { [PublicUrl.Setting] = "https://kunbord.example.com/" })
        .Build());
}
