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

    /// <summary>A mail server that restarts or has too much to do hangs up halfway, and takes the email a moment later.</summary>
    [Fact]
    public async Task AConnectionThatBreaksDuringTheTlsHandshake_IsWorthAnotherAttempt()
    {
        var ct = TestContext.Current.CancellationToken;
        using var listener = Listen();
        var server = HangUpAsync();

        var failure = await Record.ExceptionAsync(
            () => Sender(listener, security: SmtpSecurity.SslOnConnect).SendAsync(Email, ct));

        await server;
        Assert.NotNull(failure);
        Assert.Equal(EmailFailure.Temporary, EmailFailures.Of(failure));

        async Task HangUpAsync()
        {
            using var client = await listener.AcceptTcpClientAsync(ct);
            // Once something arrives, the client has started the handshake.
            Assert.NotEqual(0, await client.GetStream().ReadAsync(new byte[1024], ct));
        }
    }

    [Fact]
    public async Task ABatch_ConnectsAndSignsInOnce()
    {
        var ct = TestContext.Current.CancellationToken;
        using var listener = Listen();
        var server = ServeManyAsync(listener, connections: 1, loginAnswer: "235 OK");

        await using (var batch = Sender(listener, username: "kunbord").StartBatch())
        {
            for (var i = 0; i < 3; i++)
                await batch.SendAsync(Email, ct);
        }

        var connection = Assert.Single(await server);
        Assert.Equal((1, 3), (connection.Logins, connection.Messages.Count));
    }

    /// <summary>
    /// Servers limit how many emails they take over one connection. Some say so and hang up, some only say so, and some
    /// just hang up.
    /// </summary>
    [Theory]
    [InlineData("421 4.7.0 Too many messages, closing the connection")]
    [InlineData("451 4.7.1 Too many messages in this connection")]
    [InlineData(null)]
    public async Task ABatch_GoesOnOverANewConnection_WhenTheServerWantsNoMoreOverTheOldOne(string? answerAtLimit)
    {
        var ct = TestContext.Current.CancellationToken;
        using var listener = Listen();
        var server = ServeManyAsync(listener, connections: 2, limit: 2, answerAtLimit: answerAtLimit);

        await using (var batch = Sender(listener).StartBatch())
        {
            for (var i = 0; i < 4; i++)
                await batch.SendAsync(Email with { Subject = $"Email {i}" }, ct);
        }

        // Every email once.
        var messages = (await server).Select(connection => connection.Messages).ToList();
        Assert.Equal([2, 2], messages.Select(m => m.Count));
        Assert.All(messages.SelectMany(m => m).Index(), m => Assert.Contains($"Subject: Email {m.Index}\r\n", m.Item));
    }

    [Fact]
    public async Task ARefusedEmail_DoesNotEndTheBatch()
    {
        var ct = TestContext.Current.CancellationToken;
        using var listener = Listen();
        var server = ServeManyAsync(listener, connections: 1, refused: "refused@example.com");

        await using (var batch = Sender(listener).StartBatch())
        {
            await batch.SendAsync(Email, ct);
            await Assert.ThrowsAsync<SmtpCommandException>(
                () => batch.SendAsync(Email with { To = "refused@example.com" }, ct));
            await batch.SendAsync(Email, ct);
        }

        Assert.Equal(2, Assert.Single(await server).Messages.Count);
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

    private static SmtpEmailSender Sender(
        TcpListener listener,
        string? username = null,
        SmtpSecurity security = SmtpSecurity.None) => new(Options.Create(new SmtpOptions
        {
            Host = IPAddress.Loopback.ToString(),
            Port = ((IPEndPoint)listener.LocalEndpoint).Port,
            From = "Kunbord <kunbord@example.com>",
            Security = security,
            Username = username,
            Password = "password",
        }));

    /// <summary>Takes one connection and returns the message sent over it, if any, once the client hangs up.</summary>
    /// <param name="loginAnswer">Null for a server without a login.</param>
    private static async Task<string> ServeAsync(TcpListener listener, string recipientAnswer, string? loginAnswer = null) =>
        string.Concat((await ServeConnectionAsync(listener, _ => recipientAnswer, loginAnswer)).Messages);

    /// <summary>Takes this many connections, one after another.</summary>
    /// <param name="limit">The messages it takes over one connection.</param>
    /// <param name="answerAtLimit">What it says to the next one. Null hangs up after the last one instead.</param>
    /// <param name="refused">An address it doesn't know.</param>
    private static async Task<List<Connection>> ServeManyAsync(
        TcpListener listener,
        int connections,
        string? loginAnswer = null,
        int limit = int.MaxValue,
        string? answerAtLimit = null,
        string? refused = null)
    {
        var served = new List<Connection>();
        while (served.Count < connections)
            served.Add(await ServeConnectionAsync(
                listener,
                command => refused is not null && command.Contains(refused) ? Refusal : "250 OK",
                loginAnswer,
                limit,
                answerAtLimit));
        return served;
    }

    private static async Task<Connection> ServeConnectionAsync(
        TcpListener listener,
        Func<string, string> recipientAnswer,
        string? loginAnswer = null,
        int limit = int.MaxValue,
        string? answerAtLimit = null)
    {
        var ct = TestContext.Current.CancellationToken;
        using var client = await listener.AcceptTcpClientAsync(ct);
        await using var stream = client.GetStream();
        using var reader = new StreamReader(stream);
        await using var writer = new StreamWriter(stream) { NewLine = "\r\n", AutoFlush = true };

        var messages = new List<string>();
        var logins = 0;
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
                logins++;
                await writer.WriteLineAsync(loginAnswer);
            }
            else if (messages.Count == limit && answerAtLimit is not null
                && line.StartsWith("MAIL FROM:", StringComparison.OrdinalIgnoreCase))
            {
                await writer.WriteLineAsync(answerAtLimit);
                if (answerAtLimit.StartsWith("421", StringComparison.Ordinal))
                    break;
            }
            else if (line.StartsWith("RCPT TO:", StringComparison.OrdinalIgnoreCase))
            {
                await writer.WriteLineAsync(recipientAnswer(line));
            }
            else if (line == "DATA")
            {
                var message = new StringBuilder();
                await writer.WriteLineAsync("354 Go on");
                while (await reader.ReadLineAsync(ct) is string content && content != ".")
                    message.Append(content).Append("\r\n");
                messages.Add(message.ToString());
                await writer.WriteLineAsync("250 OK");
                if (messages.Count == limit && answerAtLimit is null)
                    break;
            }
            else
            {
                await writer.WriteLineAsync("250 OK");
            }
        }

        return new Connection(logins, messages);
    }

    /// <summary>What one connection was used for.</summary>
    private sealed record Connection(int Logins, List<string> Messages);
}
