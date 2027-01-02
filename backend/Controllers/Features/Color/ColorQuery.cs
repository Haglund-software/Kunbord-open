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
    /// <summary>
    /// Raise the version when <see cref="DefaultColors"/> changes: Redis keeps the old palette for hours after an update,
    /// and a colour that isn't in it is refused.
    /// </summary>
    private const string ColorsKey = "app-colors:v2";

    private readonly QueryOnly _db = new(context);

    public Task<IEnumerable<ColorDto>> GetColorsAsync(CancellationToken ct = default) =>
        cache.GetOrSetAsync<IEnumerable<ColorDto>>(
            ColorsKey,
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
