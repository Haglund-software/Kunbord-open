using System.Text.Json;
using backend.Data;
using backend.Models;
using backend.Startup;
using Microsoft.EntityFrameworkCore;

namespace backend.Services;

/// <summary>
/// Where an email goes that nobody can ask for again, such as the notice about a new password. Unlike
/// <see cref="EmailOutbox"/> it is stored in the database, with the change it is about, until it is sent.
/// </summary>
public sealed class PendingEmails(ICryptoService crypto)
{
    private readonly SemaphoreSlim _added = new(0);

    /// <summary>
    /// Adds the email to <paramref name="context"/>. Save it in the transaction that makes the change, and call
    /// <see cref="SendSoon"/> after the commit.
    /// </summary>
    /// <param name="user">The account the email is about.</param>
    public void Add(DataContext context, User user, EmailMessage email)
    {
        var now = DateTime.UtcNow;
        context.PendingEmails.Add(new PendingEmail
        {
            UserId = user.Id,
            Content = crypto.Encrypt(JsonSerializer.Serialize(email), user.DataKey),
            CreatedAt = now,
            NextAttemptAt = now,
        });
    }

    /// <summary>Wakes <see cref="PendingEmailDelivery"/>.</summary>
    public void SendSoon() => _added.Release();

    /// <summary>Returns after <paramref name="longest"/>, or earlier when <see cref="SendSoon"/> is called.</summary>
    internal Task WaitAsync(TimeSpan longest, CancellationToken ct) => _added.WaitAsync(longest, ct);

    internal EmailMessage Read(string content, byte[] dataKey) =>
        JsonSerializer.Deserialize<EmailMessage>(crypto.Decrypt(content, dataKey))
        ?? throw new JsonException("The stored email is empty.");
}

