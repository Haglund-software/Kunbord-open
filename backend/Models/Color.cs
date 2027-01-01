using System.ComponentModel.DataAnnotations;

namespace backend.Models;

public class Color
{
    public Guid Id { get; set; }

    [Required(ErrorMessage = "Color name is required")]
    [MaxLength(50)]
    public string Name { get; set; } = string.Empty;

    [Required(ErrorMessage = "Hex code is required")]
    [MaxLength(25)]
    public string HexCode { get; set; } = string.Empty;


    public ICollection<Category>? CategoryColors { get; set; }

    public ICollection<Board>? Boards { get; set; }

    public ICollection<User>? AvatarUsers { get; set; }

    public ICollection<Workspace>? Workspaces { get; set; }
}
