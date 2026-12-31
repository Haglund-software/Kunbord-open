using System.Globalization;
using backend.Data;
using backend.Models;
using backend.Services;
using MailKit.Net.Smtp;
using Microsoft.EntityFrameworkCore;

namespace backend.Features;

/// <summary>
/// Emails people about notifications they haven't read, as often as they chose per workspace
/// (<see cref="WorkspaceAccess.EmailInterval"/>). A timed job in <see cref="backend.Startup.JobSetup"/>. Someone with
/// several workspaces due at once gets one email about all of them.
/// <para>
/// <see cref="WorkspaceAccess.LastNotificationEmailAt"/> only moves once an email is sent, so what could not be sent goes
/// with a later run. With nothing unread it stays, and the next notification is emailed as soon as it is old enough.
/// </para>
/// </summary>
public sealed class NotificationEmailJob(
    DataContext context,
    ICryptoService crypto,
    NotificationEmails emails,
    IAuthEmailSender sender,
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

    /// <summary>After this many failures in a row the mail server is taken to be down, and the run stops.</summary>
    internal const int MaxFailuresInARow = 3;

    /// <summary>Sends every email that is due, and returns how many were sent.</summary>
    public async Task<int> SendDueAsync(CancellationToken ct)
    {
        // Every email of this run covers the notifications up to this moment, and the next one starts after it.
        var until = DateTime.UtcNow - GracePeriod;
        // In random order, so that a run after one that stopped early starts with other people. In a fixed order, a few whose
        // email always fails could hold up everyone behind them.
        var userIds = await Due(until)
            .Select(due => due.Access.UserId)
            .Distinct()
            .OrderBy(_ => EF.Functions.Random())
            .ToListAsync(ct);

        var sent = 0;
        var failuresInARow = 0;
        foreach (var userId in userIds)
        {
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
                    due.Unread))
                .ToListAsync(ct);
            if (due.Count == 0) continue;

            var delivery = await DeliverAsync(userId, due, ct);
            if (delivery is Delivery.Sent or Delivery.Refused)
                await MoveClockAsync(userId, due, until);
            if (delivery == Delivery.Sent)
                sent++;

            failuresInARow = delivery == Delivery.Failed ? failuresInARow + 1 : 0;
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
    /// The memberships whose interval has passed, with at least one unread notification to email about, of people who got
    /// no email lately. Unconfirmed addresses get none: they may belong to someone else.
    /// </summary>
    private IQueryable<DueAccess> Due(DateTime until)
    {
        var dueBy = until + Tolerance;
        var lastEmailBy = dueBy - OneEmailPer;
        return context.WorkspaceAccesses
            .AsNoTracking()
            .Where(wa => wa.EmailInterval != EmailNotificationInterval.Off
                && wa.LastNotificationEmailAt!.Value.AddHours((short)wa.EmailInterval) <= dueBy
                && wa.Workspace.Publicity == WorkspacePublicity.Shared
                && !context.WorkspaceAccesses.Any(other =>
                    other.UserId == wa.UserId && other.LastNotificationEmailAt > lastEmailBy)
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

    /// <summary>Throws when the email can't be written, such as when a workspace's name can't be decrypted.</summary>
    private async Task<AuthEmail> WriteAsync(Guid userId, List<DueWorkspace> due, CancellationToken ct)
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
            [.. due.Select(w => new WorkspaceNotificationCount(crypto.Decrypt(w.EncryptedName, w.DataKey), w.Unread))],
            occasion,
            recipient.Locale ?? WorkspaceLocale.En);
    }

    /// <summary>Writes and sends one person's email. What goes wrong with it is logged, and never ends the run.</summary>
    private async Task<Delivery> DeliverAsync(Guid userId, List<DueWorkspace> due, CancellationToken ct)
    {
        try
        {
            await sender.SendAsync(await WriteAsync(userId, due, ct), ct);
            return Delivery.Sent;
        }
        catch (SmtpCommandException refusal)
            when (refusal.ErrorCode is SmtpErrorCode.RecipientNotAccepted or SmtpErrorCode.MessageNotAccepted
                && (int)refusal.StatusCode >= 500)
        {
            logger.LogWarning(refusal, "The mail server refused the notification email for user {UserId}", userId);
            return Delivery.Refused;
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            logger.LogWarning(ex, "Could not send the notification email for user {UserId}", userId);
            return Delivery.Failed;
        }
    }

    /// <summary>
    /// Not cancelled with the run: the email is out. Leaves a workspace alone where emails were turned off meanwhile, or off
    /// and on again.
    /// </summary>
    private Task MoveClockAsync(Guid userId, List<DueWorkspace> due, DateTime until)
    {
        var workspaceIds = due.Select(w => w.WorkspaceId).ToList();
        return context.WorkspaceAccesses
            .Where(wa => wa.UserId == userId
                && workspaceIds.Contains(wa.WorkspaceId)
                && wa.LastNotificationEmailAt < until)
            .ExecuteUpdateAsync(s => s.SetProperty(wa => wa.LastNotificationEmailAt, until), CancellationToken.None);
    }

    private enum Delivery
    {
        Sent,

        /// <summary>The server will never take this email. Asking again every run would only hurt the sender's name.</summary>
        Refused,

        /// <summary>
        /// Not sent, and a later run tries again: no connection, a quota that is used up, a full mailbox, or a workspace
        /// name that can't be decrypted.
        /// </summary>
        Failed,
    }

    private sealed class DueAccess
    {
        public required WorkspaceAccess Access { get; init; }

        public required int Unread { get; init; }
    }

    private sealed record DueWorkspace(
        Guid WorkspaceId, string EncryptedName, byte[] DataKey, DateTime? Since, int Unread);
}
