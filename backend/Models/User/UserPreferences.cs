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
/// Account-level preferences. One row per user, independent of the selected workspace. What boards show is chosen per
/// workspace, in <see cref="UserWorkspaceSettings"/>.
/// </summary>
public class UserPreferences
{
    public Guid Id { get; set; }

    public Guid OwnerId { get; set; }

    public WorkspaceLocale Locale { get; set; } = WorkspaceLocale.En;

    public AppTheme Theme { get; set; } = AppTheme.System;

    public bool AnimationsEnabled { get; set; } = true;

    public void Apply(WorkspaceLocale? locale, AppTheme? theme, bool? animationsEnabled)
    {
        if (locale is not null) Locale = locale.Value;
        if (theme is not null) Theme = theme.Value;
        if (animationsEnabled is not null) AnimationsEnabled = animationsEnabled.Value;
    }
}
