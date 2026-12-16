using backend.Data;
using backend.Models;
using backend.Services;
using Microsoft.EntityFrameworkCore;
using ZiggyCreatures.Caching.Fusion;

namespace backend.Features;

/// <summary>
/// Board reads and their cache. The public methods are the cached entry points. The database work is in the
/// private <see cref="QueryOnly"/> class.
/// </summary>
public sealed class BoardQuery(IFusionCache cache, DataContext context, ICryptoService crypto)
{
    private readonly QueryOnly _db = new(context, crypto);

    private static string BoardDetailsKey(Guid workspaceId) => $"board-details:{workspaceId}";
    private static readonly TimeSpan BoardDetailsTtl = TimeSpan.FromMinutes(30);

    public Task<IEnumerable<BoardSummaryDto>> GetBoardDetailsAsync(Guid workspaceId, CancellationToken ct = default) =>
        cache.GetOrSetAsync<IEnumerable<BoardSummaryDto>>(
            BoardDetailsKey(workspaceId),
            (_, token) => _db.FetchBoardDetailsFromDbAsync(workspaceId, token),
            options => options.SetDuration(BoardDetailsTtl).KeepInMemoryOnly(),
            token: ct
        ).AsTask();

    public Task InvalidateBoardDetailsAsync(Guid workspaceId, CancellationToken ct = default) =>
        cache.RemoveAsync(BoardDetailsKey(workspaceId), token: ct).AsTask();

    public Task<int> GetBoardCountAsync(Guid workspaceId, CancellationToken ct = default) =>
        _db.GetBoardCountAsync(workspaceId, ct);

    /// <summary>
    /// Decrypted names of the newest <paramref name="count"/> items on a board of the workspace, newest first.
    /// Item ids are UUIDv7, so id order is creation order. Not cached: it is read once per AI item draft, which
    /// is rate limited.
    /// </summary>
    public Task<List<string>> GetRecentItemNamesAsync(
        Guid workspaceId,
        Guid boardId,
        int count,
        CancellationToken ct = default) =>
        _db.GetRecentItemNamesAsync(workspaceId, boardId, count, ct);

    /// <summary>
    /// The only class that talks to the database for boards. A Dapper version replaces these bodies.
    /// </summary>
    private sealed class QueryOnly(DataContext context, ICryptoService crypto)
    {
        public async Task<IEnumerable<BoardSummaryDto>> FetchBoardDetailsFromDbAsync(Guid workspaceId, CancellationToken ct)
        {
            var dataKey = await context.Workspaces
                .AsNoTracking()
                .Where(w => w.Id == workspaceId)
                .Select(w => w.DataKey)
                .FirstOrDefaultAsync(ct) ?? [];

            var boardData = await context.Boards
                .AsNoTracking()
                .Where(b => b.WorkspaceId == workspaceId)
                .Select(b => new
                {
                    b.Id,
                    b.Name,
                    b.Description,
                    b.PreviousBoard,
                    Color = b.Color != null ? new ColorDto { Id = b.Color.Id, Name = b.Color.Name, HexCode = b.Color.HexCode } : null,
                    ItemCount = b.Items!.Count()
                })
                .ToListAsync(ct);

            var decryptedBoards = boardData.Select(b => new BoardDto
            {
                Id = b.Id,
                Name = crypto.Decrypt(b.Name, dataKey),
                Description = b.Description != null ? crypto.Decrypt(b.Description, dataKey) : null,
                PreviousBoard = b.PreviousBoard,
                BoardColor = b.Color,
                Items = [],
            }).ToList();

            var orderedBoards = LinkedListTraversal.OrderPrivateBoards(decryptedBoards);
            var itemCounts = boardData.ToDictionary(x => x.Id, x => x.ItemCount);

            return orderedBoards.Select(b => new BoardSummaryDto
            {
                Id = b.Id,
                Name = b.Name,
                Description = b.Description,
                PreviousBoard = b.PreviousBoard,
                BoardColor = b.BoardColor,
                ItemCount = itemCounts[b.Id]
            });
        }

        public async Task<int> GetBoardCountAsync(Guid workspaceId, CancellationToken ct) =>
            await context.Boards
                .AsNoTracking()
                .Where(b => b.WorkspaceId == workspaceId)
                .CountAsync(ct);

        public async Task<List<string>> GetRecentItemNamesAsync(
            Guid workspaceId,
            Guid boardId,
            int count,
            CancellationToken ct)
        {
            var dataKey = await context.Workspaces
                .AsNoTracking()
                .Where(w => w.Id == workspaceId)
                .Select(w => w.DataKey)
                .FirstOrDefaultAsync(ct);
            if (dataKey is null)
                return [];

            var encryptedNames = await context.Items
                .AsNoTracking()
                .Where(i => i.BoardId == boardId && i.Board.WorkspaceId == workspaceId)
                .OrderByDescending(i => i.Id)
                .Take(count)
                .Select(i => i.Name)
                .ToListAsync(ct);

            return [.. encryptedNames.Select(name => crypto.Decrypt(name, dataKey))];
        }
    }
}
