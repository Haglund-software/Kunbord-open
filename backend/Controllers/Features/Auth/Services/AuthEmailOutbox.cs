using System.Net.Sockets;
using System.Threading.Channels;
using MailKit.Net.Smtp;

namespace backend.Features;

/// <summary>
/// Account emails wait here for <see cref="AuthEmailDelivery"/>, so a request never waits on the mail server. That
/// also keeps "forgot password" from telling who has an account: it answers as fast whether or not it sends an email.
/// The queue lives in memory, so emails still waiting when the backend stops are lost; people can ask again.
/// </summary>
/// <param name="capacity">Emails that may wait at once. Beyond it new ones are dropped, so a flood cannot use up
/// memory.</param>
public sealed class AuthEmailOutbox(IAuthEmailSender sender, ILogger<AuthEmailOutbox> logger, int capacity = 1_000)
{
    private readonly Channel<AuthEmail> _queue = Channel.CreateBounded<AuthEmail>(
        new BoundedChannelOptions(capacity) { SingleReader = true, FullMode = BoundedChannelFullMode.Wait });

    /// <summary>False when no email can be sent; the frontend then hides what needs it.</summary>
    public bool IsEnabled => sender.IsEnabled;

    internal ChannelReader<AuthEmail> Reader => _queue.Reader;

    /// <summary>Queues the email for sending. Does nothing when email is off.</summary>
    public void Enqueue(AuthEmail email)
    {
        if (!IsEnabled)
            return;

        if (!_queue.Writer.TryWrite(email))
            logger.LogWarning("The email queue is full; \"{Subject}\" for user {UserId} was dropped", email.Subject, email.UserId);
    }
}

/// <summary>
/// Sends the queued account emails one at a time, in order. A failure that may pass (the connection, a timeout, a
/// temporary answer from the server) is tried again twice; anything else is logged and the email dropped.
/// </summary>
public sealed class AuthEmailDelivery(
    AuthEmailOutbox outbox,
    IAuthEmailSender sender,
    ILogger<AuthEmailDelivery> logger) : BackgroundService
{
    /// <summary>The waits before the second and the third attempt.</summary>
    internal IReadOnlyList<TimeSpan> RetryDelays { get; init; } = [TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(30)];

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var email in outbox.Reader.ReadAllAsync(stoppingToken))
            await DeliverAsync(email, stoppingToken);
    }

    /// <summary>Never throws, except when <paramref name="ct"/> is cancelled: the delivery loop must keep running.</summary>
    internal async Task DeliverAsync(AuthEmail email, CancellationToken ct)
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
                if (attempt >= RetryDelays.Count || !IsTransient(exception))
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

    /// <summary>
    /// Failures worth another attempt: the connection broke or timed out, or the server says to try later. From SMTP
    /// that is a 4xx answer: a 5xx answer, a refused password or a bad address fails the same way every time. From an
    /// HTTP API it is 429, 5xx, or 409 while an earlier attempt with the same idempotency key is still running.
    /// </summary>
    internal static bool IsTransient(Exception exception) => exception switch
    {
        SmtpCommandException command => (int)command.StatusCode < 500,
        // No status: the request never got an answer.
        HttpRequestException http => (int?)http.StatusCode is null or 409 or 429 or >= 500,
        SmtpProtocolException or IOException or SocketException or TimeoutException or OperationCanceledException => true,
        _ => false,
    };
}
