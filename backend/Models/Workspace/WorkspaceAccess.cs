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

    [JsonStringEnumMemberName("owner")]
    Owner,

}

public class WorkspaceAccess
{
    public Guid UserId { get; set; }

    [Required]
    public Guid WorkspaceId { get; set; }

    public WorkspacePermission Permission { get; set; } = WorkspacePermission.Read;

    /// <summary>
    /// When this person got access.
    /// </summary>
    public DateTime JoinedAt { get; set; } = DateTime.UtcNow;

    public Workspace Workspace { get; set; } = null!;
}
