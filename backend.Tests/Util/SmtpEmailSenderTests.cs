using System.Net;
using System.Net.Sockets;
using System.Text;
using backend.Services;
using MailKit.Net.Smtp;
using Microsoft.Extensions.Options;
using MimeKit;
using Xunit;

namespace backend.Tests.Util;

/// <summary>What a mail server gets, and what is left of its refusal, against a server on this machine.</summary>
public class SmtpEmailSenderTests
{
    private const string Address = "person@example.com";
    private const string Refusal = $"550 5.1.1 <{Address}>: Recipient address rejected";

    private static readonly EmailMessage Email =
        new(Guid.NewGuid(), Address, "Subject", "Text", $"<img src=\"cid:{EmailLogo.ContentId}\">", "https://x/");

    [Fact]
    public async Task TheEmail_HasTextAndHtml_WithTheLogoInside_AndIsMarkedAsAutomatic()
    {
        var message = await SendAsync(Email);

        Assert.Equal((Email.Text, Email.Html), (message.TextBody.TrimEnd(), message.HtmlBody.TrimEnd()));
        // Clients show the last part they can: the HTML, which has the logo next to it and not as a file to download.
        var alternatives = Assert.IsType<MultipartAlternative>(message.Body);
        var html = Assert.IsType<MultipartRelated>(alternatives[^1]);
        var logo = Assert.IsType<MimePart>(html[^1]);
        Assert.Equal((EmailLogo.ContentId, "image/png"), (logo.ContentId, logo.ContentType.MimeType));
        Assert.Equal(ContentDisposition.Inline, logo.ContentDisposition?.Disposition);
        Assert.Empty(message.Attachments);
        Assert.Equal("auto-generated", message.Headers["Auto-Submitted"]);
        Assert.Equal("OOF, AutoReply", message.Headers["X-Auto-Response-Suppress"]);
    }

    [Fact]
    public async Task ARetry_HasTheSameMessageId_OnTheSendersDomain_AndAnotherEmailDoesNot()
    {
        var first = await SendAsync(Email);
        var retry = await SendAsync(Email);
        var other = await SendAsync(Email with { Occasion = "The same text a day later" });

        Assert.Equal($"{Email.Id}@example.com", first.MessageId);
        Assert.Equal(first.MessageId, retry.MessageId);
        Assert.NotEqual(first.MessageId, other.MessageId);
    }

    [Fact]
    public async Task ARefusal_KeepsTheCodes_ButNotTheServersText_WhichRepeatsTheAddress()
    {
        using var listener = Listen();
        var server = ServeAsync(listener, recipientAnswer: Refusal);

        var refusal = await Assert.ThrowsAsync<SmtpCommandException>(
            () => Sender(listener).SendAsync(Email, TestContext.Current.CancellationToken));

        await server;
        Assert.Equal(SmtpErrorCode.RecipientNotAccepted, refusal.ErrorCode);
        Assert.Equal(SmtpStatusCode.MailboxUnavailable, refusal.StatusCode);
        Assert.Contains("550", refusal.Message);
        // ToString is what a logger writes, with any inner exception.
        Assert.DoesNotContain(Address, refusal.ToString());
    }

    [Fact]
    public async Task ALoginThatFailsForNow_IsWorthAnotherAttempt_ButAWrongPasswordIsNot()
    {
        Assert.Equal(EmailFailure.Temporary, await LogInAsync("454 4.7.0 Temporary authentication failure"));
        Assert.Equal(EmailFailure.Permanent, await LogInAsync("535 5.7.8 Username and password not accepted"));

        static async Task<EmailFailure> LogInAsync(string answer)
        {
            using var listener = Listen();
            var server = ServeAsync(listener, recipientAnswer: "250 OK", loginAnswer: answer);

            var failure = await Record.ExceptionAsync(
                () => Sender(listener, username: "kunbord").SendAsync(Email, TestContext.Current.CancellationToken));

            Assert.Empty(await server);
            Assert.NotNull(failure);
            return EmailFailures.Of(failure);
        }
    }

    /// <summary>The message as the server got it.</summary>
    private static async Task<MimeMessage> SendAsync(EmailMessage email)
    {
        var ct = TestContext.Current.CancellationToken;
        using var listener = Listen();
        var server = ServeAsync(listener, recipientAnswer: "250 OK");

        await Sender(listener).SendAsync(email, ct);

        using var received = new MemoryStream(Encoding.UTF8.GetBytes(await server));
        return await MimeMessage.LoadAsync(received, ct);
    }

    private static TcpListener Listen()
    {
        var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        return listener;
    }

    private static SmtpEmailSender Sender(TcpListener listener, string? username = null) => new(Options.Create(new SmtpOptions
    {
        Host = IPAddress.Loopback.ToString(),
        Port = ((IPEndPoint)listener.LocalEndpoint).Port,
        From = "Kunbord <kunbord@example.com>",
        Security = SmtpSecurity.None,
        Username = username,
        Password = "password",
    }));

    /// <summary>Takes one connection and returns the message sent over it, if any, once the client hangs up.</summary>
    /// <param name="loginAnswer">Null for a server without a login.</param>
    private static async Task<string> ServeAsync(TcpListener listener, string recipientAnswer, string? loginAnswer = null)
    {
        var ct = TestContext.Current.CancellationToken;
        using var client = await listener.AcceptTcpClientAsync(ct);
        await using var stream = client.GetStream();
        using var reader = new StreamReader(stream);
        await using var writer = new StreamWriter(stream) { NewLine = "\r\n", AutoFlush = true };

        var message = new StringBuilder();
        await writer.WriteLineAsync("220 localhost");
        while (await reader.ReadLineAsync(ct) is string line)
        {
            if (loginAnswer is not null && line.StartsWith("EHLO", StringComparison.OrdinalIgnoreCase))
            {
                await writer.WriteLineAsync("250-localhost");
                await writer.WriteLineAsync("250 AUTH PLAIN");
            }
            else if (loginAnswer is not null && line.StartsWith("AUTH", StringComparison.OrdinalIgnoreCase))
            {
                await writer.WriteLineAsync(loginAnswer);
            }
            else if (line.StartsWith("RCPT TO:", StringComparison.OrdinalIgnoreCase))
            {
                await writer.WriteLineAsync(recipientAnswer);
            }
            else if (line == "DATA")
            {
                await writer.WriteLineAsync("354 Go on");
                while (await reader.ReadLineAsync(ct) is string content && content != ".")
                    message.Append(content).Append("\r\n");
                await writer.WriteLineAsync("250 OK");
            }
            else
            {
                await writer.WriteLineAsync("250 OK");
            }
        }

        return message.ToString();
    }
}
