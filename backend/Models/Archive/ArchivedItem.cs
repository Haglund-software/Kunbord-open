using System.ComponentModel.DataAnnotations;

namespace backend.Models;

public class ArchivedItem
{
    public Guid Id { get; set; }

    public Guid ArchiveId { get; set; }

    [Required(ErrorMessage = "Item name is required")]
    public string Name { get; set; } = string.Empty;

    public string Description { get; set; } = string.Empty;

    public ItemPriority Priority { get; set; } = ItemPriority.None;

    // Kept as they were on the board, so restoring the item brings them back.

    public ItemVariant Variant { get; set; } = ItemVariant.Default;

    public ItemProps Props { get; set; } = new();

    public int EditCount { get; set; }

    public int MovedCount { get; set; }

    public int DifferentBoardCount { get; set; }

    public Guid? CategoryId { get; set; }

    public Guid? AssigneeUserId { get; set; }

    public string? SourceBoardName { get; set; }

    public Guid? ArchivedByUserId { get; set; }

    public DateTime ArchivedAt { get; set; }

    public WorkspaceArchive Archive { get; set; } = null!;

    public Category? Category { get; set; }
}
