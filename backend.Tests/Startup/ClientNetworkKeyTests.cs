using System.Net;
using backend.Startup;
using Xunit;

namespace backend.Tests.Startup;

/// <summary>What the per-address rate limits count a client by.</summary>
public class ClientNetworkKeyTests
{
    [Theory]
    [InlineData("203.0.113.7", "203.0.113.7")]
    [InlineData("::ffff:203.0.113.7", "203.0.113.7")]
    [InlineData("2001:db8:1:2:aaaa:bbbb:cccc:dddd", "2001:db8:1:2::/64")]
    public void Clients_AreCountedByTheirAddress_OrTheirIPv6Network(string address, string key) =>
        Assert.Equal(key, ServiceSetup.ClientNetworkKey(IPAddress.Parse(address)));

    [Fact]
    public void IPv6Addresses_InOneNetwork_ShareALimit_AndOtherNetworksDoNot()
    {
        var first = ServiceSetup.ClientNetworkKey(IPAddress.Parse("2001:db8:1:2::1"));

        Assert.Equal(first, ServiceSetup.ClientNetworkKey(IPAddress.Parse("2001:db8:1:2:ffff::9")));
        Assert.NotEqual(first, ServiceSetup.ClientNetworkKey(IPAddress.Parse("2001:db8:1:3::1")));
    }

    [Fact]
    public void AnUnknownAddress_HasItsOwnKey() =>
        Assert.Equal("unknown", ServiceSetup.ClientNetworkKey(null));
}
