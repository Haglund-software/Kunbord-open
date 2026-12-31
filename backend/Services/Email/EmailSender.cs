using System.Security.Cryptography;
using System.Text;

namespace backend.Services;

/// <summary>
/// An account or notification email to one person, as <see cref="EmailLayout.Write"/> makes it. The HTML shows
/// <see cref="EmailLogo"/>, which every sender has to attach.
/// <para>
/// <see cref="PendingEmails"/> stores it as JSON, and an update has to send what the version before it stored. So never
/// rename or remove a property, or change its type: a stored email would silently lose that part. A new one must be
/// optional.
/// </para>
/// </summary>
/// <param name="UserId">The account it is for; logged instead of the address when sending fails.</param>
/// <param name="Link">Where the button goes, if it has one. Also in the text and the HTML.</param>
/// <param name="Occasion">
/// Tells apart two emails with the same text, which would otherwise count as one email sent twice. The same for every
/// attempt at one email. Null when the text itself is never the same twice, as with a token in the link.
/// </param>
public sealed record EmailMessage(
    Guid UserId, string To, string Subject, string Text, string Html, string? Link, string? Occasion = null)
{
    /// <summary>
    /// Marks the email as sent by a program, so that out-of-office replies don't come back to the sender. The second one
    /// is what Exchange and Microsoft 365 look at; it leaves out delivery failures, which should come back.
    /// </summary>
    public static IReadOnlyDictionary<string, string> Headers { get; } = new Dictionary<string, string>
    {
        ["Auto-Submitted"] = "auto-generated",
        ["X-Auto-Response-Suppress"] = "OOF, AutoReply",
    };

    /// <summary>
    /// The same for every attempt at one email, so that Resend, and mailboxes that compare message ids, don't deliver a
    /// retry after a lost answer as a second email. Another email differs at least in the token inside its link, or in
    /// its <see cref="Occasion"/>. A hash, so it gives away neither the recipient nor the content.
    /// </summary>
    public string Id => Convert.ToHexStringLower(SHA256.HashData(
        Encoding.UTF8.GetBytes($"{To}\n{Subject}\n{Text}\n{Html}\n{Occasion}")));
}

/// <summary>
/// Delivers every email Kunbord sends. Endpoints do not call it: they leave emails in <see cref="EmailOutbox"/> or
/// <see cref="PendingEmails"/>, which are sent in the background. The notification email job calls it directly, because it
/// has to know whether an email was sent. What a failure means is in <see cref="EmailFailures"/>.
/// </summary>
public interface IEmailSender
{
    /// <summary>False when no email can be sent; the frontend then hides what needs it.</summary>
    bool IsEnabled { get; }

    Task SendAsync(EmailMessage email, CancellationToken ct = default);

    /// <summary>
    /// For many emails in a row. SMTP then connects and signs in once instead of for every email; a sender that keeps no
    /// connection sends each one as usual.
    /// </summary>
    IEmailBatch StartBatch() => new SeparateEmails(this);
}

/// <summary>Emails sent one after another, from <see cref="IEmailSender.StartBatch"/>. One that fails doesn't end it.</summary>
public interface IEmailBatch : IAsyncDisposable
{
    Task SendAsync(EmailMessage email, CancellationToken ct = default);
}

/// <summary>The batch of a sender that has nothing to keep between two emails.</summary>
internal sealed class SeparateEmails(IEmailSender sender) : IEmailBatch
{
    public Task SendAsync(EmailMessage email, CancellationToken ct = default) => sender.SendAsync(email, ct);

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}

/// <summary>Development without an email provider: writes each email's link to the console log instead of sending it.</summary>
public sealed class LogEmailSender(ILogger<LogEmailSender> logger) : IEmailSender
{
    public bool IsEnabled => true;

    public Task SendAsync(EmailMessage email, CancellationToken ct = default)
    {
        logger.LogInformation(
            "No email provider configured. Email \"{Subject}\" to {To} not sent; its link: {Link}", email.Subject, email.To, email.Link ?? "none");
        return Task.CompletedTask;
    }
}

/// <summary>No email provider outside Development: nothing is sent, and <see cref="IsEnabled"/> tells the frontend so.</summary>
public sealed class DisabledEmailSender : IEmailSender
{
    public bool IsEnabled => false;

    public Task SendAsync(EmailMessage email, CancellationToken ct = default) => Task.CompletedTask;
}
