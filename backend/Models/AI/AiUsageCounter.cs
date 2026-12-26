namespace backend.Models;

/// <summary>
/// Tokens one person used from one payer's pool in one workspace in one calendar month (UTC). The quota check sums a
/// payer's rows for the month; a member's rows in that pool are what an <see cref="AiTokenAllocation"/> caps. Written only by the
/// atomic upsert in <c>AiQuotaService</c>, so concurrent calls never lose an increment. This is the only record of
/// AI use: no per-call rows or request counts are kept, and <see cref="backend.Jobs.RetentionPurge"/> deletes
/// months past their retention period, by default those before the previous one.
/// </summary>
public class AiUsageCounter
{
    /// <summary>
    /// Stands in for every deleted account in a payer's month. Account deletion moves the person's rows in other
    /// owners' pools here, so the payer's total stays right while the person's id goes.
    /// </summary>
    public static readonly Guid DeletedAccountsActorId = Guid.Empty;

    public Guid PayerUserId { get; set; }

    /// <summary>
    /// The workspace the calls were made in. No foreign key: a deleted workspace's rows stay until the purge, so
    /// deleting a workspace doesn't hand the payer tokens back for the month.
    /// </summary>
    public Guid WorkspaceId { get; set; }

    /// <summary>
    /// The person who made the calls, or <see cref="DeletedAccountsActorId"/>, which is why there is no foreign key.
    /// </summary>
    public Guid ActorUserId { get; set; }

    /// <summary>The first day of the month, UTC. A new month starts a new row, so nothing ever resets.</summary>
    public DateOnly PeriodStart { get; set; }

    public long InputTokens { get; set; }

    public long OutputTokens { get; set; }

    public DateTime UpdatedAt { get; set; }
}
