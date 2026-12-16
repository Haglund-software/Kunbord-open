using System.ComponentModel.DataAnnotations;

namespace backend.Models;



public class Category
{

    public Guid Id { get; set; }

    [Required(ErrorMessage = "Category name is required")]
    public string Name { get; set; } = string.Empty;

    public Guid WorkspaceId { get; set; }

    public Guid? ColorTagId { get; set; }

    // Navigation properties
    public Color? ColorTag { get; set; }
    public ICollection<Item>? Items { get; set; }
    public Workspace Workspace { get; set; } = null!;
}
