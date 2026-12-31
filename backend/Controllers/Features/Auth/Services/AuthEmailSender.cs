using MailKit;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Options;
using MimeKit;

namespace backend.Features;

/// <summary>An account or notification email: one recipient, a plain-text body and the link it carries.</summary>
/// <param name="UserId">The account it is for; logged instead of the address when sending fails.</param>
/// <param name="Occasion">
/// Tells apart two emails with the same text, which Resend would otherwise take for one email sent twice. The same for
/// every attempt at one email. Null when the text itself is never the same twice, as with a token in the link.
/// </param>
public sealed record AuthEmail(
    Guid UserId, string To, string Subject, string Body, string Link, string? Occasion = null);

/// <summary>
/// Delivers account emails (confirmation, password reset, email change) and notification emails. Endpoints do not call
/// it: they queue emails in <see cref="AuthEmailOutbox"/>, and <see cref="AuthEmailDelivery"/> calls it in the background.
/// <see cref="NotificationEmailJob"/> calls it directly, because it has to know whether an email was sent.
/// </summary>
public interface IAuthEmailSender
{
    /// <summary>False when no email can be sent; the frontend then hides what needs it.</summary>
    bool IsEnabled { get; }

    Task SendAsync(AuthEmail email, CancellationToken ct = default);
}

/// <summary>Sends through the SMTP server in <see cref="SmtpOptions"/>, one connection per email.</summary>
public sealed class SmtpAuthEmailSender(IOptions<SmtpOptions> options) : IAuthEmailSender
{
    /// <summary>How long connecting, or any one exchange with the server, may take before the send fails.</summary>
    private const int TimeoutMilliseconds = 30_000;

    public bool IsEnabled => true;

    public async Task SendAsync(AuthEmail email, CancellationToken ct = default)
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

    private static MimeMessage ToMessage(AuthEmail email, string from)
    {
        var message = new MimeMessage();
        message.From.Add(MailboxAddress.Parse(from));
        message.To.Add(MailboxAddress.Parse(email.To));
        message.Subject = email.Subject;
        message.Body = new TextPart("plain") { Text = email.Body };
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

/// <summary>Development without an email provider: writes each email's link to the console log instead of sending it.</summary>
public sealed class LogAuthEmailSender(ILogger<LogAuthEmailSender> logger) : IAuthEmailSender
{
    public bool IsEnabled => true;

    public Task SendAsync(AuthEmail email, CancellationToken ct = default)
    {
        logger.LogInformation(
            "No email provider configured. Email \"{Subject}\" to {To} not sent; its link: {Link}", email.Subject, email.To, email.Link);
        return Task.CompletedTask;
    }
}

/// <summary>No email provider outside Development: nothing is sent, and <see cref="IsEnabled"/> tells the frontend so.</summary>
public sealed class DisabledAuthEmailSender : IAuthEmailSender
{
    public bool IsEnabled => false;

    public Task SendAsync(AuthEmail email, CancellationToken ct = default) => Task.CompletedTask;
}
