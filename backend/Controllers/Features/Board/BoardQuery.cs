using System.Linq.Expressions;
using backend.Data;
using backend.Models;
using backend.Services;
using backend.Util;
using Microsoft.EntityFrameworkCore;
using ZiggyCreatures.Caching.Fusion;

namespace backend.Features;

/// <summary>
/// Board reads and their cache. Only the board details are cached; the other public methods read the database every
/// time. The database work is in the private <see cref="QueryOnly"/> class.
/// </summary>
public sealed class BoardQuery(IFusionCache cache, DataContext context, ICryptoService crypto)
{
    private readonly QueryOnly _db = new(context, crypto);

    private static string BoardDetailsKey(Guid workspaceId) => $"board-details:{workspaceId}";
    private static readonly TimeSpan BoardDetailsTtl = TimeSpan.FromMinutes(30);

    public Task<List<BoardSummaryDto>> GetBoardDetailsAsync(Guid workspaceId, CancellationToken ct = default) =>
        cache.GetOrSetAsync<List<BoardSummaryDto>>(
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
    /// The workspace's boards in order, without their items or item counts, so only a change to a board itself
    /// makes the list outdated. Not cached: it is one small indexed read.
    /// </summary>
    public Task<List<BoardHeaderDto>> GetBoardNamesAsync(
        Guid workspaceId, byte[] dataKey, CancellationToken ct = default) =>
        _db.GetBoardNamesAsync(workspaceId, dataKey, ct);

    /// <summary>
    /// One board's items in order, or null when the board isn't in the workspace. Not cached: every item change
    /// would have to evict it.
    /// </summary>
    /// <param name="memberIds">Current members, or null in a private workspace, which shows no assignee.</param>
    public Task<List<ItemDto>?> GetBoardItemsAsync(
        Guid workspaceId,
        Guid boardId,
        byte[] dataKey,
        IReadOnlySet<Guid>? memberIds,
        CancellationToken ct = default) =>
        _db.GetBoardItemsAsync(workspaceId, boardId, dataKey, memberIds, ct);

    /// <summary>Every board in order, each with its items in order. Not cached, like the two above.</summary>
    /// <param name="memberIds">Current members, or null in a private workspace, which shows no assignee.</param>
    public Task<List<BoardDto>> GetBoardsWithItemsAsync(
        Guid workspaceId,
        byte[] dataKey,
        IReadOnlySet<Guid>? memberIds,
        CancellationToken ct = default) =>
        _db.GetBoardsWithItemsAsync(workspaceId, dataKey, memberIds, ct);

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
        public async Task<List<BoardSummaryDto>> FetchBoardDetailsFromDbAsync(Guid workspaceId, CancellationToken ct)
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

            return LinkedListTraversal.OrderPrivateBoards(boardData.Select(b => new BoardSummaryDto
            {
                Id = b.Id,
                Name = crypto.Decrypt(b.Name, dataKey),
                Description = b.Description != null ? crypto.Decrypt(b.Description, dataKey) : null,
                PreviousBoard = b.PreviousBoard,
                BoardColor = b.Color,
                ItemCount = b.ItemCount,
            }).ToList());
        }

        public async Task<int> GetBoardCountAsync(Guid workspaceId, CancellationToken ct) =>
            await context.Boards
                .AsNoTracking()
                .Where(b => b.WorkspaceId == workspaceId)
                .CountAsync(ct);

        public async Task<List<BoardHeaderDto>> GetBoardNamesAsync(
            Guid workspaceId, byte[] dataKey, CancellationToken ct)
        {
            var boards = await context.Boards
                .AsNoTracking()
                .Where(b => b.WorkspaceId == workspaceId)
                .Select(b => new
                {
                    b.Id,
                    b.Name,
                    b.Description,
                    b.PreviousBoard,
                    Color = b.Color != null
                        ? new ColorDto { Id = b.Color.Id, Name = b.Color.Name, HexCode = b.Color.HexCode }
                        : null,
                })
                .ToListAsync(ct);

            return LinkedListTraversal.OrderPrivateBoards(boards.Select(b => new BoardHeaderDto
            {
                Id = b.Id,
                Name = crypto.Decrypt(b.Name, dataKey),
                Description = b.Description != null ? crypto.Decrypt(b.Description, dataKey) : null,
                PreviousBoard = b.PreviousBoard,
                BoardColor = b.Color,
            }).ToList());
        }

        public async Task<List<ItemDto>?> GetBoardItemsAsync(
            Guid workspaceId,
            Guid boardId,
            byte[] dataKey,
            IReadOnlySet<Guid>? memberIds,
            CancellationToken ct)
        {
            // From the board, so an empty board and one that isn't in the workspace can be told apart.
            var board = await context.Boards
                .AsNoTracking()
                .Where(b => b.Id == boardId && b.WorkspaceId == workspaceId)
                .Select(b => new { Items = b.Items!.AsQueryable().Select(ToItemRow).ToList() })
                .FirstOrDefaultAsync(ct);

            return board is null ? null : OrderedItems(board.Items, dataKey, memberIds);
        }

        public async Task<List<BoardDto>> GetBoardsWithItemsAsync(
            Guid workspaceId,
            byte[] dataKey,
            IReadOnlySet<Guid>? memberIds,
            CancellationToken ct)
        {
            var boards = await GetBoardNamesAsync(workspaceId, dataKey, ct);
            if (boards.Count == 0)
                return [];

            var items = await context.Items
                .AsNoTracking()
                .Where(i => i.Board.WorkspaceId == workspaceId)
                .Select(ToItemRow)
                .ToListAsync(ct);
            var itemsByBoardId = items.ToLookup(i => i.BoardId);

            return [.. boards.Select(b => new BoardDto
            {
                Id = b.Id,
                Name = b.Name,
                Description = b.Description,
                PreviousBoard = b.PreviousBoard,
                BoardColor = b.BoardColor,
                Items = OrderedItems(itemsByBoardId[b.Id], dataKey, memberIds),
            })];
        }

        /// <summary>What a board shows of an item, still encrypted and with the real assignee.</summary>
        private sealed record ItemRow(
            Guid Id,
            string Name,
            string Description,
            ItemPriority Priority,
            Guid? PreviousItem,
            Guid BoardId,
            Guid? CategoryId,
            Guid? AssigneeUserId);

        private static readonly Expression<Func<Item, ItemRow>> ToItemRow = i => new ItemRow(
            i.Id, i.Name, i.Description, i.Priority, i.PreviousItem, i.BoardId, i.CategoryId, i.AssigneeUserId);

        /// <summary>
        /// One board's items, decrypted and in order. Private workspaces (<paramref name="memberIds"/> null) show no
        /// assignees; shared ones hide former members' ids.
        /// </summary>
        private List<ItemDto> OrderedItems(
            IEnumerable<ItemRow> items, byte[] dataKey, IReadOnlySet<Guid>? memberIds) =>
            LinkedListTraversal.OrderPrivateItems(items.Select(i => new ItemDto
            {
                Id = i.Id,
                Name = crypto.Decrypt(i.Name, dataKey),
                Description = crypto.Decrypt(i.Description, dataKey),
                Priority = i.Priority,
                PreviousItem = i.PreviousItem,
                BoardId = i.BoardId,
                CategoryId = i.CategoryId,
                AssigneeUserId = memberIds is null ? null : FormerMembers.Visible(i.AssigneeUserId, memberIds),
                AssigneeIsFormer = memberIds is not null && FormerMembers.IsFormer(i.AssigneeUserId, memberIds),
            }).ToList());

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
