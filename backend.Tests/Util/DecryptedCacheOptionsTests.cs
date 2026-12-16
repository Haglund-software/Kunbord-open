using backend.Services;
using Microsoft.Extensions.Caching.Distributed;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using Xunit;
using ZiggyCreatures.Caching.Fusion;
using ZiggyCreatures.Caching.Fusion.Serialization.SystemTextJson;

namespace backend.Tests.Util;

public class DecryptedCacheOptionsTests
{
    [Fact]
    public async Task KeepInMemoryOnly_StaysOutOfTheDistributedCache_AndIsStillCached()
    {
        var ct = TestContext.Current.CancellationToken;
        var distributed = new RecordingDistributedCache();
        using var cache = new FusionCache(new FusionCacheOptions());
        cache.SetupDistributedCache(distributed, new FusionCacheSystemTextJsonSerializer());
        var factoryCalls = 0;

        Task<string> Decrypted(FusionCacheFactoryExecutionContext<string> _, CancellationToken __)
        {
            factoryCalls++;
            return Task.FromResult("plain text");
        }

        await cache.GetOrSetAsync<string>("decrypted", Decrypted, o => o.SetDuration(TimeSpan.FromMinutes(1)).KeepInMemoryOnly(), token: ct);
        await cache.GetOrSetAsync<string>("decrypted", Decrypted, o => o.SetDuration(TimeSpan.FromMinutes(1)).KeepInMemoryOnly(), token: ct);

        // A normal entry shows this cache really does write to the distributed level.
        await cache.GetOrSetAsync<string>("normal", (_, _) => Task.FromResult("x"), o => o.SetDuration(TimeSpan.FromMinutes(1)), token: ct);

        Assert.Equal(1, factoryCalls);
        Assert.Contains(distributed.WrittenKeys, key => key.Contains("normal", StringComparison.Ordinal));
        Assert.DoesNotContain(distributed.WrittenKeys, key => key.Contains("decrypted", StringComparison.Ordinal));
    }

    private sealed class RecordingDistributedCache : IDistributedCache
    {
        private readonly MemoryDistributedCache _inner = new(Options.Create(new MemoryDistributedCacheOptions()));

        public List<string> WrittenKeys { get; } = [];

        public byte[]? Get(string key) => _inner.Get(key);
        public Task<byte[]?> GetAsync(string key, CancellationToken token = default) => _inner.GetAsync(key, token);
        public void Refresh(string key) => _inner.Refresh(key);
        public Task RefreshAsync(string key, CancellationToken token = default) => _inner.RefreshAsync(key, token);
        public void Remove(string key) => _inner.Remove(key);
        public Task RemoveAsync(string key, CancellationToken token = default) => _inner.RemoveAsync(key, token);

        public void Set(string key, byte[] value, DistributedCacheEntryOptions options)
        {
            WrittenKeys.Add(key);
            _inner.Set(key, value, options);
        }

        public Task SetAsync(string key, byte[] value, DistributedCacheEntryOptions options, CancellationToken token = default)
        {
            WrittenKeys.Add(key);
            return _inner.SetAsync(key, value, options, token);
        }
    }
}
