namespace backend.Models;

/// <summary>
/// How one member sees the boards of one workspace. Their own choice: it changes nothing for the other members. No row
/// means the defaults below, so the row is only created once they change something. It hangs off their
/// <see cref="WorkspaceAccess"/>, so it goes when they leave or are removed.
/// </summary>
public class UserWorkspaceSettings
{
    public Guid UserId { get; set; }

    public Guid WorkspaceId { get; set; }

    /// <summary>The number of items in each board's header.</summary>
    public bool ShowItemCount { get; set; } = true;

    public bool ShowBoardDescriptions { get; set; } = true;

    /// <summary>Every other card on a board has a stronger background.</summary>
    public bool StripedBoards { get; set; } = true;

    /// <summary>Opt-in. Shows the Board | Table switch on the board page.</summary>
    public bool ShowBoardTableSwitch { get; set; } = false;
}
