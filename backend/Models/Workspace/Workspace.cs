using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace backend.Models;

/// <summary>
/// Controls whether other users can be invited into a workspace.
/// </summary>
public enum WorkspacePublicity
{
    [JsonStringEnumMemberName("private")]
    Private = 0,

    [JsonStringEnumMemberName("shared")]
    Shared = 1,
}


public class Workspace
{
    public Guid Id { get; set; }

    /// <summary>The only record of who owns the workspace. Always one of its members (<see cref="WorkspaceAccess"/>).</summary>
    public Guid OwnerId { get; set; }

    [Required(ErrorMessage = "Workspace name is required")]
    // ReSharper disable once EntityFramework.ModelValidation.UnlimitedStringLength
    public string Name { get; set; } = string.Empty;

    public WorkspacePublicity Publicity { get; set; } = WorkspacePublicity.Private;

    /// <summary>
    /// This workspace's random data key, wrapped with a master key (see <c>CryptoService</c>). Encrypts the
    /// workspace's content; deleting it leaves that content unreadable.
    /// </summary>
    public byte[] DataKey { get; set; } = [];

    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public ICollection<Board>? Boards { get; set; }
    public ICollection<WorkspaceAccess>? WorkspaceAccess { get; set; }
    public ICollection<Category>? Categories { get; set; }
    public WorkspaceSettings? Settings { get; set; }

    public WorkspaceArchive? Archive { get; set; }

    public ICollection<WorkspaceLog>? Logs { get; set; }
}
