using backend.Models;
using Xunit;
using LinkedListTraversal = backend.Features.LinkedListTraversal;
using backend.Features;

// Note: Imposter is a class/interface mock library and is not useful for generating
// plain data objects. Factory helpers below are used for test data construction instead.

namespace backend.Tests.LinkedListTraversalTests;

public class LinkedListTraversalTests
{
    // -------------------------------------------------------------------------
    // Shared helpers
    // -------------------------------------------------------------------------

    private static BoardDto B(string name, Guid? previous = null) =>
        new() { Id = Guid.NewGuid(), Name = name, PreviousBoard = previous };

    private static ItemDto I(string name, Guid? previous = null) =>
        new() { Id = Guid.NewGuid(), Name = name, PreviousItem = previous };

    /// Builds a linked chain of n boards named "0".."n-1".
    private static BoardDto[] BoardChain(int n)
    {
        var boards = new BoardDto[n];
        boards[0] = B("0");
        for (int i = 1; i < n; i++)
            boards[i] = B(i.ToString(), boards[i - 1].Id);
        return boards;
    }

    /// Builds a linked chain of n items named "0".."n-1".
    private static ItemDto[] ItemChain(int n)
    {
        var items = new ItemDto[n];
        items[0] = I("0");
        for (int i = 1; i < n; i++)
            items[i] = I(i.ToString(), items[i - 1].Id);
        return items;
    }

    /// Fisher-Yates shuffle with a fixed seed for deterministic large-dataset tests.
    private static T[] Shuffle<T>(T[] source, int seed)
    {
        var arr = source.ToArray();
        var rng = new Random(seed);
        for (int i = arr.Length - 1; i > 0; i--)
        {
            int j = rng.Next(i + 1);
            (arr[i], arr[j]) = (arr[j], arr[i]);
        }
        return arr;
    }

    // --- null / empty ---

    [Fact]
    public void OrderPrivateBoards_ReturnsEmpty_WhenNull()
        => Assert.Empty(LinkedListTraversal.OrderPrivateBoards<BoardDto>(null));

    [Fact]
    public void OrderPrivateBoards_ReturnsEmpty_WhenEmptyCollection()
        => Assert.Empty(LinkedListTraversal.OrderPrivateBoards<BoardDto>([]));

    // --- single board ---

    [Fact]
    public void OrderPrivateBoards_ReturnsSingleBoard()
    {
        var board = B("A");
        var result = LinkedListTraversal.OrderPrivateBoards([board]);
        Assert.Single(result);
        Assert.Equal(board.Id, result[0].Id);
    }

    // --- 2–6 boards, forward and reversed input ---

    public static TheoryData<BoardDto[], string[]> ChainData()
    {
        var data = new TheoryData<BoardDto[], string[]>();
        for (int n = 2; n <= 6; n++)
        {
            var boards = BoardChain(n);
            var expected = Enumerable.Range(0, n).Select(i => i.ToString()).ToArray();

            data.Add([.. boards], expected);            // forward input order
            data.Add([.. boards.Reverse()], expected);  // reverse input order
        }
        return data;
    }

    [Theory]
    [MemberData(nameof(ChainData))]
    public void OrderPrivateBoards_ReturnsCorrectOrder(BoardDto[] input, string[] expected)
    {
        var result = LinkedListTraversal.OrderPrivateBoards(input);
        Assert.Equal(expected, result.Select(x => x.Name));
    }

    // --- corrupted data ---

    [Fact]
    public void OrderPrivateBoards_FallsBack_WhenNoHead()
    {
        // Full cycle: no board has PreviousBoard == null
        var a = B("A");
        var b = B("B", a.Id);
        var c = B("C", b.Id);
        a.PreviousBoard = c.Id; // closes the cycle; no head exists

        var result = LinkedListTraversal.OrderPrivateBoards([a, b, c]);

        var ids = result.Select(x => x.Id).ToHashSet();
        Assert.Equal(3, result.Count);
        Assert.Contains(a.Id, ids);
        Assert.Contains(b.Id, ids);
        Assert.Contains(c.Id, ids);
    }

