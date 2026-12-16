namespace backend.Models;

/// <summary>
/// A limit the owner or an admin puts on one member's monthly AI tokens in one workspace. No row means Unlimited:
/// the member shares the owner's pool with no limit of their own. The row hangs off the member's
/// <see cref="WorkspaceAccess"/>, so it goes when they leave or are removed, and rejoining starts at Unlimited.
/// </summary>
public class AiTokenAllocation
{
    public Guid WorkspaceId { get; set; }

    public Guid MemberUserId { get; set; }

    /// <summary>Tokens per calendar month (UTC) in this workspace; one of <see cref="backend.Constants.AiLimitPresets.Values"/>.</summary>
    public long MonthlyTokenLimit { get; set; }

    public DateTime UpdatedAt { get; set; }
}
