namespace backend.Models;

/// <summary>
/// Settings for the whole Kunbord instance that the Owner and Admins change in the app. One row, seeded by the
/// migration; a check constraint keeps it the only one.
/// </summary>
public class InstanceSettings
{
    public const short SingleId = 1;

    public short Id { get; set; } = SingleId;

    /// <summary>
    /// AI suggestions for everyone. Off, no AI call is made, whoever asks. Each workspace keeps its own setting
    /// (<see cref="WorkspacePreferences.IsAiTextSuggestionsEnabled"/>), so turning it on again restores them.
    /// </summary>
    public bool AiEnabled { get; set; } = true;
}
