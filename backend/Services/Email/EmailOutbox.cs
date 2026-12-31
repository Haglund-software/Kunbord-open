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
/// Sends the queued emails one at a time, in order. After a failure that may pass (<see cref="EmailFailure.Temporary"/>) the
/// email is tried again for some minutes (<see cref="RetryDelays"/>), and the emails behind it go out meanwhile: the reason
/// can be the recipient's server, which tells strangers to come back later. Anything else is logged and the email dropped.
/// </summary>
public sealed class EmailDelivery(
    EmailOutbox outbox,
    IEmailSender sender,
    ILogger<EmailDelivery> logger) : BackgroundService
{
    /// <summary>
    /// Emails that may wait for another attempt at once. Beyond it the rest stay in the queue, whose capacity then limits
    /// the memory they use. High enough that a few visitors can't reach it and so hold up everyone's emails: servers also
    /// say "try later" about a domain that doesn't exist, and anyone can sign up with one of those.
    /// </summary>
    internal const int MaxWaiting = 1_000;

    /// <summary>
    /// The waits before the second attempt and each one after it. Together long enough for a mail server that restarts or is
    /// down for some minutes, because nobody is told that their email was dropped.
    /// </summary>
    internal IReadOnlyList<TimeSpan> RetryDelays { get; init; } =
    [
        TimeSpan.FromSeconds(5),
        TimeSpan.FromSeconds(30),
        TimeSpan.FromMinutes(2),
        TimeSpan.FromMinutes(10),
    ];

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // With the number of attempts made, by when the next one is due (Environment.TickCount64).
        var waiting = new PriorityQueue<(EmailMessage Email, int Attempts), long>();
        while (true)
        {
            var (email, attempts) = await NextAsync(waiting, stoppingToken);
            if (await TryAsync(email, attempts, stoppingToken) is TimeSpan delay)
                waiting.Enqueue((email, attempts + 1), Environment.TickCount64 + (long)delay.TotalMilliseconds);
        }
    }

    /// <summary>The waiting email that is due, or else the next in the queue. Waits until there is one.</summary>
    private async Task<(EmailMessage Email, int Attempts)> NextAsync(
        PriorityQueue<(EmailMessage Email, int Attempts), long> waiting, CancellationToken ct)
    {
        while (true)
        {
            var untilDue = Timeout.InfiniteTimeSpan;
            if (waiting.TryPeek(out _, out var due))
            {
                var left = due - Environment.TickCount64;
                if (left <= 0)
                    return waiting.Dequeue();
                untilDue = TimeSpan.FromMilliseconds(left);
            }

            if (waiting.Count >= MaxWaiting)
            {
                await Task.Delay(untilDue, ct);
                continue;
            }

            if (outbox.Reader.TryRead(out var email))
                return (email, 0);

            using var limit = CancellationTokenSource.CreateLinkedTokenSource(ct);
            limit.CancelAfter(untilDue);
            try
            {
                await outbox.Reader.WaitToReadAsync(limit.Token);
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                // Nothing new before the next one is due.
            }
        }
    }

    /// <summary>
    /// Makes one attempt. Never throws, except when <paramref name="ct"/> is cancelled: the delivery loop must keep running.
    /// </summary>
    /// <param name="attempts">How many were made before.</param>
    /// <returns>The wait before the next attempt; null when the email is sent or dropped.</returns>
    internal async Task<TimeSpan?> TryAsync(EmailMessage email, int attempts, CancellationToken ct)
    {
        try
        {
            await sender.SendAsync(email, ct);
            return null;
        }
        catch (Exception exception) when (!ct.IsCancellationRequested)
        {
            if (attempts >= RetryDelays.Count || EmailFailures.Of(exception) != EmailFailure.Temporary)
            {
                logger.LogError(exception, "Could not send \"{Subject}\" for user {UserId}; it was dropped", email.Subject, email.UserId);
                return null;
            }

            logger.LogWarning(
                exception,
                "Sending \"{Subject}\" for user {UserId} failed; trying again in {Delay}",
                email.Subject, email.UserId, RetryDelays[attempts]);
            return RetryDelays[attempts];
        }
    }
}
