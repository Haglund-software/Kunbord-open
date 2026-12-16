using System.ComponentModel.DataAnnotations;

namespace backend.Models;

public class Board
{
    public Guid Id { get; set; }

    [Required(ErrorMessage = "Board name is required")]
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }

    public Guid? PreviousBoard { get; set; }


    // Foreign keys
    public Guid? ColorId { get; set; }
    public Guid WorkspaceId { get; set; }

    // Navigation properties
    public Color? Color { get; set; }
    public Workspace Workspace { get; set; } = null!;

    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public ICollection<Item>? Items { get; set; }
}
