using System.ComponentModel.DataAnnotations;

namespace backend.Features;

/// <summary>
/// AI token quota settings under the <c>AiQuota</c> section (env: <c>AiQuota__MonthlyTokenLimitPerOwner</c>).
/// </summary>
public sealed class AiQuotaOptions
{
    public const string SectionName = "AiQuota";

    /// <summary>
    /// AI tokens (input plus output) each workspace owner's pool holds per calendar month, shared by the owner and
    /// every collaborator in the owner's workspaces. Unset means no pool limit; owners and admins can still limit
    /// collaborators per workspace.
    /// </summary>
    [Range(1, long.MaxValue)]
    public long? MonthlyTokenLimitPerOwner { get; set; }
}
