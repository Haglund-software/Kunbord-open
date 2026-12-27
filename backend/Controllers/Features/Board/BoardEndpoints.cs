using System.ComponentModel.DataAnnotations;
using backend.Authorization;
using backend.Data;
using backend.Models;
using backend.Services;
using backend.SignalR;
using backend.Util;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using NpgsqlTypes;
using backend.Controllers;

namespace backend.Features;

[ApiController]
[Route("api/Board")]
public class BoardEndpoints : WorkspaceScopedController
{
    private readonly DataContext _context;
    private readonly WorkspaceQuery _workspaceQuery;
    private readonly BoardQuery _boardQuery;
    private readonly CategoryQuery _categoryQuery;
    private readonly ArchiveQuery _archiveQuery;
    private readonly ColorQuery _colorQuery;
    private readonly ItemArchiver _itemArchiver;
    private readonly ICryptoService _crypto;
    private readonly IWorkspaceRealtimeNotifier _realtime;
    private readonly IWorkspaceActivityLog _activityLog;
    private readonly ILogger<BoardEndpoints> _logger;

    public BoardEndpoints(
        DataContext context,
        WorkspaceQuery workspaceQuery,
        BoardQuery boardQuery,
        CategoryQuery categoryQuery,
        ArchiveQuery archiveQuery,
        ColorQuery colorQuery,
        ItemArchiver itemArchiver,
        ICryptoService crypto,
        IWorkspaceRealtimeNotifier realtime,
        IWorkspaceActivityLog activityLog,
        ILogger<BoardEndpoints> logger,
        IWorkspaceAuthorizer workspaceAuthorizer)
        : base(workspaceAuthorizer)
    {
        _logger = logger;
        _context = context;
        _workspaceQuery = workspaceQuery;
        _boardQuery = boardQuery;
        _categoryQuery = categoryQuery;
        _archiveQuery = archiveQuery;
        _colorQuery = colorQuery;
        _itemArchiver = itemArchiver;
        _crypto = crypto;
        _realtime = realtime;
        _activityLog = activityLog;
    }

