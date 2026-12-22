using backend.Startup;
using backend.Tests.Integration.Fixtures;
using Microsoft.Extensions.Caching.Distributed;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace backend.Tests.Integration.Infrastructure;

[Collection(IntegrationTestCollection.Name)]
public class StartupWarmupTests(PostgresIntegrationFixture fixture)
{
    [Fact]
    public async Task RedisIsDown_TheReplicaStillBecomesReady()
    {
        var ct = TestContext.Current.CancellationToken;
        var services = fixture.Factory.Services;
        var redis = new UnreachableCache();
        var readiness = new StartupReadiness();
        using var warmup = new StartupWarmupService(
            new ScopesWithCache(services.GetRequiredService<IServiceScopeFactory>(), redis),
            services.GetRequiredService<IHostApplicationLifetime>(),
            readiness,
            NullLogger<StartupWarmupService>.Instance);

        await warmup.StartAsync(ct);
        await warmup.ExecuteTask!.WaitAsync(TimeSpan.FromSeconds(30), ct);

        Assert.True(readiness.IsReady);
        Assert.Equal(1, redis.Reads);
    }

    /// <summary>The app's own scopes, with <paramref name="cache"/> as the distributed cache.</summary>
    private sealed class ScopesWithCache(IServiceScopeFactory inner, IDistributedCache cache) : IServiceScopeFactory
    {
        public IServiceScope CreateScope() => new Scope(inner.CreateScope(), cache);

        private sealed class Scope(IServiceScope inner, IDistributedCache cache)
            : IServiceScope, IServiceProvider, IAsyncDisposable
        {
            public IServiceProvider ServiceProvider => this;

            public object? GetService(Type serviceType) =>
                serviceType == typeof(IDistributedCache) ? cache : inner.ServiceProvider.GetService(serviceType);

            public void Dispose() => inner.Dispose();

            // Some scoped services can only be disposed asynchronously.
            public ValueTask DisposeAsync() => ((IAsyncDisposable)inner).DisposeAsync();
        }
    }

    private sealed class UnreachableCache : IDistributedCache
    {
        public int Reads { get; private set; }

        public Task<byte[]?> GetAsync(string key, CancellationToken token = default)
        {
            Reads++;
            throw new InvalidOperationException("Redis is down");
        }

        public byte[]? Get(string key) => throw new NotSupportedException();
        public void Refresh(string key) => throw new NotSupportedException();
        public Task RefreshAsync(string key, CancellationToken token = default) => throw new NotSupportedException();
        public void Remove(string key) => throw new NotSupportedException();
        public Task RemoveAsync(string key, CancellationToken token = default) => throw new NotSupportedException();
        public void Set(string key, byte[] value, DistributedCacheEntryOptions options) => throw new NotSupportedException();
        public Task SetAsync(string key, byte[] value, DistributedCacheEntryOptions options, CancellationToken token = default) =>
            throw new NotSupportedException();
    }
}
