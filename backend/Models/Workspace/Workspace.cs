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

/// <summary>
/// The icon next to a workspace's name. The frontend has the picture and the default colour of each
/// (<c>frontend/src/lib/workspace/workspaceAppearance.ts</c>). The numbers are stored, and a check constraint lists them,
/// so a new icon needs a migration.
/// </summary>
[JsonConverter(typeof(JsonStringEnumConverter))]
public enum WorkspaceIcon
{
    [JsonStringEnumMemberName("clover")]
    Clover = 2,

    [JsonStringEnumMemberName("feather")]
    Feather = 3,

    [JsonStringEnumMemberName("flower")]
    Flower = 4,

    [JsonStringEnumMemberName("leaf")]
    Leaf = 5,

    [JsonStringEnumMemberName("mountain")]
    Mountain = 6,

    [JsonStringEnumMemberName("sprout")]
    Sprout = 7,

    [JsonStringEnumMemberName("stone")]
    Stone = 8,

    [JsonStringEnumMemberName("rose")]
    Rose = 9,

    [JsonStringEnumMemberName("volcano")]
    Volcano = 10,

    [JsonStringEnumMemberName("coffee")]
    Coffee = 11,

    [JsonStringEnumMemberName("bird")]
    Bird = 12,

    [JsonStringEnumMemberName("duck")]
    Duck = 13,

    [JsonStringEnumMemberName("bug")]
    Bug = 14,

    [JsonStringEnumMemberName("club")]
    Club = 15,

    [JsonStringEnumMemberName("spade")]
    Spade = 16,

    [JsonStringEnumMemberName("astroid")]
    Astroid = 17,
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

    /// <summary>Null shows the first letter of the name instead.</summary>
    public WorkspaceIcon? Icon { get; set; }

    /// <summary>Chosen instead of the icon's default colour. Null follows the icon.</summary>
    public Guid? ColorId { get; set; }
    public Color? Color { get; set; }

    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public ICollection<Board>? Boards { get; set; }
    public ICollection<WorkspaceAccess>? WorkspaceAccess { get; set; }
    public ICollection<Category>? Categories { get; set; }
    public WorkspaceSettings? Settings { get; set; }

    public WorkspaceArchive? Archive { get; set; }

    public ICollection<WorkspaceLog>? Logs { get; set; }
}
