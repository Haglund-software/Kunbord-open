namespace backend.Constants;

public static class LogRetention
{
    /// <summary>Allowed values of <see cref="backend.Models.WorkspaceSettings.LogRetentionDays"/>. 0 = logging off.</summary>
    public static readonly IReadOnlySet<short> AllowedDays = new HashSet<short> { 0, 3, 7, 14, 30 };
}