/// <summary>
/// Sends the <see cref="PendingEmails"/>: what is left when the backend starts, and new ones right away. One that fails is
/// tried again after a wait that grows (<see cref="EmailFailures.WaitAfter"/>), whatever the failure was, because a wrong
/// setting can be corrected. In between the service sleeps, so a serverless database can suspend, and looks once an hour for
/// emails from a backend that stopped before it sent them.
/// </summary>
public sealed class PendingEmailDelivery(
    PendingEmails pending,
    IEmailSender sender,
    IServiceScopeFactory scopeFactory,
    StartupReadiness readiness,
    ILogger<PendingEmailDelivery> logger) : BackgroundService
{
    /// <summary>After this long the news is too old to be of use, and the email is given up.</summary>
    internal static readonly TimeSpan GiveUpAfter = TimeSpan.FromDays(7);

    /// <summary>The wait after the first failure.</summary>
    private static readonly TimeSpan FirstWait = TimeSpan.FromSeconds(30);

    /// <summary>The wait when the database doesn't answer.</summary>
    private static readonly TimeSpan DatabaseRetryDelay = TimeSpan.FromMinutes(1);

    /// <summary>An attempt is given up after this long.</summary>
    private static readonly TimeSpan AttemptLimit = TimeSpan.FromMinutes(2);

    /// <summary>Longer than an attempt can take, so that no other backend sends the same email meanwhile.</summary>
    private static readonly TimeSpan ClaimFor = TimeSpan.FromMinutes(5);

    /// <summary>
    /// The service looks again at least this often. Only the backend that saved an email is woken for it, so when that one
    /// stops before sending it, the others have to find it themselves.
    /// </summary>
    internal TimeSpan LongestSleep { get; init; } = TimeSpan.FromHours(1);

    /// <summary>Ends only when the backend stops. An exception from here would shut the whole backend down.</summary>
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Its emails wait for a backend that can send them.
        if (!sender.IsEnabled)
            return;

        // Until then the database may not answer, or this replica may lack the master key.
        await readiness.WaitUntilReadyAsync(stoppingToken);

        // Everything at first, also what still had to wait: a setting that was wrong may be the reason for the restart.
        var everything = true;
        while (true)
        {
            TimeSpan wait;
            try
            {
                wait = await SendDueAsync(everything, stoppingToken);
                everything = false;
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning(ex, "Could not go through the pending emails; trying again in {Delay}", DatabaseRetryDelay);
                wait = DatabaseRetryDelay;
            }

            await pending.WaitAsync(wait, stoppingToken);
        }
    }

    /// <summary>Tries every email that is due once, oldest first.</summary>
    /// <param name="everything">Also those whose next attempt is later.</param>
    /// <returns>How long until the next one is due, and never more than <see cref="LongestSleep"/>.</returns>
    internal async Task<TimeSpan> SendDueAsync(bool everything, CancellationToken ct)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();

        var oldest = DateTime.UtcNow - GiveUpAfter;
        var givenUp = await context.PendingEmails.Where(e => e.CreatedAt < oldest).ExecuteDeleteAsync(ct);
        if (givenUp > 0)
            logger.LogError("Gave up {Count} email(s) that could not be sent for {Days} days", givenUp, GiveUpAfter.Days);

        var ids = await Due(context, everything).OrderBy(e => e.CreatedAt).Select(e => e.Id).ToListAsync(ct);
        foreach (var id in ids)
            await SendAsync(context, id, everything, ct);

        if (await context.PendingEmails.MinAsync(e => (DateTime?)e.NextAttemptAt, ct) is not DateTime next)
            return LongestSleep;

        // Never at once: an email that is due now is with another backend.
        var wait = next - DateTime.UtcNow;
        if (wait < FirstWait)
            wait = FirstWait;
        return wait < LongestSleep ? wait : LongestSleep;
    }

    private static IQueryable<PendingEmail> Due(DataContext context, bool everything)
    {
        var now = DateTime.UtcNow;
        return context.PendingEmails.Where(e =>
            (everything || e.NextAttemptAt <= now) && (e.ClaimedUntil == null || e.ClaimedUntil < now));
    }

    /// <summary>
    /// Makes one attempt, and deletes the email once it is sent. Does nothing when another backend has it, or the account is
    /// gone. Holds no lock while it sends, or a slow mail server would keep the account from being deleted.
    /// </summary>
    private async Task SendAsync(DataContext context, Guid id, bool everything, CancellationToken ct)
    {
        var claimedUntil = DateTime.UtcNow + ClaimFor;
        var claimed = await Due(context, everything)
            .Where(e => e.Id == id)
            .ExecuteUpdateAsync(s => s.SetProperty(e => e.ClaimedUntil, claimedUntil), ct);
        if (claimed == 0)
            return;

        var row = context.PendingEmails.Where(e => e.Id == id);
        var stored = await row
            .Join(context.Users, e => e.UserId, u => u.Id, (e, u) => new { e.UserId, e.Content, e.FailedAttempts, u.DataKey })
            .SingleOrDefaultAsync(ct);
        if (stored is null)
            return;

        // What happened to the email is saved in every case, also when the backend is stopping.
        try
        {
            using var limit = CancellationTokenSource.CreateLinkedTokenSource(ct);
            limit.CancelAfter(AttemptLimit);
            await sender.SendAsync(pending.Read(stored.Content, stored.DataKey), limit.Token);
        }
        catch (Exception) when (ct.IsCancellationRequested)
        {
            await row.ExecuteUpdateAsync(s => s.SetProperty(e => e.ClaimedUntil, (DateTime?)null), CancellationToken.None);
            throw;
        }
        catch (Exception ex)
        {
            var failures = (short)(stored.FailedAttempts + 1);
            var wait = EmailFailures.WaitAfter(EmailFailures.Of(ex), failures, FirstWait);
            logger.LogWarning(
                ex,
                "Sending a pending email for user {UserId} failed {Count} time(s); trying again in {Delay}",
                stored.UserId, failures, wait);

            var next = DateTime.UtcNow + wait;
            await row.ExecuteUpdateAsync(
                s => s
                    .SetProperty(e => e.FailedAttempts, failures)
                    .SetProperty(e => e.NextAttemptAt, next)
                    .SetProperty(e => e.ClaimedUntil, (DateTime?)null),
                CancellationToken.None);
            return;
        }

        await row.ExecuteDeleteAsync(CancellationToken.None);
    }
}
