using backend.Data;
using backend.Models;
using backend.Services;
using Microsoft.EntityFrameworkCore;
using ZiggyCreatures.Caching.Fusion;

namespace backend.Features;

/// <summary>
/// Category reads and their cache. The public methods are the cached entry points. The database work is in
/// the private <see cref="QueryOnly"/> class.
/// </summary>
public sealed class CategoryQuery(IFusionCache cache, DataContext context, ICryptoService crypto)
{
    private readonly QueryOnly _db = new(context, crypto);

    private static string CategoriesKey(Guid workspaceId) => $"categories:{workspaceId}";
    private static readonly TimeSpan CategoriesTtl = TimeSpan.FromMinutes(30);

    public Task<IEnumerable<CategoryDto>> GetCategoriesAsync(Guid workspaceId, CancellationToken ct = default) =>
        cache.GetOrSetAsync<IEnumerable<CategoryDto>>(
            CategoriesKey(workspaceId),
            (_, token) => _db.FetchCategoriesFromDbAsync(workspaceId, token),
            options => options.SetDuration(CategoriesTtl).KeepInMemoryOnly(),
            token: ct
        ).AsTask();

    public Task InvalidateCategoriesAsync(Guid workspaceId, CancellationToken ct = default) =>
        cache.RemoveAsync(CategoriesKey(workspaceId), token: ct).AsTask();

    /// <summary>
    /// The only class that talks to the database for categories. A Dapper version replaces these bodies.
    /// </summary>
    private sealed class QueryOnly(DataContext context, ICryptoService crypto)
    {
        public async Task<IEnumerable<CategoryDto>> FetchCategoriesFromDbAsync(Guid workspaceId, CancellationToken ct)
        {
            var dataKey = await context.Workspaces
                .AsNoTracking()
                .Where(w => w.Id == workspaceId)
                .Select(w => w.DataKey)
                .FirstOrDefaultAsync(ct) ?? [];

            var categories = await context.Categories
                .AsNoTracking()
                .Where(c => c.WorkspaceId == workspaceId)
                .Select(c => new { c.Id, c.Name, c.ColorTagId, ItemCount = c.Items != null ? c.Items.Count : 0 })
                .ToListAsync(ct);

            // Materialized: the cache keeps this object, and a lazy Select would decrypt every row again
            // on each cache hit.
            return categories.Select(c => new CategoryDto
            {
                Id = c.Id,
                Name = crypto.Decrypt(c.Name, dataKey),
                ColorTagId = c.ColorTagId,
                ItemCount = c.ItemCount,
            }).ToList();
        }
    }
}
