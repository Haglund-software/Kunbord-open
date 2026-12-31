using System.Diagnostics;
using System.Globalization;
using backend.Data;
using backend.Jobs;
using backend.Models;
using backend.Services;
using Microsoft.EntityFrameworkCore;

namespace backend.Features;

/// <summary>
/// Emails people about notifications they haven't read, as often as they chose per workspace
/// (<see cref="WorkspaceAccess.EmailInterval"/>). A timed job in <see cref="backend.Startup.JobSetup"/>. Someone with
/// several workspaces due at once gets one email about all of them.
/// <para>
/// <see cref="WorkspaceAccess.LastNotificationEmailAt"/> only moves once an email is sent, so what could not be sent goes
/// with a later run. That includes an email the server refused: "relay denied" looks like a bad address, but is about the
/// server's settings. An email that keeps failing is tried less and less often, until the person changes their address or
/// the backend restarts. With nothing unread the time stays, and the next notification is emailed as soon as it is old
/// enough.
/// </para>
/// </summary>
public sealed class NotificationEmailJob(
    DataContext context,
    ICryptoService crypto,
    NotificationEmails emails,
    IEmailSender sender,
    NotificationEmailRestart restart,
    ILogger<NotificationEmailJob> logger)
{
    /// <summary>
    /// How long a notification must have been unread before it is emailed, so that someone who is using Kunbord has time to
    /// read or dismiss it.
    /// </summary>
    public static readonly TimeSpan GracePeriod = TimeSpan.FromMinutes(30);

    /// <summary>
    /// An email may come this much early. The runs are only roughly an even time apart, and without it an hourly email that
    /// is due a second after one run would wait for the next.
    /// </summary>
    private static readonly TimeSpan Tolerance = TimeSpan.FromMinutes(5);

    /// <summary>
    /// Nobody gets more than one email in this time, however many workspaces they have: the emails count towards the same
    /// limit at the mail provider as password resets. As long as the shortest <see cref="EmailNotificationInterval"/>.
    /// </summary>
    private static readonly TimeSpan OneEmailPer = TimeSpan.FromHours(1);

    /// <summary>
    /// The wait after each email. It keeps a run below the requests per second a provider such as Resend allows, with room
    /// for the account emails.
    /// </summary>
    private static readonly TimeSpan Pause = TimeSpan.FromMilliseconds(200);

    /// <summary>After this many failures in a row the mail server is taken to be the problem, and the run stops.</summary>
    internal const int MaxFailuresInARow = 3;

    /// <summary>
    /// A run starts no more emails after this long. Before <see cref="TimedJobService.MaxRunTime"/>, which would cancel it
    /// halfway through an email and log it as failed.
    /// </summary>
    internal TimeSpan StopAfter { get; init; } = TimedJobService.MaxRunTime - TimeSpan.FromMinutes(2);

    /// <summary>The wait after an email failed twice. After the first time, the next run tries again.</summary>
    private static readonly TimeSpan FirstWait = TimeSpan.FromHours(1);

    /// <summary>
    /// Sends the emails that are due, as many as there is time for, and returns how many were sent. The next run takes the
    /// rest.
    /// </summary>
    public async Task<int> SendDueAsync(CancellationToken ct)
    {
        var running = Stopwatch.StartNew();
        await EndWaitsAfterRestartAsync(ct);

        // Every email of this run covers the notifications up to this moment, and the next one starts after it.
        var until = DateTime.UtcNow - GracePeriod;
        // In random order, so that a run after one that stopped early starts with other people. In a fixed order, a few whose
        // email always fails could hold up everyone behind them.
        var userIds = await Due(until)
            .Select(due => due.Access.UserId)
            .Distinct()
            .OrderBy(_ => EF.Functions.Random())
            .ToListAsync(ct);

        await using var batch = sender.StartBatch();
        var sent = 0;
        var failuresInARow = 0;
        foreach (var (index, userId) in userIds.Index())
        {
            if (running.Elapsed >= StopAfter)
            {
                logger.LogInformation(
                    "Out of time for more notification emails; {Count} people wait for the next run", userIds.Count - index);
                break;
            }

            // Read again for each person: they may have read or dismissed everything while the others got theirs.
            var due = await Due(until)
                .Where(due => due.Access.UserId == userId)
                .OrderBy(due => due.Access.Workspace.CreatedAt)
                .ThenBy(due => due.Access.WorkspaceId)
                .Select(due => new DueWorkspace(
                    due.Access.WorkspaceId,
                    due.Access.Workspace.Name,
                    due.Access.Workspace.DataKey,
                    due.Access.LastNotificationEmailAt,
                    due.Access.FailedEmails,
                    due.Unread))
                .ToListAsync(ct);
            if (due.Count == 0) continue;

            if (await TrySendAsync(batch, userId, due, ct) is EmailFailure failure)
            {
                await PostponeAsync(userId, due, failure);
                failuresInARow++;
            }
            else
            {
                await MoveClockAsync(userId, due, until);
                sent++;
                failuresInARow = 0;
            }

            if (failuresInARow == MaxFailuresInARow)
                throw new InvalidOperationException(
                    $"Stopped after {MaxFailuresInARow} notification emails in a row could not be sent. "
                    + "They and the remaining ones go with a later run.");

            await Task.Delay(Pause, ct);
        }

        if (sent > 0)
            logger.LogInformation("Sent {Count} notification email(s)", sent);
        return sent;
    }

    /// <summary>
    /// In the first run since the backend started, makes every email that waits for another attempt due: a restart is how a
    /// wrong setting gets corrected. The failures still count, so an address that is bad goes back to its long wait after
    /// one more attempt.
    /// </summary>
    private async Task EndWaitsAfterRestartAsync(CancellationToken ct)
    {
        if (restart.IsHandled)
            return;

        await context.WorkspaceAccesses
            .Where(wa => wa.RetryEmailAt != null)
            .ExecuteUpdateAsync(s => s.SetProperty(wa => wa.RetryEmailAt, (DateTime?)null), ct);
        restart.IsHandled = true;
    }

    /// <summary>
    /// The memberships whose interval has passed, with at least one unread notification to email about, of people who got
    /// no email lately and are not waiting for another attempt. Unconfirmed addresses get none: they may belong to someone
    /// else.
    /// </summary>
    private IQueryable<DueAccess> Due(DateTime until)
    {
        var dueBy = until + Tolerance;
        var lastEmailBy = dueBy - OneEmailPer;
        var retryBy = DateTime.UtcNow + Tolerance;
        return context.WorkspaceAccesses
            .AsNoTracking()
            .Where(wa => wa.EmailInterval != EmailNotificationInterval.Off
                && wa.LastNotificationEmailAt!.Value.AddHours((short)wa.EmailInterval) <= dueBy
                && wa.Workspace.Publicity == WorkspacePublicity.Shared
                && !context.WorkspaceAccesses.Any(other =>
                    other.UserId == wa.UserId
                    && (other.LastNotificationEmailAt > lastEmailBy || other.RetryEmailAt > retryBy))
                && context.Users.Any(u => u.Id == wa.UserId && u.EmailConfirmed))
            .Select(wa => new DueAccess
            {
                Access = wa,
                Unread = context.Notifications.Count(n =>
                    n.OwnerId == wa.UserId
                    && n.ReadAt == null
                    && n.HiddenAt == null
                    && n.CreatedAt > wa.LastNotificationEmailAt
                    && n.CreatedAt <= until
                    && n.Data!.WorkspaceId == wa.WorkspaceId),
            })
            .Where(due => due.Unread > 0);
    }

    /// <summary>Throws when the email can't be written, such as when the address can't be decrypted.</summary>
    private async Task<EmailMessage> WriteAsync(Guid userId, List<DueWorkspace> due, CancellationToken ct)
    {
        var recipient = await context.Users
            .AsNoTracking()
            .Where(u => u.Id == userId && u.EmailConfirmed)
            .Select(u => new
            {
                u.Email,
                u.DataKey,
                Locale = context.UserPreferences
                    .Where(p => p.OwnerId == u.Id)
                    .Select(p => (WorkspaceLocale?)p.Locale)
                    .FirstOrDefault(),
            })
            .FirstOrDefaultAsync(ct);
        if (recipient?.Email is null)
            throw new InvalidOperationException("The account no longer has a confirmed email address.");

        // The same until the clock moves, so Resend recognizes an email it already sent when its answer was lost. That only
        // works while the count is the same too: with another notification by then, the person gets a second email.
        var occasion = string.Join(
            ';', due.Select(w => string.Create(CultureInfo.InvariantCulture, $"{w.WorkspaceId} {w.Since:O}")));

        return emails.NewNotifications(
            UserProfileCrypto.DecryptEmail(recipient.Email, recipient.DataKey, crypto),
            userId,
            [.. due.Select(w => new WorkspaceNotificationCount(ReadName(w), w.Unread))],
            occasion,
            recipient.Locale ?? WorkspaceLocale.En);
    }

    /// <summary>
    /// Null when the name can't be decrypted: damaged data in one workspace must not stop the email about the others.
    /// </summary>
    private string? ReadName(DueWorkspace workspace)
    {
        try
        {
            return crypto.Decrypt(workspace.EncryptedName, workspace.DataKey);
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Could not decrypt the name of workspace {WorkspaceId} for a notification email", workspace.WorkspaceId);
            return null;
        }
    }

    /// <summary>
    /// Writes and sends one person's email. Null when it was sent. What goes wrong with it is logged, and never ends the run.
    /// </summary>
    private async Task<EmailFailure?> TrySendAsync(
        IEmailBatch batch, Guid userId, List<DueWorkspace> due, CancellationToken ct)
    {
        try
        {
            await batch.SendAsync(await WriteAsync(userId, due, ct), ct);
            return null;
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            logger.LogWarning(ex, "Could not send the notification email for user {UserId}", userId);
            return EmailFailures.Of(ex);
        }
    }

    /// <summary>
    /// Not cancelled with the run: the email is out. Leaves a workspace alone where emails were turned off meanwhile, or off
    /// and on again.
    /// </summary>
    private async Task MoveClockAsync(Guid userId, List<DueWorkspace> due, DateTime until)
    {
        var workspaceIds = due.Select(w => w.WorkspaceId).ToList();
        await context.WorkspaceAccesses
            .Where(wa => wa.UserId == userId
                && workspaceIds.Contains(wa.WorkspaceId)
                && wa.LastNotificationEmailAt < until)
            .ExecuteUpdateAsync(s => s.SetProperty(wa => wa.LastNotificationEmailAt, until), CancellationToken.None);

        // The address works.
        await ForgetFailuresAsync(context, userId, CancellationToken.None);
    }

    /// <summary>
    /// Ends the person's wait for another attempt, and counts the next failure as the first. In every workspace of theirs,
    /// because the emails all go to one address. Also for when that address changes.
    /// </summary>
    public static Task ForgetFailuresAsync(DataContext context, Guid userId, CancellationToken ct) =>
        context.WorkspaceAccesses
            .Where(wa => wa.UserId == userId && wa.FailedEmails > 0)
            .ExecuteUpdateAsync(
                s => s
                    .SetProperty(wa => wa.FailedEmails, (short)0)
                    .SetProperty(wa => wa.RetryEmailAt, (DateTime?)null),
                ct);

    /// <summary>
    /// Counts the failure, and sets when the email may be tried again. Not cancelled with the run either. Leaves a workspace
    /// alone where emails were turned off meanwhile.
    /// </summary>
    private Task PostponeAsync(Guid userId, List<DueWorkspace> due, EmailFailure failure)
    {
        var workspaceIds = due.Select(w => w.WorkspaceId).ToList();
        // The highest count: a workspace that became due after the last attempt has none of its own yet.
        var failures = (short)Math.Min(due.Max(w => w.FailedEmails) + 1, short.MaxValue);
        var wait = failures == 1 ? TimeSpan.Zero : EmailFailures.WaitAfter(failure, failures - 1, FirstWait);
        var retryAt = DateTime.UtcNow + wait;
        return context.WorkspaceAccesses
            .Where(wa => wa.UserId == userId
                && workspaceIds.Contains(wa.WorkspaceId)
                && wa.EmailInterval != EmailNotificationInterval.Off)
            .ExecuteUpdateAsync(
                s => s
                    .SetProperty(wa => wa.FailedEmails, failures)
                    .SetProperty(wa => wa.RetryEmailAt, retryAt),
                CancellationToken.None);
    }

    private sealed class DueAccess
    {
        public required WorkspaceAccess Access { get; init; }

        public required int Unread { get; init; }
    }

    private sealed record DueWorkspace(
        Guid WorkspaceId, string EncryptedName, byte[] DataKey, DateTime? Since, short FailedEmails, int Unread);
}

/// <summary>
/// Remembers whether <see cref="NotificationEmailJob"/> has run since the backend started. A singleton, because each run
/// gets a new job.
/// </summary>
public sealed class NotificationEmailRestart
{
    public bool IsHandled { get; set; }
}