    [Fact]
    public void OrderPrivateBoards_TreatsDanglingPreviousAsHead()
    {
        // A's predecessor was deleted — no board has PreviousBoard == null,
        // but A's pointer is dangling so it should be recognised as the head.
        var a = B("A"); a.PreviousBoard = Guid.NewGuid(); // deleted predecessor
        var b = B("B", a.Id);
        var c = B("C", b.Id);

        var result = LinkedListTraversal.OrderPrivateBoards([c, b, a]);

        Assert.Equal(["A", "B", "C"], result.Select(x => x.Name));
    }

    [Fact]
    public void OrderPrivateBoards_MultipleDanglingPointers_IsDeterministic()
    {
        // Two independent boards each pointing to a different deleted predecessor.
        // Neither has PreviousBoard == null, so both qualify as head candidates.
        // Output must be identical regardless of input order.
        var a = B("A"); a.PreviousBoard = Guid.NewGuid();
        var b = B("B"); b.PreviousBoard = Guid.NewGuid();

        var result1 = LinkedListTraversal.OrderPrivateBoards([a, b]);
        var result2 = LinkedListTraversal.OrderPrivateBoards([b, a]);

        Assert.Equal(2, result1.Count);
        Assert.Equal(result1.Select(x => x.Id), result2.Select(x => x.Id));
    }

    [Fact]
    public void OrderPrivateBoards_AppendsOrphan_WhenListBroken()
    {
        // Main chain: A → B → C. Orphan references a non-existent board.
        var a = B("A");
        var b = B("B", a.Id);
        var c = B("C", b.Id);
        var orphan = B("Orphan", Guid.NewGuid()); // dangling pointer

        var result = LinkedListTraversal.OrderPrivateBoards([orphan, c, b, a]);

        Assert.Equal(4, result.Count);
        Assert.Equal(["A", "B", "C", "Orphan"], result.Select(x => x.Name));
    }

    // =========================================================================
    // OrderPrivateItems
    // =========================================================================
    // The algorithm is O(n²): for each step it scans all items for the one whose
    // PreviousItem equals the current item's Id. Head = PreviousItem == null.

    // --- null / empty ---

    [Fact]
    public void OrderPrivateItems_ReturnsEmpty_WhenNull()
        => Assert.Empty(LinkedListTraversal.OrderPrivateItems(null));

    [Fact]
    public void OrderPrivateItems_ReturnsEmpty_WhenEmptyCollection()
        => Assert.Empty(LinkedListTraversal.OrderPrivateItems([]));

    // --- single item ---

    [Fact]
    public void OrderPrivateItems_ReturnsSingleItem()
    {
        var item = I("only");
        var result = LinkedListTraversal.OrderPrivateItems([item]);
        Assert.Single(result);
        Assert.Equal(item.Id, result[0].Id);
    }

    // --- 2 items ---

    [Fact]
    public void OrderPrivateItems_TwoItems_ForwardInput()
    {
        var first = I("first");
        var second = I("second", first.Id);

        var result = LinkedListTraversal.OrderPrivateItems([first, second]);

        Assert.Equal(["first", "second"], result.Select(x => x.Name));
    }

    [Fact]
    public void OrderPrivateItems_TwoItems_ReversedInput()
    {
        var first = I("first");
        var second = I("second", first.Id);

        var result = LinkedListTraversal.OrderPrivateItems([second, first]);

        Assert.Equal(["first", "second"], result.Select(x => x.Name));
    }

    // --- 3–6 items, forward and reversed input ---

