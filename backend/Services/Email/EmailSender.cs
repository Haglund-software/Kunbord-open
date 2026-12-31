namespace backend.Services;

/// <summary>An account or notification email: one recipient, a plain-text body and the link it carries.</summary>
/// <param name="UserId">The account it is for; logged instead of the address when sending fails.</param>
/// <param name="Occasion">
/// Tells apart two emails with the same text, which Resend would otherwise take for one email sent twice. The same for
/// every attempt at one email. Null when the text itself is never the same twice, as with a token in the link.
/// </param>
public sealed record EmailMessage(
    Guid UserId, string To, string Subject, string Body, string Link, string? Occasion = null);

/// <summary>
/// Delivers every email Kunbord sends. Endpoints do not call it: they queue emails in <see cref="EmailOutbox"/>, and
/// <see cref="EmailDelivery"/> calls it in the background. The notification email job calls it directly, because it has
/// to know whether an email was sent. What a failure means is in <see cref="EmailFailures"/>.
/// </summary>
public interface IEmailSender
{
    /// <summary>False when no email can be sent; the frontend then hides what needs it.</summary>
    bool IsEnabled { get; }

    Task SendAsync(EmailMessage email, CancellationToken ct = default);
}

/// <summary>Development without an email provider: writes each email's link to the console log instead of sending it.</summary>
public sealed class LogEmailSender(ILogger<LogEmailSender> logger) : IEmailSender
{
    public bool IsEnabled => true;

    public Task SendAsync(EmailMessage email, CancellationToken ct = default)
    {
        logger.LogInformation(
            "No email provider configured. Email \"{Subject}\" to {To} not sent; its link: {Link}", email.Subject, email.To, email.Link);
        return Task.CompletedTask;
    }
}

/// <summary>No email provider outside Development: nothing is sent, and <see cref="IsEnabled"/> tells the frontend so.</summary>
public sealed class DisabledEmailSender : IEmailSender
{
    public bool IsEnabled => false;

    public Task SendAsync(EmailMessage email, CancellationToken ct = default) => Task.CompletedTask;
}
