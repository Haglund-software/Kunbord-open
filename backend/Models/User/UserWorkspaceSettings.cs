namespace backend.Models;

/// <summary>
/// How one user sees the boards of one workspace. Their own choice: it changes nothing for the other members. No row
/// means the defaults below, so the row is only created once the user changes something.
/// </summary>
/// <remarks>
/// Not on <see cref="WorkspaceAccess"/>, because the owner of a private workspace can lack a row there.
/// </remarks>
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
