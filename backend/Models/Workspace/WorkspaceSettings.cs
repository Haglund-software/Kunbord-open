using backend.Constants;

namespace backend.Models;

public enum AppTheme
{
    System = 0,
    Light = 1,
    Dark = 2,
}

/// <summary>
/// Controls how many columns the board view renders.
/// Auto = responsive (fills available width), Two/Three/Four = fixed column count.
/// </summary>
public enum BoardColumnLayout
{
    Auto = 0,
    Two = 1,
    Three = 2,
    Four = 3,
}

public enum CardDensity
{
    Compact = 0,
    Default = 1,
    Comfortable = 2,
}


/// <summary>
/// Workspace-owned view and feature preferences. Stored as a single JSONB column on <see cref="WorkspaceSettings"/>.
/// Add new nullable/defaulted properties here freely — no migration required.
/// </summary>
public class WorkspacePreferences
{
    /// <summary>
    /// Fixed column count for the board view, or Auto to fill available width.
    /// </summary>
    public BoardColumnLayout ColumnLayout { get; set; } = BoardColumnLayout.Auto;

    public bool EnableBoardTableView { get; set; } = false;

    public CardDensity CardDensity { get; set; } = CardDensity.Default;

    /// <summary>
    /// When false, all board columns stay on a single row and the board scrolls
    /// horizontally instead of wrapping to a new row.
    /// </summary>
    public bool WrapColumns { get; set; } = false;

    public bool ExperimentalFeaturesEnabled { get; set; } = false;

    /// <summary>
    /// AI suggestions for item names, descriptions and categories. Off until the owner turns it on, since every
    /// suggestion is paid from the owner's monthly AI tokens and sends what the user typed to the AI model.
    /// </summary>
    public bool IsAiTextSuggestionsEnabled { get; set; } = false;

    // The AI context switches are named so that false is the default: a row saved before a switch existed has no
    // key for it, and EF reads a missing JSON key as false whatever the initializer says.

    /// <summary>AI item drafts do not see the workspace's other board names. Off, so they do, by default.</summary>
    public bool AiContextExcludeBoards { get; set; } = false;

    /// <summary>AI item drafts do not see the workspace's category names. Off, so they do, by default.</summary>
    public bool AiContextExcludeCategories { get; set; } = false;

    /// <summary>
    /// AI item drafts see the newest item names on the target board. Off by default: unlike board and category
    /// names, these are the work itself.
    /// </summary>
    public bool AiContextIncludeRecentItems { get; set; } = false;
}

public class WorkspaceSettings
{
    public Guid Id { get; set; }

    /// <summary>Workspace this settings row belongs to. Unique — one row per workspace.</summary>
    public Guid WorkspaceId { get; set; }

    public WorkspacePreferences Preferences { get; set; } = new();


    public bool CompletedOnboarding { get; set; } = false;

    /// <summary>
    /// Days the activity log is kept, one of <see cref="LogRetention.AllowedDays"/>. 0 = logging off.
    /// A real column, not a preference, because the purge function joins on it.
    /// </summary>
    public short LogRetentionDays { get; set; }

    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    // Navigation property
    public Workspace Workspace { get; set; } = null!;
}
