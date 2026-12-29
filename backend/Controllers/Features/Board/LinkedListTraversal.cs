using backend.Models;
namespace backend.Features;

public static class LinkedListTraversal
{
    /// <summary>Orders boards using their <see cref="BoardHeaderDto.PreviousBoard"/> pointers.</summary>
    public static List<T> OrderPrivateBoards<T>(ICollection<T>? boards) where T : BoardHeaderDto =>
        Order(boards, b => b.Id, b => b.PreviousBoard);

    /// <summary>Orders items using their <see cref="ItemDto.PreviousItem"/> pointers.</summary>
    public static List<ItemDto> OrderPrivateItems(ICollection<ItemDto>? items) =>
        Order(items, i => i.Id, i => i.PreviousItem);

    /// <summary>
    /// Walks a singly linked list from its head. Nodes the walk never reaches (a broken or cyclic chain) are
    /// appended in their original order, so inconsistent data is shown out of order rather than lost.
    /// </summary>
    private static List<T> Order<T>(ICollection<T>? nodes, Func<T, Guid> id, Func<T, Guid?> previous)
        where T : class
    {
        if (nodes is null || nodes.Count == 0)
            return [];

        // Previous pointer -> node, for O(1) forward steps.
        var byPreviousId = nodes
            .Where(n => previous(n).HasValue)
            .GroupBy(n => previous(n)!.Value)
            .ToDictionary(g => g.Key, g => g.First());

        // Head: no previous pointer, or one that points outside this collection.
        var existingIds = nodes.Select(id).ToHashSet();
        var head = nodes.FirstOrDefault(n => previous(n) is null)
            ?? nodes.Where(n => !existingIds.Contains(previous(n)!.Value)).MinBy(id);

        if (head is null)
            return [.. nodes]; // Every node points at another: a cycle.

        List<T> result = [with(capacity: nodes.Count)];
        HashSet<Guid> visited = [];
        var current = head;
        while (visited.Add(id(current)))
        {
            result.Add(current);
            if (!byPreviousId.TryGetValue(id(current), out var next))
                break;
            current = next;
        }

        if (result.Count != nodes.Count)
            result.AddRange(nodes.Where(n => !visited.Contains(id(n))));

        return result;
    }
}
