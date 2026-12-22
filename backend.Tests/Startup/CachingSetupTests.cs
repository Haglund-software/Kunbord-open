using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using backend.Startup;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.Caching.Distributed;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using ZiggyCreatures.Caching.Fusion;

namespace backend.Tests.Startup;

/// <summary>Redis is optional: the cache works without a <c>REDIS_URL</c>, and while the Redis it names is down.</summary>
public class CachingSetupTests
{
    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData(" ")]
    public async Task WithoutRedisUrl_CachesInMemory(string? redisUrl)
    {
        var ct = TestContext.Current.CancellationToken;
        await using var app = Build(redisUrl);
        var cache = app.Services.GetRequiredService<IFusionCache>();

        Assert.Null(app.Services.GetService<IDistributedCache>());
        Assert.False(cache.HasDistributedCache);
        Assert.False(cache.HasBackplane);

        Assert.Equal("first", await ReadAsync(cache, "key", "first", ct));
        Assert.Equal("first", await ReadAsync(cache, "key", "second", ct));
        await cache.RemoveAsync("key", token: ct);
        Assert.Equal("third", await ReadAsync(cache, "key", "third", ct));
    }

    [Fact]
    public async Task WhileRedisIsDown_ReadsAndRemovalsStillWork_WithoutWaitingForIt()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var app = Build($"127.0.0.1:{UnusedPort()}");
        var cache = app.Services.GetRequiredService<IFusionCache>();
        Assert.True(cache.HasDistributedCache);

        // The first read waits for the connection attempt.
        Assert.Equal("first", await ReadAsync(cache, "key", "first", ct));

        // Each of these took about five seconds with the Redis client's default backlog.
        var stopwatch = Stopwatch.StartNew();
        await cache.RemoveAsync("key", token: ct);
        Assert.Equal("second", await ReadAsync(cache, "key", "second", ct));
        Assert.Equal("other", await ReadAsync(cache, "other", "other", ct));
        Assert.InRange(stopwatch.Elapsed, TimeSpan.Zero, TimeSpan.FromSeconds(3));
    }

    private static async Task<string> ReadAsync(IFusionCache cache, string key, string value, CancellationToken ct) =>
        await cache.GetOrSetAsync<string>(key, (_, _) => Task.FromResult(value), token: ct);

    private static WebApplication Build(string? redisUrl)
    {
        var builder = WebApplication.CreateBuilder();
        builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?> { ["REDIS_URL"] = redisUrl });
        return builder.AddKunbordCaching().Build();
    }

    private static int UnusedPort()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        return ((IPEndPoint)listener.LocalEndpoint).Port;
    }
}
