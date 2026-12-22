using System.Text.Json;
using StackExchange.Redis;
using ZiggyCreatures.Caching.Fusion;
using ZiggyCreatures.Caching.Fusion.Backplane.StackExchangeRedis;
using ZiggyCreatures.Caching.Fusion.Serialization.SystemTextJson;

namespace backend.Startup;

public static class CachingSetup
{
    /// <summary>
    /// FusionCache with an in-memory L1. When <c>REDIS_URL</c> is set, Redis is added as the shared L2
    /// and as a backplane, so a write on one replica evicts the entry from every replica's L1
    /// instead of leaving it stale until the entry expires. The app also works while that Redis is down.
    /// </summary>
    public static WebApplicationBuilder AddKunbordCaching(this WebApplicationBuilder builder)
    {
        // https://github.com/ZiggyCreatures/FusionCache?tab=readme-ov-file#-quick-start
        var fusionCache = builder.Services.AddFusionCache()
            // Bump when cached payloads change shape: entries under the old prefix are never read again and
            // expire in Redis on their own. "u3": workspace lists no longer carry plan limits or the owner id.
            .WithOptions(o => o.CacheKeyPrefix = "u3:")
            .WithDefaultEntryOptions(o =>
            {
                o.Duration = TimeSpan.FromMinutes(10);
                o.IsFailSafeEnabled = true;
                o.FailSafeMaxDuration = TimeSpan.FromHours(1);
                o.FailSafeThrottleDuration = TimeSpan.FromSeconds(30);
                o.DistributedCacheSoftTimeout = TimeSpan.FromMilliseconds(100);
                o.DistributedCacheHardTimeout = TimeSpan.FromMilliseconds(500);
            })
            .WithSerializer(new FusionCacheSystemTextJsonSerializer(new JsonSerializerOptions
            {
                IncludeFields = true
            }));

        var redisOptions = ReadRedisOptions(builder.Configuration);
        if (redisOptions is null)
            return builder;

        builder.Services.AddStackExchangeRedisCache(o => o.ConfigurationOptions = redisOptions.Clone());
        fusionCache
            .WithRegisteredDistributedCache()
            .WithBackplane(new RedisBackplane(new RedisBackplaneOptions
            {
                ConfigurationOptions = redisOptions.Clone()
            }));

        return builder;
    }

    public static WebApplication LogCacheMode(this WebApplication app)
    {
        if (string.IsNullOrWhiteSpace(app.Configuration["REDIS_URL"]))
            app.Logger.LogInformation("REDIS_URL is not set: caching in memory only");

        return app;
    }

    private static ConfigurationOptions? ReadRedisOptions(IConfiguration configuration)
    {
        var redisUrl = configuration["REDIS_URL"];
        if (string.IsNullOrWhiteSpace(redisUrl))
            return null;

        // The first cache read waits for the connection. A connectTimeout in REDIS_URL comes later, so it wins.
        var options = ConfigurationOptions.Parse($"connectTimeout=2000,{redisUrl}");
        // While Redis is down, fail its commands at once and reconnect in the background. By default each one waits
        // about five seconds first, and so does the request that sent it. FusionCache falls back to memory and the
        // database, and repeats failed removals once Redis is back. Its AllowBackgroundDistributedCacheOperations
        // would hide the wait too, but then a read right after a write can bring the old value back from Redis.
        options.AbortOnConnectFail = false;
        options.BacklogPolicy = BacklogPolicy.FailFast;

        var username = configuration["REDIS_USERNAME"];
        var password = configuration["REDIS_PASSWORD"];
        if (!string.IsNullOrWhiteSpace(username) || !string.IsNullOrWhiteSpace(password))
        {
            options.User = username;
            options.Password = password;
        }

        return options;
    }
}
