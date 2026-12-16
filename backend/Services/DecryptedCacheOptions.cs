using ZiggyCreatures.Caching.Fusion;

namespace backend.Services;

public static class DecryptedCacheOptions
{
    /// <summary>
    /// For cache entries that hold decrypted workspace content: keeps them in this process's memory and out of
    /// Redis, so a Redis dump exposes none of what the database encryption protects.
    /// Backplane notifications are skipped too, otherwise one replica filling its cache would evict the same
    /// entry on every other replica. Explicit <c>RemoveAsync</c> calls still reach all replicas.
    /// </summary>
    public static FusionCacheEntryOptions KeepInMemoryOnly(this FusionCacheEntryOptions options) =>
        options.SetSkipDistributedCache(true, true);
}
