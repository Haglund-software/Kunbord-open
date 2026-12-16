namespace backend.Models;

public class WorkspaceInviteOptions
{
    public const string SectionName = "WorkspaceInvite";

    /// <summary>How long every invite link works. The same for all links: the API takes no expiry.</summary>
    public int ExpirationMinutes { get; set; } = 30;

    public int MaxActiveInvites { get; set; } = 50;
}
