using System.Net;
using System.Net.Sockets;
using backend.Features;
using MailKit.Net.Smtp;
using Microsoft.Extensions.Options;
using Xunit;

namespace backend.Tests.Util;

/// <summary>What is left of a mail server's refusal, against a server on this machine that refuses every recipient.</summary>
public class SmtpAuthEmailSenderTests
{
    [Fact]
    public async Task ARefusal_KeepsTheCodes_ButNotTheServersText_WhichRepeatsTheAddress()
    {
        var ct = TestContext.Current.CancellationToken;
        const string address = "person@example.com";
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var server = RefuseRecipientAsync(listener, ct);
        var sender = new SmtpAuthEmailSender(Options.Create(new SmtpOptions
        {
            Host = IPAddress.Loopback.ToString(),
            Port = ((IPEndPoint)listener.LocalEndpoint).Port,
            From = "kunbord@example.com",
            Security = SmtpSecurity.None,
        }));

        var refusal = await Assert.ThrowsAsync<SmtpCommandException>(
            () => sender.SendAsync(new AuthEmail(Guid.NewGuid(), address, "Subject", "Body", "https://x/"), ct));

        // The server did name the address, so the exception could have.
        Assert.Contains(address, await server);
        Assert.Equal(SmtpErrorCode.RecipientNotAccepted, refusal.ErrorCode);
        Assert.Equal(SmtpStatusCode.MailboxUnavailable, refusal.StatusCode);
        Assert.Contains("550", refusal.Message);
        // ToString is what a logger writes, with any inner exception.
        Assert.DoesNotContain(address, refusal.ToString());
    }

    /// <summary>Accepts one connection and refuses the recipient. Returns the refusal once the client hangs up.</summary>
    private static async Task<string> RefuseRecipientAsync(TcpListener listener, CancellationToken ct)
    {
        using var client = await listener.AcceptTcpClientAsync(ct);
        await using var stream = client.GetStream();
        using var reader = new StreamReader(stream);
        await using var writer = new StreamWriter(stream) { NewLine = "\r\n", AutoFlush = true };

        var refusal = string.Empty;
        await writer.WriteLineAsync("220 localhost");
        while (await reader.ReadLineAsync(ct) is string line)
        {
            if (line.StartsWith("RCPT TO:", StringComparison.OrdinalIgnoreCase))
            {
                refusal = $"550 5.1.1 {line["RCPT TO:".Length..]}: Recipient address rejected";
                await writer.WriteLineAsync(refusal);
            }
            else
            {
                await writer.WriteLineAsync("250 OK");
            }
        }

        return refusal;
    }
}
