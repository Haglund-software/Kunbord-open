using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace backend.Models;


public enum WorkspacePermission
{

    [JsonStringEnumMemberName("read")]
    Read,

    [JsonStringEnumMemberName("edit")]
    Edit,

    [JsonStringEnumMemberName("delete")]
    Delete,

    [JsonStringEnumMemberName("admin")]
    Admin,

    /// <summary>
    /// Never stored: <see cref="Workspace.OwnerId"/> says who owns a workspace. See
    /// <see cref="backend.Authorization.WorkspaceRules.EffectivePermission"/>.
    /// </summary>
    [JsonStringEnumMemberName("owner")]
    Owner,

}

/// <summary>
/// How often a member is emailed about new notifications in one workspace. The value is the interval in hours, and is
/// stored in the database: never change what a number means.
/// </summary>
[JsonConverter(typeof(JsonStringEnumConverter))]
public enum EmailNotificationInterval : short
{
    [JsonStringEnumMemberName("off")]
    Off = 0,

    [JsonStringEnumMemberName("hourly")]
    Hourly = 1,

    [JsonStringEnumMemberName("sixHours")]
    SixHours = 6,

    [JsonStringEnumMemberName("daily")]
    Daily = 24,

    [JsonStringEnumMemberName("threeDays")]
    ThreeDays = 72,

    [JsonStringEnumMemberName("weekly")]
    Weekly = 168,

    /// <summary>Every 30 days.</summary>
    [JsonStringEnumMemberName("monthly")]
    Monthly = 720,
}

/// <summary>
/// One person's membership of one workspace. Everyone in a workspace has exactly one, the owner too, also in a private
/// workspace. The database keeps the owner's row for as long as they own it (<c>WorkspaceOwnerConstraint</c>).
/// </summary>
public class WorkspaceAccess
{
    public Guid UserId { get; set; }

    [Required]
    public Guid WorkspaceId { get; set; }

    /// <summary>
    /// What the person may do, unless they own the workspace. The owner's row says Admin, which would be their level if
    /// someone else became the owner, so never read this without comparing <see cref="Workspace.OwnerId"/>:
    /// <see cref="backend.Authorization.WorkspaceRules.EffectivePermission"/> does.
    /// </summary>
    public WorkspacePermission Permission { get; set; } = WorkspacePermission.Read;

    /// <summary>
    /// When this person got access.
    /// </summary>
    public DateTime JoinedAt { get; set; } = DateTime.UtcNow;

    /// <summary>This member's own choice; no one else sees or sets it. Gone when they leave the workspace.</summary>
    public EmailNotificationInterval EmailInterval { get; set; } = EmailNotificationInterval.Off;

    /// <summary>
    /// When the last notification email went out, or when emails were turned on if none has yet, so notifications from
    /// before that are never emailed. Null while they are off.
    /// </summary>
    public DateTime? LastNotificationEmailAt { get; set; }

    public Workspace Workspace { get; set; } = null!;
}
