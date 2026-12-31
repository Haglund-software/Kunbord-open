using System.Threading.Channels;

namespace backend.Services;

/// <summary>
/// Emails about an account wait here for <see cref="EmailDelivery"/>, so a request never waits on the mail server. That
/// also keeps "forgot password" from telling who has an account: it answers as fast whether or not it sends an email.
/// The queue lives in memory, so emails still waiting when the backend stops are lost. Only use it for an email that people
/// can ask for again, such as one with a link. Any other goes through <see cref="PendingEmails"/>.
/// </summary>
/// <param name="capacity">Emails that may wait at once. Beyond it new ones are dropped, so a flood cannot use up
/// memory.</param>
public sealed class EmailOutbox(IEmailSender sender, ILogger<EmailOutbox> logger, int capacity = 1_000)
{
    private readonly Channel<EmailMessage> _queue = Channel.CreateBounded<EmailMessage>(
        new BoundedChannelOptions(capacity) { SingleReader = true, FullMode = BoundedChannelFullMode.Wait });

    /// <summary>False when no email can be sent; the frontend then hides what needs it.</summary>
    public bool IsEnabled => sender.IsEnabled;

    internal ChannelReader<EmailMessage> Reader => _queue.Reader;

    /// <summary>Queues the email for sending. Does nothing when email is off.</summary>
    public void Enqueue(EmailMessage email)
    {
        if (!IsEnabled)
            return;

        if (!_queue.Writer.TryWrite(email))
            logger.LogWarning("The email queue is full; \"{Subject}\" for user {UserId} was dropped", email.Subject, email.UserId);
    }
}

/// <summary>
/// Sends the queued emails one at a time, in order. A failure that may pass (<see cref="EmailFailure.Temporary"/>) is
/// tried again twice; anything else is logged and the email dropped.
/// </summary>
public sealed class EmailDelivery(
    EmailOutbox outbox,
    IEmailSender sender,
    ILogger<EmailDelivery> logger) : BackgroundService
{
    /// <summary>The waits before the second and the third attempt.</summary>
    internal IReadOnlyList<TimeSpan> RetryDelays { get; init; } = [TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(30)];

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var email in outbox.Reader.ReadAllAsync(stoppingToken))
            await DeliverAsync(email, stoppingToken);
    }

    /// <summary>Never throws, except when <paramref name="ct"/> is cancelled: the delivery loop must keep running.</summary>
    internal async Task DeliverAsync(EmailMessage email, CancellationToken ct)
    {
        for (var attempt = 0; ; attempt++)
        {
            try
            {
                await sender.SendAsync(email, ct);
                return;
            }
            catch (Exception exception) when (!ct.IsCancellationRequested)
            {
                if (attempt >= RetryDelays.Count || EmailFailures.Of(exception) != EmailFailure.Temporary)
                {
                    logger.LogError(exception, "Could not send \"{Subject}\" for user {UserId}; it was dropped", email.Subject, email.UserId);
                    return;
                }

                logger.LogWarning(
                    exception,
                    "Sending \"{Subject}\" for user {UserId} failed; trying again in {Delay}",
                    email.Subject, email.UserId, RetryDelays[attempt]);
                await Task.Delay(RetryDelays[attempt], ct);
            }
        }
    }
}
