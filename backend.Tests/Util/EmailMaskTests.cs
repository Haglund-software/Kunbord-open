using backend.Features;
using Xunit;

namespace backend.Tests.Util;

public class EmailMaskTests
{
    [Theory]
    [InlineData("vegard@provider.com", "v****@provider.com")]
    [InlineData("v@provider.com", "v****@provider.com")]
    [InlineData("a.very.long.address+tag@mail.example.co.uk", "a****@mail.example.co.uk")]
    [InlineData("\"odd@name\"@provider.com", "\"****@provider.com")]
    public void Mask_KeepsTheFirstLetterAndTheProvider_AndHidesTheLength(string email, string expected) =>
        Assert.Equal(expected, EmailMask.Mask(email));
}
