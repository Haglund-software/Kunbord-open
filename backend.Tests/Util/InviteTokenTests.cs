using backend.Util;
using Xunit;
using backend.Features;

namespace backend.Tests.Util;

public class InviteTokenTests
{
    [Fact]
    public void GenerateToken_ProducesUniqueValues()
    {
        var tokens = Enumerable.Range(0, 100).Select(_ => InviteToken.GenerateToken()).ToHashSet();
        Assert.Equal(100, tokens.Count);
    }

    [Fact]
    public void Matches_ReturnsTrue_ForValidToken()
    {
        var token = InviteToken.GenerateToken();
        var hash = InviteToken.HashToken(token);
        Assert.True(InviteToken.Matches(hash, token));
    }

    [Fact]
    public void Matches_ReturnsFalse_ForWrongToken()
    {
        var token = InviteToken.GenerateToken();
        var hash = InviteToken.HashToken(token);
        Assert.False(InviteToken.Matches(hash, InviteToken.GenerateToken()));
    }

    [Fact]
    public void Matches_ReturnsFalse_WhenTokenExceedsMaxLength()
    {
        var token = InviteToken.GenerateToken();
        var hash = InviteToken.HashToken(token);
        var tooLong = new string('a', InviteToken.MaxLength + 1);
        Assert.False(InviteToken.Matches(hash, tooLong));
    }
}
