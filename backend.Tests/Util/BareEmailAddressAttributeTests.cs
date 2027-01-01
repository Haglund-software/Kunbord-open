using backend.Features;
using Xunit;

namespace backend.Tests.Util;

/// <summary>Which email addresses an account can get. The endpoints that check it are in the integration tests.</summary>
public class BareEmailAddressAttributeTests
{
    [Theory]
    [InlineData("person@example.com")]
    [InlineData("  Person@Example.com ")]
    [InlineData("first.last+kunbord@mail.example.co.uk")]
    [InlineData("o'brien_1@example.com")]
    [InlineData("blåbær@example.no")]
    [InlineData("person@bücher.example")]
    [InlineData("person@xn--bcher-kva.example")]
    [InlineData("person@localhost")]
    [InlineData(null)]
    public void AnAddress_IsAccepted(string? email) => Assert.True(new BareEmailAddressAttribute().IsValid(email));

    [Theory]
    [InlineData("Your account is locked <person@example.com>")]
    [InlineData("<person@example.com>")]
    [InlineData("\"Kunbord\" <person@example.com>")]
    [InlineData("person@example.com (Kunbord)")]
    [InlineData("person@example.com, other@example.com")]
    [InlineData("person@example.com\r\nBcc: other@example.com")]
    [InlineData("person @example.com")]
    [InlineData("person")]
    [InlineData("")]
    public void AnythingMore_IsRefused(string email) => Assert.False(new BareEmailAddressAttribute().IsValid(email));

    /// <summary>
    /// The length limit on the property doesn't keep this check from running, and the text can be as long as a request.
    /// </summary>
    [Fact]
    public void ATextTooLongForAnAddress_IsRefusedWithoutParsingIt()
    {
        var check = new BareEmailAddressAttribute();
        var longest = $"{new string('a', 244)}@example.com";
        Assert.True(check.IsValid(longest));
        Assert.False(check.IsValid($"a{longest}"));

        // Parsing this one takes about 30 times its size in memory.
        var hostile = $" <{string.Concat(Enumerable.Repeat("@a,", 300_000))}:a@b.c>";
        var before = GC.GetAllocatedBytesForCurrentThread();
        Assert.False(check.IsValid(hostile));
        Assert.InRange(GC.GetAllocatedBytesForCurrentThread() - before, 0, 100_000);
    }
}
