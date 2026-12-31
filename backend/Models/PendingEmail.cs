namespace backend.Models;

/// <summary>
/// An email that nobody can ask for again, such as the notice about a new password. It is saved in the same transaction as
/// the change it is about, and stays here until <see cref="backend.Services.PendingEmailDelivery"/> has sent it, so neither
/// a restart nor a mail server that is down makes it disappear. Deleted with the account.
/// </summary>
public class PendingEmail
{
    public Guid Id { get; set; }

    /// <summary>The account it is about.</summary>
    public Guid UserId { get; set; }

    /// <summary>
    /// The whole <see cref="backend.Services.EmailMessage"/>, encrypted with the account's data key because it holds the
    /// address. Read and write it through <see cref="backend.Services.PendingEmails"/>.
    /// </summary>
    public string Content { get; set; } = string.Empty;

    public DateTime CreatedAt { get; set; }

    public short FailedAttempts { get; set; }

    public DateTime NextAttemptAt { get; set; }

    /// <summary>
    /// Set while a backend is sending it, so that another one leaves it alone. In the past when that backend stopped halfway.
    /// </summary>
    public DateTime? ClaimedUntil { get; set; }
}
