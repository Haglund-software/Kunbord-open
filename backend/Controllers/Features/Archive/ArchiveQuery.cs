using backend.Data;
using backend.Models;
using backend.Services;
using Microsoft.EntityFrameworkCore;
using ZiggyCreatures.Caching.Fusion;

namespace backend.Features;

/// <summary>
/// Archive reads and their cache. The public methods are the cached entry points. The database work is in the
/// private <see cref="QueryOnly"/> class.
/// </summary>
public sealed class ArchiveQuery(IFusionCache cache, DataContext context, ICryptoService crypto)
{
    private readonly QueryOnly _db = new(context, crypto);

    private static string ArchiveItemsKey(Guid workspaceId) => $"archive-items:{workspaceId}";
    private static readonly TimeSpan ArchiveItemsTtl = TimeSpan.FromMinutes(30);

    public Task<IEnumerable<ArchivedItemDto>> GetArchivedItemsAsync(
        Guid workspaceId,
        CancellationToken ct = default) =>
        cache.GetOrSetAsync<IEnumerable<ArchivedItemDto>>(
            ArchiveItemsKey(workspaceId),
            (_, token) => _db.FetchArchivedItemsFromDbAsync(workspaceId, token),
            options => options.SetDuration(ArchiveItemsTtl).KeepInMemoryOnly(),
            token: ct
        ).AsTask();

    public Task InvalidateArchivedItemsAsync(Guid workspaceId, CancellationToken ct = default) =>
        cache.RemoveAsync(ArchiveItemsKey(workspaceId), token: ct).AsTask();

    /// <summary>
    /// The only class that talks to the database for the archive. A Dapper version replaces these bodies.
    /// </summary>
    private sealed class QueryOnly(DataContext context, ICryptoService crypto)
    {
        public async Task<IEnumerable<ArchivedItemDto>> FetchArchivedItemsFromDbAsync(
            Guid workspaceId,
            CancellationToken ct)
        {
            var dataKey = await context.Workspaces
                .AsNoTracking()
                .Where(w => w.Id == workspaceId)
                .Select(w => w.DataKey)
                .FirstOrDefaultAsync(ct);

            if (dataKey == null)
                return [];

            var archiveId = await context.WorkspaceArchives
                .AsNoTracking()
                .Where(a => a.WorkspaceId == workspaceId)
                .Select(a => (Guid?)a.Id)
                .FirstOrDefaultAsync(ct);

            if (archiveId is null)
                return [];

            var rows = await context.ArchivedItems
                .AsNoTracking()
                .Where(i => i.ArchiveId == archiveId.Value)
                .OrderByDescending(i => i.ArchivedAt)
                .ThenByDescending(i => i.Id)
                .Select(i => new
                {
                    i.Id,
                    i.Name,
                    i.Description,
                    i.Priority,
                    i.CategoryId,
                    i.AssigneeUserId,
                    i.SourceBoardName,
                    i.ArchivedByUserId,
                    i.ArchivedAt,
                })
                .ToListAsync(ct);

            // Materialized: the cache keeps this object, and a lazy Select would decrypt every row again
            // on each cache hit.
            return rows.Select(i => new ArchivedItemDto
            {
                Id = i.Id,
                Name = crypto.Decrypt(i.Name, dataKey),
                Description = crypto.Decrypt(i.Description, dataKey),
                Priority = i.Priority,
                CategoryId = i.CategoryId,
                AssigneeUserId = i.AssigneeUserId,
                SourceBoardName = i.SourceBoardName == null
                    ? null
                    : crypto.Decrypt(i.SourceBoardName, dataKey),
                ArchivedByUserId = i.ArchivedByUserId,
                ArchivedAt = i.ArchivedAt,
            }).ToList();
        }
    }
}