    public static TheoryData<ItemDto[], string[]> ItemChainData()
    {
        var data = new TheoryData<ItemDto[], string[]>();
        for (int n = 3; n <= 6; n++)
        {
            var items = ItemChain(n);
            var expected = Enumerable.Range(0, n).Select(i => i.ToString()).ToArray();

            data.Add([.. items], expected);            // forward
            data.Add([.. items.Reverse()], expected);  // reversed
        }
        return data;
    }

    [Theory]
    [MemberData(nameof(ItemChainData))]
    public void OrderPrivateItems_ReturnsCorrectOrder(ItemDto[] input, string[] expected)
    {
        var result = LinkedListTraversal.OrderPrivateItems(input);
        Assert.Equal(expected, result.Select(x => x.Name));
    }

    // --- large shuffled datasets (snapshot style) ---
    // The expected order (snapshot) is captured from the ordered chain before shuffling.
    // A fixed seed makes each run deterministic.

    [Theory]
    [InlineData(40, 42)]
    [InlineData(50, 1337)]
    [InlineData(60, 99)]
    public void OrderPrivateItems_LargeShuffledDataset_MatchesSnapshot(int n, int seed)
    {
        var items = ItemChain(n);
        var snapshot = items.Select(x => x.Id).ToArray(); // ordered IDs = the snapshot

        var result = LinkedListTraversal.OrderPrivateItems(Shuffle(items, seed));

        Assert.Equal(n, result.Count);
        Assert.Equal(snapshot, result.Select(x => x.Id));
    }

    [Fact]
    public void OrderPrivateItems_MultipleDanglingPointers_IsDeterministic()
    {
        // Two independent items each pointing to a different deleted predecessor.
        // Neither has PreviousItem == null, so both qualify as head candidates.
        // Output must be identical regardless of input order.
        var a = I("A"); a.PreviousItem = Guid.NewGuid();
        var b = I("B"); b.PreviousItem = Guid.NewGuid();

        var result1 = LinkedListTraversal.OrderPrivateItems([a, b]);
        var result2 = LinkedListTraversal.OrderPrivateItems([b, a]);

        Assert.Equal(2, result1.Count);
        Assert.Equal(result1.Select(x => x.Id), result2.Select(x => x.Id));
    }

    [Fact]
    public void OrderPrivateItems_AppendsOrphan_WhenListBroken()
    {
        // Main chain: A → B → C. Orphan references a non-existent item.
        var a = I("A");
        var b = I("B", a.Id);
        var c = I("C", b.Id);
        var orphan = I("Orphan", Guid.NewGuid()); // dangling pointer

        var result = LinkedListTraversal.OrderPrivateItems([orphan, c, b, a]);

        Assert.Equal(4, result.Count);
        Assert.Equal(["A", "B", "C", "Orphan"], result.Select(x => x.Name));
    }

    // --- corrupted data ---

    [Fact]
    public void OrderPrivateItems_FallsBack_WhenNoHead()
    {
        // Full cycle: no item has PreviousItem == null
        var a = I("A");
        var b = I("B", a.Id);
        var c = I("C", b.Id);
        a.PreviousItem = c.Id; // closes the cycle; no head exists

        var result = LinkedListTraversal.OrderPrivateItems([a, b, c]);

        var ids = result.Select(x => x.Id).ToHashSet();
        Assert.Equal(3, result.Count);
        Assert.Contains(a.Id, ids);
        Assert.Contains(b.Id, ids);
        Assert.Contains(c.Id, ids);
    }

    [Fact]
    public void OrderPrivateItems_TreatsDanglingPreviousAsHead()
    {
        // A's predecessor was deleted — no item has PreviousItem == null,
        // but A's pointer is dangling so it should be recognised as the head.
        var a = I("A"); a.PreviousItem = Guid.NewGuid(); // deleted predecessor
        var b = I("B", a.Id);
        var c = I("C", b.Id);

        var result = LinkedListTraversal.OrderPrivateItems([c, b, a]);

        Assert.Equal(["A", "B", "C"], result.Select(x => x.Name));
    }
}
