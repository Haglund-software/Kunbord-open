using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace backend.Models;

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum WorkspaceLocale
{
    [JsonStringEnumMemberName("en")]
    En = 0,
    [JsonStringEnumMemberName("no")]
    No = 1,
}

/// <summary>
/// Account-level preferences. One row per user, independent of the selected workspace.
/// </summary>
public class UserPreferences
{
    public Guid Id { get; set; }

    public Guid OwnerId { get; set; }

    public WorkspaceLocale Locale { get; set; } = WorkspaceLocale.En;

    public AppTheme Theme { get; set; } = AppTheme.System;

    public bool AnimationsEnabled { get; set; } = true;

    public bool ShowItemCount { get; set; } = true;

    public bool ShowBoardDescriptions { get; set; } = true;

    public bool StripedBoards { get; set; } = true;

    /// <summary>Opt-in. Shows the Board | Table switch on the board page.</summary>
    public bool EnableBoardTableView { get; set; } = false;

    public void Apply(
        WorkspaceLocale? locale,
        AppTheme? theme,
        bool? animationsEnabled,
        bool? showItemCount,
        bool? showBoardDescriptions,
        bool? stripedBoards,
        bool? enableBoardTableView)
    {
        if (locale is not null) Locale = locale.Value;
        if (theme is not null) Theme = theme.Value;
        if (animationsEnabled is not null) AnimationsEnabled = animationsEnabled.Value;
        if (showItemCount is not null) ShowItemCount = showItemCount.Value;
        if (showBoardDescriptions is not null) ShowBoardDescriptions = showBoardDescriptions.Value;
        if (stripedBoards is not null) StripedBoards = stripedBoards.Value;
        if (enableBoardTableView is not null) EnableBoardTableView = enableBoardTableView.Value;
    }
}
