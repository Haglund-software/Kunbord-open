using MailKit;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Options;
using MimeKit;

namespace backend.Services;

/// <summary>Sends through the SMTP server in <see cref="SmtpOptions"/>, one connection per email.</summary>
public sealed class SmtpEmailSender(IOptions<SmtpOptions> options) : IEmailSender
{
    /// <summary>How long connecting, or any one exchange with the server, may take before the send fails.</summary>
    private const int TimeoutMilliseconds = 30_000;

    public bool IsEnabled => true;

    public async Task SendAsync(EmailMessage email, CancellationToken ct = default)
    {
        var smtp = options.Value;
        // Both are checked at startup whenever a host is set, and this sender is only used then.
        var host = smtp.Host ?? throw new InvalidOperationException("Smtp:Host is not set.");
        var from = smtp.From ?? throw new InvalidOperationException("Smtp:From is not set.");

        using var client = new SmtpClient { Timeout = TimeoutMilliseconds };
        await client.ConnectAsync(host, smtp.Port, ToSocketOptions(smtp.Security), ct);
        if (!string.IsNullOrEmpty(smtp.Username))
        {
            // Auto carries on unencrypted when the server offers no STARTTLS, which someone in between can arrange.
            // The password then stays here, unless the settings say the connection is meant to be unencrypted.
            if (!client.IsSecure && smtp.Security != SmtpSecurity.None)
                throw new InvalidOperationException(
                    "The SMTP server offered no encryption, so the password was not sent. Set Smtp:Security to None to allow that.");
            await client.AuthenticateAsync(smtp.Username, smtp.Password ?? string.Empty, ct);
        }

        try
        {
            await client.SendAsync(new SendRequest(ToMessage(email, from)), ct);
        }
        catch (SmtpCommandException refusal)
        {
            // Only the codes, never the server's text: it often repeats the recipient's address, which must not be logged.
            throw new SmtpCommandException(
                refusal.ErrorCode,
                refusal.StatusCode,
                $"The SMTP server answered {(int)refusal.StatusCode} ({refusal.ErrorCode}). Its log shows the details.");
        }

        await client.DisconnectAsync(quit: true, ct);
    }

    private static MimeMessage ToMessage(EmailMessage email, string from)
    {
        var sender = MailboxAddress.Parse(from);
        var body = new BodyBuilder { TextBody = email.Text, HtmlBody = email.Html };
        body.LinkedResources.Add(EmailLogo.FileName, EmailLogo.Png).ContentId = EmailLogo.ContentId;

        var message = new MimeMessage
        {
            Subject = email.Subject,
            Body = body.ToMessageBody(),
            // MimeKit would make up another one for every attempt, with this machine's name in it.
            MessageId = $"{email.Id}@{sender.GetAddress(idnEncode: true).Split('@')[^1]}",
        };
        message.From.Add(sender);
        message.To.Add(MailboxAddress.Parse(email.To));
        foreach (var (name, value) in EmailMessage.Headers)
            message.Headers.Add(name, value);
        return message;
    }

    private static SecureSocketOptions ToSocketOptions(SmtpSecurity security) => security switch
    {
        SmtpSecurity.StartTls => SecureSocketOptions.StartTls,
        SmtpSecurity.SslOnConnect => SecureSocketOptions.SslOnConnect,
        SmtpSecurity.None => SecureSocketOptions.None,
        _ => SecureSocketOptions.Auto,
    };
}
