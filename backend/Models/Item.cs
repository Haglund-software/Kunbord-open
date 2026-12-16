using System.ComponentModel.DataAnnotations;

namespace backend.Models;

public enum ItemPriority
{
    None = 0,
    Lowest = 1,
    Low = 2,
    Medium = 3,
    High = 4,
    Highest = 5
}

public enum ItemVariant
{
    Default = 0,
    // Issue = 1, To allow creating and filtering different type of items.
}

/// <summary>
/// ItemProps stored as a single JSONB column on <see cref="Item"/>.
/// Add new properties here freely — no migration required — as long as their default is null, false or 0: an item saved
/// before a property existed has no key for it, and EF then ignores the initializer.
/// Not encrypted, so encrypt any text a user types. Not for counters: a save can write the whole column back and undo
/// what another request just counted (see <see cref="Item.EditCount"/>).
/// </summary>
public class ItemProps
{
    // ItemBackground = null; Set to allow override per item
}

public class Item
{
    public Guid Id { get; set; }


    [Required(ErrorMessage = "Item name is required")]
    public string Name { get; set; } = string.Empty;

    public string Description { get; set; } = string.Empty;

    public ItemPriority Priority { get; set; } = ItemPriority.None;

    public ItemVariant Variant { get; set; } = ItemVariant.Default;

    // jsonb column to store optional props. Add props here without migrations such as Background overrides and more.
    public ItemProps Props { get; set; } = new();

    // Statistics, not shown anywhere yet. Each is its own column so that requests counting different things at the
    // same time don't overwrite each other. They follow the item into the archive and back.

    /// <summary>Saves that changed the name, description, priority, category or assignee. Moves don't count.</summary>
    public int EditCount { get; set; }

    /// <summary>Moves to another position or board. Counted by <c>move_private_item()</c>.</summary>
    public int MovedCount { get; set; }

    /// <summary>
    /// The moves in <see cref="MovedCount"/> that went to another board: there and back again counts as 2. Counted by
    /// <c>move_private_item()</c>.
    /// </summary>
    public int DifferentBoardCount { get; set; }

    public Guid BoardId { get; set; }

    public Guid? CategoryId { get; set; }

    public Guid? PreviousItem { get; set; }

    public Guid? AssigneeUserId { get; set; }


    // Navigation property
    public Board Board { get; set; } = null!;
    public Category? Category { get; set; }
}
