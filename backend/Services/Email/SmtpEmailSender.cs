using MailKit;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Options;
using MimeKit;

namespace backend.Services;

/// <summary>
/// Sends through the SMTP server in <see cref="SmtpOptions"/>. One connection per email, or per batch of them.
/// </summary>
public sealed class SmtpEmailSender(IOptions<SmtpOptions> options) : IEmailSender
{
    /// <summary>How long connecting, or any one exchange with the server, may take before the send fails.</summary>
    private const int TimeoutMilliseconds = 30_000;

    /// <summary>How long the server gets to answer the goodbye. By then the emails are out.</summary>
    private static readonly TimeSpan DisconnectLimit = TimeSpan.FromSeconds(5);

    public bool IsEnabled => true;

    public async Task SendAsync(EmailMessage email, CancellationToken ct = default)
    {
        await using var batch = StartBatch();
        await batch.SendAsync(email, ct);
    }

    public IEmailBatch StartBatch() => new Batch(options.Value);

    /// <summary>Connects with the first email, and again whenever the server has ended the connection.</summary>
    private sealed class Batch(SmtpOptions smtp) : IEmailBatch
    {
        private SmtpClient? _client;

        public async Task SendAsync(EmailMessage email, CancellationToken ct = default)
        {
            if (_client is not null && await IsOpenAsync(_client, ct))
            {
                try
                {
                    await SendOverAsync(_client, email, ct);
                    return;
                }
                catch (SmtpCommandException refusal) when (EmailFailures.Of(refusal) == EmailFailure.Temporary)
                {
                    // Servers limit how many emails they take over one connection, and answer that it may work later. The
                    // email was not accepted, so sending it over a new connection can't make it two.
                }
            }

            await DisposeAsync();
            _client = await ConnectAsync(ct);
            await SendOverAsync(_client, email, ct);
        }

        public async ValueTask DisposeAsync()
        {
            if (_client is null)
                return;

            using var client = _client;
            _client = null;
            try
            {
                using var limit = new CancellationTokenSource(DisconnectLimit);
                await client.DisconnectAsync(quit: true, limit.Token);
            }
            catch (Exception)
            {
                // Whether the emails were accepted is known by now, so a goodbye that fails changes nothing.
            }
        }

        /// <summary>Asks the server, because a connection that it ended still looks open from here.</summary>
        private static async Task<bool> IsOpenAsync(SmtpClient client, CancellationToken ct)
        {
            if (!client.IsConnected)
                return false;

            try
            {
                await client.NoOpAsync(ct);
                return true;
            }
            catch (Exception) when (!ct.IsCancellationRequested)
            {
                return false;
            }
        }

        private async Task<SmtpClient> ConnectAsync(CancellationToken ct)
        {
            // Checked at startup whenever a host is set, and this sender is only used then.
            var host = smtp.Host ?? throw new InvalidOperationException("Smtp:Host is not set.");
            var client = new SmtpClient { Timeout = TimeoutMilliseconds };
            try
            {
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

                return client;
            }
            catch
            {
                client.Dispose();
                throw;
            }
        }

        private async Task SendOverAsync(SmtpClient client, EmailMessage email, CancellationToken ct)
        {
            // Checked at startup, like the host.
            var from = smtp.From ?? throw new InvalidOperationException("Smtp:From is not set.");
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
        }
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
