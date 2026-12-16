using backend.Util;
using Xunit;

namespace backend.Tests.Util;

public class EnumerableExtensionsTests
{
    [Fact]
    public void MaxOrZero_EmptyList_ReturnsZero()
    {
        IReadOnlyCollection<int> counts = [];

        Assert.Equal(0, counts.MaxOrZero());
    }

    [Fact]
    public void MaxOrZero_NonEmptyList_ReturnsMax()
    {
        IReadOnlyCollection<int> counts = [2, 7, 3];

        Assert.Equal(7, counts.MaxOrZero());
    }
}