    /// <summary>
    /// Create default boards for the authenticated user in a workspace based on a template.
    /// </summary>
    [HttpPost("template")]
    [Produces("application/json")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<IEnumerable<BoardDto>>> CreateBoardTemplate(
        [FromBody] CreateBoardTemplateRequest request, CancellationToken ct = default)
    {
        var auth = await AuthorizeAsync(request.WorkspaceId, WorkspaceCapability.ManageBoards, ct);
        if (!auth.Succeeded) return Reject(auth);

        var templateLocale = string.Equals(request.Locale?.Trim(), "no", StringComparison.OrdinalIgnoreCase)
            ? BoardTemplateLocale.No
            : BoardTemplateLocale.En;

        var safeWorkspaceId = request.WorkspaceId;

        var templateId = request.TemplateId?.Trim().ToLowerInvariant();

        var templateRows = templateId switch
        {
            "three" => DatabaseDefaults.GetDefault3Boards(templateLocale),
            "four" => DatabaseDefaults.GetDefault4Boards(templateLocale),
            _ => null
        };

        if (templateRows == null)
            return BadRequest(new { error = "Unknown template id." });

        // Resolve colors before acquiring the transaction lock
        var colors = (await _colorQuery.GetColorsAsync(ct))
            .Where(q => q.Name is "Green" or "Blue" or "Orange" or "Gray")
            .ToDictionary(q => q.Name, q => q);

        var colorMap = new Dictionary<string, ColorDto?>
        {
            ["Backlog"] = colors.GetValueOrDefault("Gray"),
            ["To do"] = colors.GetValueOrDefault("Gray"),
            ["In Progress"] = colors.GetValueOrDefault("Orange"),
            ["Review"] = colors.GetValueOrDefault("Blue"),
            ["Completed"] = colors.GetValueOrDefault("Green"),
        };

        var logging = await _activityLog.PrimeAsync(auth.Member, ct);
        var templateNames = templateRows.Select(r => r.Board.Name).ToList();

        await using var transaction = await _context.Database.BeginTransactionAsync(
            System.Data.IsolationLevel.Serializable, ct);
        try
        {
            // Re-count inside the transaction so concurrent template creates can't both succeed
            var currentBoardCount = await _boardQuery.GetBoardCountAsync(safeWorkspaceId, ct);

            if (currentBoardCount > 0)
            {
                // Workspace already has boards — just mark onboarding complete.
                await _context.WorkspaceSettings
                    .Where(q => q.WorkspaceId == safeWorkspaceId)
                    .ExecuteUpdateAsync(
                        s => s.SetProperty(p => p.CompletedOnboarding, true),
                        cancellationToken: ct);

                // Not tied to the request: the client going away must not leave the old settings cached.
                await transaction.CommitAsync(CancellationToken.None);
                await _workspaceQuery.InvalidateWorkspaceSettingsAsync(safeWorkspaceId, CancellationToken.None);
                await _realtime.NotifyAsync(safeWorkspaceId, WorkspaceRealtimeTopic.BoardData, SignalRConnectionIdToExclude);
                await _realtime.NotifyAsync(safeWorkspaceId, WorkspaceRealtimeTopic.Settings, SignalRConnectionIdToExclude);
                return Ok(Array.Empty<BoardDto>());
            }

            var workspaceSettings = await _context.WorkspaceSettings
                .FirstOrDefaultAsync(u => u.WorkspaceId == safeWorkspaceId, ct);

            if (workspaceSettings == null)
            {
                await transaction.RollbackAsync(ct);
                return BadRequest(new { error = "Workspace has no settings." });
            }

            var dataKey = await _workspaceQuery.GetWorkspaceDataKeyAsync(safeWorkspaceId, ct);
            if (dataKey == null)
            {
                await transaction.RollbackAsync(ct);
                return BadRequest(new { error = "Workspace not found." });
            }

            // Encrypt board names/descriptions; colors use stable English labels (ColorLabelKey)
            foreach (var row in templateRows)
            {
                var board = row.Board;
                var colorLabelKey = row.ColorLabelKey;
                board.WorkspaceId = safeWorkspaceId;
                board.ColorId = colorMap.TryGetValue(colorLabelKey, out var color) && color != null
                    ? color.Id
                    : null;
                board.Description = board.Description != null ? _crypto.Encrypt(board.Description, dataKey) : null;
                board.Name = _crypto.Encrypt(board.Name, dataKey);
            }

            workspaceSettings.CompletedOnboarding = true;
            workspaceSettings.UpdatedAt = DateTime.UtcNow;
            _context.Boards.AddRange(templateRows.Select(r => r.Board));

            if (logging)
                await _activityLog.RecordAsync(
                    auth.Member, WorkspaceLogAction.BoardsCreatedFromTemplate, WorkspaceLogEntityType.Board, null,
                    new NamesLogPayload(templateNames), ct);

            await _context.SaveChangesAsync(ct);

            var boardIds = templateRows.Select(r => r.Board.Id).ToList();
            var persistedById = await _context.Boards
                .AsNoTracking()
                .Include(b => b.Color)
                .Where(b => boardIds.Contains(b.Id))
                .ToDictionaryAsync(b => b.Id, ct);

            // Not tied to the request: the client going away must not leave the old boards cached.
            await transaction.CommitAsync(CancellationToken.None);
            await _workspaceQuery.InvalidateWorkspaceListsForMembersAsync(safeWorkspaceId, CancellationToken.None);
            await _boardQuery.InvalidateBoardDetailsAsync(safeWorkspaceId, CancellationToken.None);
            await _workspaceQuery.InvalidateWorkspaceSettingsAsync(safeWorkspaceId, CancellationToken.None);
            await _realtime.NotifyAsync(safeWorkspaceId, WorkspaceRealtimeTopic.BoardData, SignalRConnectionIdToExclude);
            await _realtime.NotifyAsync(safeWorkspaceId, WorkspaceRealtimeTopic.Workspace, SignalRConnectionIdToExclude);
            await _realtime.NotifyAsync(safeWorkspaceId, WorkspaceRealtimeTopic.Settings, SignalRConnectionIdToExclude);

            return Ok(templateRows.Select(r =>
            {
                var b = persistedById[r.Board.Id];
                return new BoardDto
                {
                    Id = b.Id,
                    Name = _crypto.Decrypt(b.Name, dataKey),
                    Description = b.Description != null ? _crypto.Decrypt(b.Description, dataKey) : null,
                    PreviousBoard = b.PreviousBoard,
                    BoardColor = b.Color != null ? ColorDto.FromEntity(b.Color) : null,
                    Items = [],
                };
            }));
        }
        catch (PostgresException ex) when (ex.SqlState is "40001" or "40P01")
        {
            await transaction.RollbackAsync(ct);
            return Conflict(new { error = "Concurrent update detected. Please retry." });
        }
        catch (DbUpdateException ex)
        {
            await transaction.RollbackAsync(ct);
            return BadRequest(new { error = "Failed to create boards: " + ex.InnerException?.Message });
        }
    }

    /// <summary>
    /// Get all boards in a workspace including items returning ordered reverse linked list.
    /// </summary>
    [HttpGet]
    [Produces("application/json")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<IEnumerable<BoardDto>>> GetBoards(
        [FromQuery] Guid workspaceId, CancellationToken ct = default)
    {
        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.View, ct);
        if (!auth.Succeeded) return Reject(auth);

        // Private workspaces show no assignees; shared ones hide former members' ids.
        var memberIds = await _workspaceQuery.GetVisibleMemberIdsAsync(auth.Member, ct);
        var safeWorkspaceId = workspaceId;

        var dataKey = await _workspaceQuery.GetWorkspaceDataKeyAsync(safeWorkspaceId, ct);
        if (dataKey == null)
            return BadRequest(new { error = "Workspace not found." });

        var boardRows = await _context.Boards
            .AsNoTracking()
            .Where(b => b.WorkspaceId == safeWorkspaceId)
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

        if (boardRows.Count == 0)
            return Ok(Array.Empty<BoardDto>());

        var itemRows = await _context.Items
            .AsNoTracking()
            .Where(i => i.Board.WorkspaceId == safeWorkspaceId)
            .Select(i => new
            {
                i.Id,
                i.Name,
                i.Description,
                i.Priority,
                i.PreviousItem,
                i.BoardId,
                i.CategoryId,
                i.AssigneeUserId,
            })
            .ToListAsync(ct);

        var itemsByBoardId = itemRows
            .GroupBy(i => i.BoardId)
            .ToDictionary(
                g => g.Key,
                g => LinkedListTraversal.OrderPrivateItems(g.Select(i => new ItemDto
                {
                    Id = i.Id,
                    Name = _crypto.Decrypt(i.Name, dataKey),
                    Description = _crypto.Decrypt(i.Description, dataKey),
                    Priority = i.Priority,
                    PreviousItem = i.PreviousItem,
                    BoardId = i.BoardId,
                    CategoryId = i.CategoryId,
                    AssigneeUserId = memberIds is null ? null : FormerMembers.Visible(i.AssigneeUserId, memberIds),
                    AssigneeIsFormer = memberIds is not null && FormerMembers.IsFormer(i.AssigneeUserId, memberIds),
                }).ToList()));

        var boards = boardRows.Select(b => new BoardDto
        {
            Id = b.Id,
            Name = _crypto.Decrypt(b.Name, dataKey),
            Description = b.Description != null ? _crypto.Decrypt(b.Description, dataKey) : null,
            PreviousBoard = b.PreviousBoard,
            BoardColor = b.Color,
            Items = itemsByBoardId.GetValueOrDefault(b.Id, []),
        }).ToList();

        return Ok(LinkedListTraversal.OrderPrivateBoards(boards));
    }

    /// <summary>
    /// Get summary details (name, description, item count) for all boards in a workspace.
    /// </summary>
    [HttpGet("details")]
    [Produces("application/json")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<List<BoardSummaryDto>>> GetBoardDetails(
        [FromQuery] Guid workspaceId, CancellationToken ct = default)
    {
        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.View, ct);
        if (!auth.Succeeded) return Reject(auth);

        var boardDetails = await _boardQuery.GetBoardDetailsAsync(workspaceId, ct);

        // Copies: the cached list is shared between requests.
        return Ok(boardDetails.Select(d => new BoardSummaryDto
        {
            Id = d.Id,
            Name = d.Name,
            Description = d.Description,
            PreviousBoard = d.PreviousBoard,
            BoardColor = d.BoardColor,
            ItemCount = d.ItemCount,
        }).ToList());
    }

    /// <summary>
    /// Create a new board in a workspace, appended at the end of the list.
    /// </summary>
    [HttpPost]
    [Produces("application/json")]
    [ProducesResponseType(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<BoardDto>> CreateBoard([FromBody] CreateBoardRequest request, CancellationToken ct = default)
    {
        var auth = await AuthorizeAsync(request.WorkspaceId, WorkspaceCapability.ManageBoards, ct);
        if (!auth.Succeeded) return Reject(auth);

        var safeWorkspaceId = request.WorkspaceId;

        if (request.Id == Guid.Empty)
            return BadRequest(new { error = "Board Id is invalid." });

        // A client-picked id makes a retry of a create that already committed answer with that board.
        if (request.Id is Guid requestedId)
        {
            var existing = await ExistingBoardResponseAsync(requestedId, safeWorkspaceId, ct);
            if (existing is not null) return existing;
        }

        // An unknown color falls back to gray, like no color.
        var colors = await _colorQuery.GetColorsAsync(ct);
        var color = colors.FirstOrDefault(c => c.Id == request.ColorId)
                    ?? colors.FirstOrDefault(c => c.Name == "Gray");

        var logging = await _activityLog.PrimeAsync(auth.Member, ct);

        await using var transaction = await _context.Database.BeginTransactionAsync(
            System.Data.IsolationLevel.Serializable, ct);
        try
        {
            // Find the tail board in this workspace for linked-list append.
            var existingBoards = await _context.Boards
                .AsNoTracking()
                .Where(b => b.WorkspaceId == safeWorkspaceId)
                .Select(b => new { b.Id, b.PreviousBoard })
                .ToListAsync(ct);

            Guid? tailId = null;
            if (existingBoards.Count > 0)
            {
                var pointedToIds = existingBoards
                    .Where(b => b.PreviousBoard.HasValue)
                    .Select(b => b.PreviousBoard!.Value)
                    .ToHashSet();

                tailId = existingBoards
                    .FirstOrDefault(b => !pointedToIds.Contains(b.Id))
                    ?.Id;
            }

            var dataKey = await _workspaceQuery.GetWorkspaceDataKeyAsync(safeWorkspaceId, ct);
            if (dataKey == null)
            {
                await transaction.RollbackAsync(ct);
                return BadRequest(new { error = "Workspace not found." });
            }

            var trimmedName = request.Name.Trim();
            var trimmedDescription = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim();

            var board = new Board
            {
                Id = request.Id ?? Guid.CreateVersion7(),
                Name = _crypto.Encrypt(trimmedName, dataKey),
                ColorId = color?.Id,
                Description = trimmedDescription != null ? _crypto.Encrypt(trimmedDescription, dataKey) : null,
                WorkspaceId = safeWorkspaceId,
                PreviousBoard = tailId,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow,
            };

            await _context.Boards.AddAsync(board, ct);

            if (logging)
                await _activityLog.RecordAsync(
                    auth.Member, WorkspaceLogAction.BoardCreated, WorkspaceLogEntityType.Board, board.Id,
                    new NameLogPayload(trimmedName), ct);

            await _context.SaveChangesAsync(ct);
            // Not tied to the request: the client going away must not leave the old boards cached.
            await transaction.CommitAsync(CancellationToken.None);
            await _workspaceQuery.InvalidateWorkspaceListsForMembersAsync(safeWorkspaceId, CancellationToken.None);
            await _boardQuery.InvalidateBoardDetailsAsync(safeWorkspaceId, CancellationToken.None);
            await _realtime.NotifyAsync(safeWorkspaceId, WorkspaceRealtimeTopic.BoardData, SignalRConnectionIdToExclude);
            await _realtime.NotifyAsync(safeWorkspaceId, WorkspaceRealtimeTopic.Workspace, SignalRConnectionIdToExclude);

            return Created((string?)null, new BoardDto
            {
                Id = board.Id,
                Name = trimmedName,
                Description = trimmedDescription,
                PreviousBoard = board.PreviousBoard,
                BoardColor = color,
                Items = [],
            });
        }
        catch (PostgresException ex) when (ex.SqlState is "40001" or "40P01")
        {
            await transaction.RollbackAsync(ct);
            return Conflict(new { error = "Concurrent update detected. Please retry." });
        }
        catch (DbUpdateException ex)
        {
            await transaction.RollbackAsync(ct);
            // A unique violation is the same create sent twice at once, or a concurrent append to the list.
            if (PostgresConcurrency.IsUniqueViolation(ex))
                return (request.Id is Guid takenId
                           ? await ExistingBoardResponseAsync(takenId, safeWorkspaceId, CancellationToken.None)
                           : null)
                       ?? Conflict(new { error = "Concurrent update detected. Please retry." });
            _logger.LogWarning(ex, "Failed to create board in workspace {WorkspaceId}", safeWorkspaceId);
            return BadRequest(new { error = "Failed to create board." });
        }
    }

    /// <summary>The board with <paramref name="boardId"/> in the workspace as a create response, or null.</summary>
    private async Task<ActionResult?> ExistingBoardResponseAsync(
        Guid boardId, Guid workspaceId, CancellationToken ct)
    {
        var existing = await _context.Boards
            .AsNoTracking()
            .Where(b => b.Id == boardId && b.WorkspaceId == workspaceId)
            .Select(b => new { b.Id, b.Name, b.Description, b.PreviousBoard, b.ColorId })
            .FirstOrDefaultAsync(ct);
        if (existing is null)
            return null;

        var dataKey = await _workspaceQuery.GetWorkspaceDataKeyAsync(workspaceId, ct);
        if (dataKey is null)
            return null;

        var colors = await _colorQuery.GetColorsAsync(ct);
        return Ok(new BoardDto
        {
            Id = existing.Id,
            Name = _crypto.Decrypt(existing.Name, dataKey),
            Description = existing.Description != null ? _crypto.Decrypt(existing.Description, dataKey) : null,
            PreviousBoard = existing.PreviousBoard,
            BoardColor = colors.FirstOrDefault(c => c.Id == existing.ColorId),
            Items = [],
        });
    }

    /// <summary>
    /// Update a board's name, description, and/or color.
    /// </summary>
    [HttpPatch("{id:guid}")]
    [Produces("application/json")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<BoardDto>> UpdateBoard(
        Guid id, [FromBody] UpdateBoardRequest request, CancellationToken ct = default)
    {
        var auth = await AuthorizeAsync(request.WorkspaceId, WorkspaceCapability.ManageBoards, ct);
        if (!auth.Succeeded) return Reject(auth);
        var safeWorkspaceId = request.WorkspaceId;

        var logging = await _activityLog.PrimeAsync(auth.Member, ct);

        var board = await _context.Boards
            .Include(b => b.Color)
            .Include(b => b.Workspace)
            .Where(b => b.Id == id && b.WorkspaceId == safeWorkspaceId)
            .FirstOrDefaultAsync(ct);

        if (board == null)
            return NotFound();

        var dataKey = board.Workspace.DataKey;
        var oldName = _crypto.Decrypt(board.Name, dataKey);
        var oldDescription = board.Description is null ? null : _crypto.Decrypt(board.Description, dataKey);
        var oldColorId = board.ColorId;

        if (request.Name is not null)
        {
            var trimmedName = request.Name.Trim();
            if (string.IsNullOrEmpty(trimmedName))
                return BadRequest(new { error = "Board name cannot be empty." });
            board.Name = _crypto.Encrypt(trimmedName, dataKey);
        }

        if (request.Description is not null)
        {
            board.Description = string.IsNullOrWhiteSpace(request.Description)
                ? null
                : _crypto.Encrypt(request.Description.Trim(), dataKey);
        }

        if (request.ColorId.HasValue)
        {
            if (request.ColorId.Value == Guid.Empty)
            {
                board.ColorId = null;
            }
            else
            {
                var colorExists = await _context.Colors
                    .AsNoTracking()
                    .AnyAsync(q => q.Id == request.ColorId.Value, ct);

                if (!colorExists)
                    return BadRequest(new { error = "A color with the provided ID does not exist." });

                board.ColorId = request.ColorId.Value;
            }
        }

        board.UpdatedAt = DateTime.UtcNow;

        if (logging)
        {
            var newName = _crypto.Decrypt(board.Name, dataKey);
            var newDescription = board.Description is null ? null : _crypto.Decrypt(board.Description, dataKey);
            var changes = new BoardChangesLogPayload(
                Name: WorkspaceActivityLog.Change(oldName, newName),
                DescriptionChanged: oldDescription != newDescription ? true : null,
                ColorChanged: oldColorId != board.ColorId ? true : null);
            if (!changes.IsEmpty)
                await _activityLog.RecordAsync(
                    auth.Member, WorkspaceLogAction.BoardUpdated, WorkspaceLogEntityType.Board, board.Id,
                    new BoardUpdatedLogPayload(newName, changes), ct);
        }

        // Not tied to the request: the client going away must not leave the old boards cached.
        await _context.SaveChangesAsync(CancellationToken.None);
        await _boardQuery.InvalidateBoardDetailsAsync(safeWorkspaceId, CancellationToken.None);
        await _realtime.NotifyAsync(safeWorkspaceId, WorkspaceRealtimeTopic.BoardData, SignalRConnectionIdToExclude);

        return Ok(new BoardDto
        {
            Id = board.Id,
            Name = _crypto.Decrypt(board.Name, dataKey),
            Description = board.Description != null ? _crypto.Decrypt(board.Description, dataKey) : null,
            PreviousBoard = board.PreviousBoard,
            BoardColor = board.Color != null ? ColorDto.FromEntity(board.Color) : null,
            Items = [],
        });
    }

    /// <summary>
    /// Move a board to a new position within its workspace's linked list.
    /// </summary>
    [HttpPut("move/{id:guid}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> MoveBoard(Guid id, [FromBody] MoveBoardRequest request, CancellationToken ct = default)
    {
        if (request.AfterBoardId.HasValue && request.AfterBoardId.Value == id)
            return BadRequest(new { error = "Cannot place a board after itself." });

        var auth = await AuthorizeAsync(request.WorkspaceId, WorkspaceCapability.ManageBoards, ct);
        if (!auth.Succeeded) return Reject(auth);

        var logging = await _activityLog.PrimeAsync(auth.Member, ct);
        var dataKey = logging ? await _workspaceQuery.GetWorkspaceDataKeyAsync(request.WorkspaceId, ct) : null;

        try
        {
            // Read Committed, like the function's own autocommit before: the transaction only ties the
            // log row to the move.
            await using var transaction = await _context.Database.BeginTransactionAsync(ct);

            var parameters = new[]
            {
                new NpgsqlParameter("p_board_id", NpgsqlDbType.Uuid) { Value = id },
                new NpgsqlParameter("p_workspace_id", NpgsqlDbType.Uuid) { Value = request.WorkspaceId },
                new NpgsqlParameter("p_after_board_id", NpgsqlDbType.Uuid)
                    { Value = (object?)request.AfterBoardId ?? DBNull.Value },
            };

            await _context.Database.ExecuteSqlRawAsync(
                "SELECT public.move_private_board(@p_board_id, @p_workspace_id, @p_after_board_id);",
                parameters,
                ct);

            if (dataKey is not null)
            {
                var name = await _context.Boards
                    .AsNoTracking()
                    .Where(b => b.Id == id && b.WorkspaceId == request.WorkspaceId)
                    .Select(b => b.Name)
                    .FirstAsync(ct);
                await _activityLog.RecordAsync(
                    auth.Member, WorkspaceLogAction.BoardMoved, WorkspaceLogEntityType.Board, id,
                    new NameLogPayload(_crypto.Decrypt(name, dataKey)), ct);
                await _context.SaveChangesAsync(ct);
            }

            // Not tied to the request: the client going away must not leave the old boards cached.
            await transaction.CommitAsync(CancellationToken.None);
            await _boardQuery.InvalidateBoardDetailsAsync(request.WorkspaceId, CancellationToken.None);
            await _realtime.NotifyAsync(request.WorkspaceId, WorkspaceRealtimeTopic.BoardData, SignalRConnectionIdToExclude);
            return Ok();
        }
        catch (PostgresException ex) when (PostgresConcurrency.IsSerializationFailure(ex))
        {
            return Conflict(new { error = "Concurrent update detected. Please retry." });
        }
        catch (PostgresException ex)
        {
            // move_private_board raises "... not found in workspace ..." with ids; don't echo database text.
            _logger.LogWarning(ex, "Failed to move board {BoardId}", id);
            return ex.MessageText.Contains("not found")
                ? NotFound(new { error = "Board not found." })
                : BadRequest(new { error = "Failed to move board." });
        }
    }

    /// <summary>
    /// Move all items on a board into the workspace archive (only if its workspace is owned by authenticated user).
    /// </summary>
    [HttpDelete("{id:guid}/items")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult> ClearBoardItems(
        Guid id, [FromQuery] Guid workspaceId, CancellationToken ct = default)
    {
        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.ManageBoards, ct);
        if (!auth.Succeeded) return Reject(auth);

        var logging = await _activityLog.PrimeAsync(auth.Member, ct);
        var dataKey = logging ? await _workspaceQuery.GetWorkspaceDataKeyAsync(workspaceId, ct) : null;

        TxOutcome<bool>? outcome;
        try
        {
            outcome = await SerializableTransaction.RunAsync(_context, _logger, "Clear board", async () =>
            {
                var boardName = await _context.Boards
                    .Where(b => b.Id == id && b.WorkspaceId == workspaceId)
                    .Select(b => b.Name)
                    .FirstOrDefaultAsync(ct);
                if (boardName is null)
                    return TxOutcome<bool>.Fail(NotFound(new { error = "Board not found." }));

                // None stays on the board, so there is nothing to relink.
                var items = await _context.Items
                    .Where(i => i.BoardId == id)
                    .OrderBy(i => i.Id)
                    .ToListAsync(ct);
                await _itemArchiver.ArchiveAsync(
                    workspaceId, auth.Member.UserId, items.Select(i => (i, boardName)).ToList(), ct);

                if (dataKey is not null)
                    await _activityLog.RecordAsync(
                        auth.Member, WorkspaceLogAction.BoardCleared, WorkspaceLogEntityType.Board, id,
                        new BoardClearedLogPayload(
                            _crypto.Decrypt(boardName, dataKey),
                            items.Count,
                            WorkspaceActivityLog.FirstNames(items.Select(i => _crypto.Decrypt(i.Name, dataKey)))),
                        ct);

                await _context.SaveChangesAsync(ct);
                return TxOutcome<bool>.Ok(true);
            }, ct);
        }
        catch (DbUpdateException)
        {
            return BadRequest(new { error = "Failed to clear board." });
        }

        if (outcome is null) return Conflict(new { error = "Concurrent update detected. Please retry." });
        if (outcome.Failure is not null) return outcome.Failure;

        // Not cancelled with the request: the items have moved already.
        await _archiveQuery.InvalidateArchivedItemsAsync(workspaceId, CancellationToken.None);
        await _boardQuery.InvalidateBoardDetailsAsync(workspaceId, CancellationToken.None);
        await _categoryQuery.InvalidateCategoriesAsync(workspaceId, CancellationToken.None);
        await _workspaceQuery.InvalidateWorkspacesAsync(auth.Member.UserId, CancellationToken.None);
        await _realtime.NotifyAsync(workspaceId, WorkspaceRealtimeTopic.BoardData, SignalRConnectionIdToExclude);
        return NoContent();
    }

    /// <summary>
    /// Delete an empty board (only if its workspace is owned by authenticated user).
    /// </summary>
    [HttpDelete("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult> DeleteBoard(
        Guid id, [FromQuery] Guid workspaceId, CancellationToken ct = default)
    {
        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.ManageBoards, ct);
        if (!auth.Succeeded) return Reject(auth);
        var safeWorkspaceId = workspaceId;

        var logging = await _activityLog.PrimeAsync(auth.Member, ct);
        var dataKey = logging ? await _workspaceQuery.GetWorkspaceDataKeyAsync(safeWorkspaceId, ct) : null;

        await using var transaction = await _context.Database.BeginTransactionAsync(
            System.Data.IsolationLevel.Serializable, ct);
        try
        {
            var involvedBoards = await _context.Boards
                .Where(b => (b.Id == id || b.PreviousBoard == id) && b.WorkspaceId == safeWorkspaceId)
                .ToListAsync(ct);

            // Identify which is which in memory
            var board = involvedBoards.FirstOrDefault(b => b.Id == id);
            if (board == null)
            {
                await transaction.RollbackAsync(ct);
                return NotFound();
            }

            // The items would be deleted with the board, and only archived items may be deleted for good.
            if (await _context.Items.AnyAsync(i => i.BoardId == id, ct))
            {
                await transaction.RollbackAsync(ct);
                return Conflict(new { error = "Only empty boards can be deleted. Archive the items first." });
            }

            // Stitch the linked list back together
            var successor = involvedBoards.FirstOrDefault(b => b.PreviousBoard == id);
            if (successor != null)
            {
                successor.PreviousBoard = board.PreviousBoard;
            }

            if (dataKey is not null)
            {
                await _activityLog.RecordAsync(
                    auth.Member, WorkspaceLogAction.BoardDeleted, WorkspaceLogEntityType.Board, id,
                    new NameLogPayload(_crypto.Decrypt(board.Name, dataKey)),
                    ct);
            }

            _context.Boards.Remove(board);

            await _context.SaveChangesAsync(ct);
            // Not tied to the request: the client going away must not leave the old boards cached.
            await transaction.CommitAsync(CancellationToken.None);
            await _workspaceQuery.InvalidateWorkspaceListsForMembersAsync(safeWorkspaceId, CancellationToken.None);
            await _boardQuery.InvalidateBoardDetailsAsync(safeWorkspaceId, CancellationToken.None);
            await _realtime.NotifyAsync(safeWorkspaceId, WorkspaceRealtimeTopic.BoardData, SignalRConnectionIdToExclude);
            await _realtime.NotifyAsync(safeWorkspaceId, WorkspaceRealtimeTopic.Workspace, SignalRConnectionIdToExclude);
        }
        catch (PostgresException ex) when (ex.SqlState is "40001" or "40P01")
        {
            await transaction.RollbackAsync(ct);
            return Conflict(new { error = "Concurrent update detected. Please retry." });
        }
        catch (DbUpdateException)
        {
            await transaction.RollbackAsync(ct);
            return BadRequest(new { error = "Failed to delete board." });
        }

        return NoContent();
    }
}

public class CreateBoardRequest
{
    /// <summary>Optional client-picked id. Sending the same id again returns the board instead of a second one.</summary>
    public Guid? Id { get; set; }

    [Required]
    public Guid WorkspaceId { get; set; }

    [Required]
    [MaxLength(20)]
    public string Name { get; set; } = string.Empty;

    public Guid ColorId { get; set; } = Guid.Empty;

    [MaxLength(100)]
    public string? Description { get; set; }
}

public class UpdateBoardRequest
{
    [Required]
    public Guid WorkspaceId { get; set; }

    [MaxLength(20)]
    public string? Name { get; set; }

    [MaxLength(100)]
    public string? Description { get; set; }

    public Guid? ColorId { get; set; }
}

public class CreateBoardTemplateRequest
{
    [Required]
    public Guid WorkspaceId { get; set; }

    [Required]
    public string TemplateId { get; set; } = string.Empty;

    public string? Locale { get; set; }
}

public class MoveBoardRequest
{
    [Required]
    public Guid WorkspaceId { get; set; }

    public Guid? AfterBoardId { get; set; }
}
