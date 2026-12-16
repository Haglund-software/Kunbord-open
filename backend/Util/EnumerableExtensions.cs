namespace backend.Util;

public static class EnumerableExtensions
{
    /// <summary>
    /// Returns the maximum value, or 0 when the sequence is empty.
    /// Used after EF queries that materialize per-board counts (empty workspaces have no rows to aggregate in SQL).
    /// </summary>
    public static int MaxOrZero(this IReadOnlyCollection<int> values) =>
        values.Count == 0 ? 0 : values.Max();
}
