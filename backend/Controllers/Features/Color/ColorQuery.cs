using backend.Data;
using backend.Models;
using Microsoft.EntityFrameworkCore;
using ZiggyCreatures.Caching.Fusion;

namespace backend.Features;

/// <summary>
/// The colour palette. The public method is the cached entry point. The database work is in the private
/// <see cref="QueryOnly"/> class.
/// </summary>
public sealed class ColorQuery(IFusionCache cache, DataContext context)
{
    private readonly QueryOnly _db = new(context);

    public Task<IEnumerable<ColorDto>> GetColorsAsync(CancellationToken ct = default) =>
        cache.GetOrSetAsync<IEnumerable<ColorDto>>(
            "app-colors",
            (_, token) => _db.FetchColorsFromDbAsync(token),
            options => options.SetDuration(TimeSpan.FromHours(6)).SetFailSafe(true, TimeSpan.FromHours(6)),
            token: ct
        ).AsTask();

    /// <summary>
    /// The only class that talks to the database for colours. A Dapper version replaces this body.
    /// </summary>
    private sealed class QueryOnly(DataContext context)
    {
        public async Task<IEnumerable<ColorDto>> FetchColorsFromDbAsync(CancellationToken ct = default) =>
            await context.Colors
                .AsNoTracking()
                .OrderBy(c => c.Name)
                .Select(c => ColorDto.FromEntity(c))
                .ToListAsync(ct);
    }
}
