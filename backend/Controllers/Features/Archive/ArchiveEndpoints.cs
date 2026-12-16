using System.ComponentModel.DataAnnotations;
using backend.Authorization;
using backend.Data;
using backend.Models;
using backend.Services;
using backend.SignalR;
using backend.Util;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using backend.Controllers;

namespace backend.Features;

[ApiController]
[Route("api/Archive")]
[Produces("application/json")]
public class ArchiveEndpoints : WorkspaceScopedController
{
    private const int MaxBulkItems = 100;

    private readonly DataContext _context;
    private readonly WorkspaceQuery _workspaceQuery;
    private readonly BoardQuery _boardQuery;
    private readonly CategoryQuery _categoryQuery;
    private readonly ArchiveQuery _archiveQuery;
    private readonly ICryptoService _crypto;
    private readonly IWorkspaceRealtimeNotifier _realtime;
    private readonly IWorkspaceActivityLog _activityLog;
    private readonly ILogger<ArchiveEndpoints> _logger;

    public ArchiveEndpoints(
        DataContext context,
        WorkspaceQuery workspaceQuery,
        BoardQuery boardQuery,
        CategoryQuery categoryQuery,
        ArchiveQuery archiveQuery,
        ICryptoService crypto,
        IWorkspaceRealtimeNotifier realtime,
        IWorkspaceActivityLog activityLog,
        IWorkspaceAuthorizer workspaceAuthorizer,
        ILogger<ArchiveEndpoints> logger)
        : base(workspaceAuthorizer)
    {
        _context = context;
        _workspaceQuery = workspaceQuery;
        _boardQuery = boardQuery;
        _categoryQuery = categoryQuery;
        _archiveQuery = archiveQuery;
        _crypto = crypto;
        _realtime = realtime;
        _activityLog = activityLog;
        _logger = logger;
    }

    /// <summary>
    /// List archived items for a workspace.
    /// </summary>
    [HttpGet]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<IEnumerable<ArchivedItemDto>>> GetArchive(
        [FromQuery] Guid workspaceId,
        CancellationToken ct = default)
    {
        if (workspaceId == Guid.Empty)
            return BadRequest(new { error = "WorkspaceId is required." });

        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.View, ct);
        if (!auth.Succeeded) return Reject(auth);

        var items = await _archiveQuery.GetArchivedItemsAsync(workspaceId, ct);

        // The cached list is shared between requests, so it is copied, never changed, to hide collaborator
        // fields (private) or former members' ids (shared).
        var memberIds = await MemberIdsAsync(auth.Member, ct);
        return Ok(items.Select(item => ForViewer(item, memberIds)).ToList());
    }

    /// <summary>
    /// Move an item from a board into the workspace archive.
    /// </summary>
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<ArchivedItemDto>> ArchiveItem(
        [FromBody] ArchiveItemRequest request,
        CancellationToken ct = default)
    {
        if (request.WorkspaceId == Guid.Empty || request.ItemId == Guid.Empty)
            return BadRequest(new { error = "WorkspaceId and ItemId are required." });

        var auth = await AuthorizeAsync(request.WorkspaceId, WorkspaceCapability.DeleteItems, ct);
        if (!auth.Succeeded) return Reject(auth);
        var member = auth.Member;

        var dataKey = await _workspaceQuery.GetWorkspaceDataKeyAsync(request.WorkspaceId, ct);
        if (dataKey == null)
            return NotFound(new { error = "Workspace not found." });

        var logging = await _activityLog.PrimeAsync(member, ct);

        TxOutcome<ArchivedItem>? outcome;
        try
        {
            outcome = await SerializableTransaction.RunAsync(_context, _logger, "Archive item", async () =>
            {
                var itemRow = await _context.Items
                    .Where(i => i.Id == request.ItemId && i.Board.WorkspaceId == request.WorkspaceId)
                    .Select(i => new { Item = i, BoardName = i.Board.Name })
                    .FirstOrDefaultAsync(ct);

                if (itemRow == null)
                    return TxOutcome<ArchivedItem>.Fail(
                        NotFound(new { error = "Item not found or not in this workspace." }));

                var item = itemRow.Item;

                var successor = await _context.Items
                    .Where(i => i.PreviousItem == item.Id && i.BoardId == item.BoardId)
                    .FirstOrDefaultAsync(ct);

                if (successor != null)
                    successor.PreviousItem = item.PreviousItem;

                var archive = await GetOrCreateArchiveAsync(request.WorkspaceId, ct);

                var archived = new ArchivedItem
                {
                    Id = item.Id,
                    ArchiveId = archive.Id,
                    Name = item.Name,
                    Description = item.Description,
                    Priority = item.Priority,
                    Variant = item.Variant,
                    Props = item.Props,
                    EditCount = item.EditCount,
                    MovedCount = item.MovedCount,
                    DifferentBoardCount = item.DifferentBoardCount,
                    CategoryId = item.CategoryId,
                    AssigneeUserId = item.AssigneeUserId,
                    SourceBoardName = itemRow.BoardName,
                    ArchivedByUserId = member.UserId,
                    ArchivedAt = DateTime.UtcNow,
                };

                await _context.ArchivedItems.AddAsync(archived, ct);
                _context.Items.Remove(item);

                if (logging)
                    await _activityLog.RecordAsync(
                        member, WorkspaceLogAction.ItemArchived, WorkspaceLogEntityType.Item, item.Id,
                        new NameLogPayload(_crypto.Decrypt(item.Name, dataKey), _crypto.Decrypt(itemRow.BoardName, dataKey)),
                        ct);

                await _context.SaveChangesAsync(ct);

                return TxOutcome<ArchivedItem>.Ok(archived);
            }, ct);
        }
        catch (DbUpdateException)
        {
            return BadRequest(new { error = "Failed to archive item." });
        }

        if (outcome is null) return ConcurrencyConflict();
        if (outcome.Failure is not null) return outcome.Failure;
        var archivedItem = outcome.Value!;

        await PublishChangeAsync(
            request.WorkspaceId,
            _archiveQuery.InvalidateArchivedItemsAsync(request.WorkspaceId, CancellationToken.None),
            _boardQuery.InvalidateBoardDetailsAsync(request.WorkspaceId, CancellationToken.None),
            _categoryQuery.InvalidateCategoriesAsync(request.WorkspaceId, CancellationToken.None),
            _workspaceQuery.InvalidateWorkspacesAsync(member.UserId, CancellationToken.None));

        var dto = ToDto(
            archivedItem,
            _crypto.Decrypt(archivedItem.Name, dataKey),
            _crypto.Decrypt(archivedItem.Description, dataKey),
            archivedItem.SourceBoardName == null ? null : _crypto.Decrypt(archivedItem.SourceBoardName, dataKey),
            await MemberIdsAsync(member, ct));

        return CreatedAtAction(nameof(GetArchive), new { workspaceId = request.WorkspaceId }, dto);
    }

    /// <summary>
    /// Move several items from their boards into the workspace archive in one transaction.
    /// This is the only bulk removal from a board: live items are never deleted outright.
    /// </summary>
    [HttpPost("bulk")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult> ArchiveItems(
        [FromBody] ArchiveItemsRequest request,
        CancellationToken ct = default)
    {
        if (request.WorkspaceId == Guid.Empty)
            return BadRequest(new { error = "WorkspaceId is required." });

        var (idsError, itemIds) = ValidateItemIds(request.ItemIds, "archive");
        if (idsError is not null) return idsError;

        var auth = await AuthorizeAsync(request.WorkspaceId, WorkspaceCapability.DeleteItems, ct);
        if (!auth.Succeeded) return Reject(auth);
        var member = auth.Member;

        var dataKey = await _workspaceQuery.GetWorkspaceDataKeyAsync(request.WorkspaceId, ct);
        if (dataKey == null)
            return NotFound(new { error = "Workspace not found." });

        var logging = await _activityLog.PrimeAsync(member, ct);

        TxOutcome<bool>? outcome;
        try
        {
            outcome = await SerializableTransaction.RunAsync(_context, _logger, "Archive items", async () =>
            {
                var rows = await _context.Items
                    .Where(i => itemIds.Contains(i.Id) && i.Board.WorkspaceId == request.WorkspaceId)
                    .Select(i => new { Item = i, BoardName = i.Board.Name })
                    .ToListAsync(ct);

                if (rows.Count != itemIds.Count)
                    return TxOutcome<bool>.Fail(
                        NotFound(new { error = "One or more items not found or not in this workspace." }));

                var archive = await GetOrCreateArchiveAsync(request.WorkspaceId, ct);

                // Relink each remaining item past the removed run in front of it. Adjacent selected
                // items form such a run, so walk back until an item that stays (or the head).
                var removed = rows.ToDictionary(r => r.Item.Id, r => r.Item);
                var successors = await _context.Items
                    .Where(i => i.PreviousItem.HasValue && itemIds.Contains(i.PreviousItem.Value) &&
                                !itemIds.Contains(i.Id))
                    .ToListAsync(ct);
                foreach (var successor in successors)
                {
                    var previous = successor.PreviousItem;
                    while (previous is Guid id && removed.TryGetValue(id, out var gone))
                        previous = gone.PreviousItem;
                    successor.PreviousItem = previous;
                }

                var archivedAt = DateTime.UtcNow;
                var byId = rows.ToDictionary(r => r.Item.Id);
                foreach (var id in itemIds)
                {
                    var row = byId[id];
                    await _context.ArchivedItems.AddAsync(new ArchivedItem
                    {
                        Id = row.Item.Id,
                        ArchiveId = archive.Id,
                        Name = row.Item.Name,
                        Description = row.Item.Description,
                        Priority = row.Item.Priority,
                        Variant = row.Item.Variant,
                        Props = row.Item.Props,
                        EditCount = row.Item.EditCount,
                        MovedCount = row.Item.MovedCount,
                        DifferentBoardCount = row.Item.DifferentBoardCount,
                        CategoryId = row.Item.CategoryId,
                        AssigneeUserId = row.Item.AssigneeUserId,
                        SourceBoardName = row.BoardName,
                        ArchivedByUserId = member.UserId,
                        ArchivedAt = archivedAt,
                    }, ct);
                }

                _context.Items.RemoveRange(removed.Values);

                if (logging)
                    await _activityLog.RecordAsync(
                        member, WorkspaceLogAction.ItemsArchived, WorkspaceLogEntityType.Item, null,
                        new ItemsLogPayload(
                            itemIds.Count,
                            WorkspaceActivityLog.FirstNames(itemIds.Select(id => _crypto.Decrypt(byId[id].Item.Name, dataKey)))),
                        ct);

                await _context.SaveChangesAsync(ct);
                return TxOutcome<bool>.Ok(true);
            }, ct);
        }
        catch (DbUpdateException)
        {
            return BadRequest(new { error = "Failed to archive items." });
        }

        if (outcome is null) return ConcurrencyConflict();
        if (outcome.Failure is not null) return outcome.Failure;

        await PublishChangeAsync(
            request.WorkspaceId,
            _archiveQuery.InvalidateArchivedItemsAsync(request.WorkspaceId, CancellationToken.None),
            _boardQuery.InvalidateBoardDetailsAsync(request.WorkspaceId, CancellationToken.None),
            _categoryQuery.InvalidateCategoriesAsync(request.WorkspaceId, CancellationToken.None),
            _workspaceQuery.InvalidateWorkspacesAsync(member.UserId, CancellationToken.None));

        return NoContent();
    }

    /// <summary>
    /// Create a new item directly in the workspace archive, without placing it on a board.
    /// </summary>
    [HttpPost("items")]
    [ProducesResponseType(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<ArchivedItemDto>> CreateArchivedItem(
        [FromBody] CreateArchivedItemRequest request,
        CancellationToken ct = default)
    {
        if (request.Id == Guid.Empty)
            return BadRequest(new { error = "Item Id is required." });

        if (request.WorkspaceId == Guid.Empty)
            return BadRequest(new { error = "WorkspaceId is required." });

        var trimmedName = request.Name.Trim();
        if (trimmedName.Length == 0)
            return BadRequest(new { error = "Item name is required." });

        var auth = await AuthorizeAsync(request.WorkspaceId, WorkspaceCapability.DeleteItems, ct);
        if (!auth.Succeeded) return Reject(auth);
        var member = auth.Member;

        var dataKey = await _workspaceQuery.GetWorkspaceDataKeyAsync(request.WorkspaceId, ct);
        if (dataKey == null)
            return NotFound(new { error = "Workspace not found." });

        // The client picks the id, so a retry of a create that already committed is answered with that item.
        var existing = await _context.ArchivedItems
            .AsNoTracking()
            .FirstOrDefaultAsync(i => i.Id == request.Id && i.Archive.WorkspaceId == request.WorkspaceId, ct);
        if (existing is not null)
            return Ok(ToDto(
                existing,
                _crypto.Decrypt(existing.Name, dataKey),
                _crypto.Decrypt(existing.Description, dataKey),
                existing.SourceBoardName == null ? null : _crypto.Decrypt(existing.SourceBoardName, dataKey),
                await MemberIdsAsync(member, ct)));

        Guid? assigneeUserId = null;
        if (member.IsShared)
        {
            var (resolvedUserId, error) = await WorkspaceAssigneeResolver.ResolveAsync(
                _context, request.WorkspaceId, request.AssigneeUserId, ct);
            if (error is not null) return BadRequest(new { error });
            assigneeUserId = resolvedUserId;
        }

        var description = request.Description ?? string.Empty;

        var logging = await _activityLog.PrimeAsync(member, ct);

        TxOutcome<ArchivedItem>? outcome;
        try
        {
            outcome = await SerializableTransaction.RunAsync(_context, _logger, "Create archived item", async () =>
            {
                Guid? resolvedCategoryId = null;
                if (request.CategoryId.HasValue && request.CategoryId.Value != Guid.Empty)
                {
                    var categoryAllowed = await _context.Categories
                        .AsNoTracking()
                        .AnyAsync(c =>
                            c.Id == request.CategoryId.Value &&
                            c.WorkspaceId == request.WorkspaceId, ct);

                    if (!categoryAllowed)
                        return TxOutcome<ArchivedItem>.Fail(
                            BadRequest(new { error = "Category not found or not in this workspace." }));

                    resolvedCategoryId = request.CategoryId.Value;
                }

                // An archived item keeps its item id, so the id must be free in both tables.
                var idTaken = await _context.Items
                    .Where(i => i.Id == request.Id)
                    .Select(i => i.Id)
                    .Union(_context.ArchivedItems.Where(i => i.Id == request.Id).Select(i => i.Id))
                    .AnyAsync(ct);
                if (idTaken)
                    return TxOutcome<ArchivedItem>.Fail(
                        Conflict(new { error = "An item with this id already exists." }));

                var archive = await GetOrCreateArchiveAsync(request.WorkspaceId, ct);

                var archived = new ArchivedItem
                {
                    Id = request.Id,
                    ArchiveId = archive.Id,
                    Name = _crypto.Encrypt(trimmedName, dataKey),
                    Description = _crypto.Encrypt(description, dataKey),
                    Priority = request.Priority,
                    CategoryId = resolvedCategoryId,
                    AssigneeUserId = assigneeUserId,
                    SourceBoardName = null,
                    ArchivedByUserId = member.UserId,
                    ArchivedAt = DateTime.UtcNow,
                };

                await _context.ArchivedItems.AddAsync(archived, ct);

                if (logging)
                    await _activityLog.RecordAsync(
                        member, WorkspaceLogAction.ArchivedItemCreated, WorkspaceLogEntityType.Item, archived.Id,
                        new NameLogPayload(trimmedName), ct);

                await _context.SaveChangesAsync(ct);

                return TxOutcome<ArchivedItem>.Ok(archived);
            }, ct);
        }
        catch (DbUpdateException)
        {
            return BadRequest(new { error = "Failed to create archived item." });
        }

        if (outcome is null) return ConcurrencyConflict();
        if (outcome.Failure is not null) return outcome.Failure;
        var archivedItem = outcome.Value!;

        await PublishChangeAsync(
            request.WorkspaceId,
            _archiveQuery.InvalidateArchivedItemsAsync(request.WorkspaceId, CancellationToken.None),
            _categoryQuery.InvalidateCategoriesAsync(request.WorkspaceId, CancellationToken.None),
            _workspaceQuery.InvalidateWorkspacesAsync(member.UserId, CancellationToken.None));

        var dto = ToDto(archivedItem, trimmedName, description, null, await MemberIdsAsync(member, ct));

        return CreatedAtAction(nameof(GetArchive), new { workspaceId = request.WorkspaceId }, dto);
    }

    /// <summary>
    /// Permanently delete one or more archived items from the workspace archive.
    /// </summary>
    [HttpDelete("bulk")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult> DeleteArchivedItems(
        [FromBody] DeleteArchivedItemsRequest request,
        CancellationToken ct = default)
    {
        if (request.WorkspaceId == Guid.Empty)
            return BadRequest(new { error = "WorkspaceId is required." });

        var (idsError, itemIds) = ValidateItemIds(request.ItemIds, "delete");
        if (idsError is not null) return idsError;

        var auth = await AuthorizeAsync(request.WorkspaceId, WorkspaceCapability.PurgeArchivedItems, ct);
        if (!auth.Succeeded) return Reject(auth);

        var logging = await _activityLog.PrimeAsync(auth.Member, ct);
        var dataKey = logging ? await _workspaceQuery.GetWorkspaceDataKeyAsync(request.WorkspaceId, ct) : null;

        // Deliberately Read Committed, not Serializable: this is a single DELETE statement, and the
        // transaction only exists to undo it when some id was missing. If a concurrent request already
        // deleted one of the rows, this DELETE removes fewer rows and the count check rolls it back,
        // so there is no anomaly Serializable would have to catch and no 40001 retries to pay for.
        try
        {
            await using var transaction = await _context.Database.BeginTransactionAsync(ct);

            // The names are only needed for the log, and are gone after the delete.
            var encryptedNames = dataKey is null
                ? []
                : await _context.ArchivedItems
                    .AsNoTracking()
                    .Where(i => i.Archive.WorkspaceId == request.WorkspaceId && itemIds.Contains(i.Id))
                    .OrderBy(i => i.Id)
                    .Select(i => i.Name)
                    .Take(WorkspaceActivityLog.MaxNames)
                    .ToListAsync(ct);

            var deleted = await _context.ArchivedItems
                .Where(i => i.Archive.WorkspaceId == request.WorkspaceId && itemIds.Contains(i.Id))
                .ExecuteDeleteAsync(ct);

            // Returning here rolls back the delete, and no log row has been written.
            if (deleted != itemIds.Count)
                return NotFound(new { error = "One or more archived items not found in this workspace." });

            if (dataKey is not null)
            {
                await _activityLog.RecordAsync(
                    auth.Member, WorkspaceLogAction.ArchivedItemsDeleted, WorkspaceLogEntityType.Item, null,
                    new ItemsLogPayload(deleted, encryptedNames.Select(n => _crypto.Decrypt(n, dataKey)).ToList()),
                    ct);
                await _context.SaveChangesAsync(ct);
            }

            await transaction.CommitAsync(CancellationToken.None);
        }
        catch (Exception ex) when (PostgresConcurrency.IsSerializationFailure(ex))
        {
            // Only a deadlock (40P01) can occur at this isolation level.
            _logger.LogWarning(ex, "Delete archived items aborted by PostgreSQL");
            return ConcurrencyConflict();
        }

        await PublishChangeAsync(
            request.WorkspaceId,
            _archiveQuery.InvalidateArchivedItemsAsync(request.WorkspaceId, CancellationToken.None));

        return NoContent();
    }

    /// <summary>
    /// Restore one or more archived items to the top of a board.
    /// </summary>
    [HttpPost("restore")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult> RestoreArchivedItems(
        [FromBody] RestoreArchivedItemsRequest request,
        CancellationToken ct = default)
    {
        if (request.WorkspaceId == Guid.Empty || request.BoardId == Guid.Empty)
            return BadRequest(new { error = "WorkspaceId and BoardId are required." });

        var (idsError, itemIds) = ValidateItemIds(request.ItemIds, "restore");
        if (idsError is not null) return idsError;

        var auth = await AuthorizeAsync(request.WorkspaceId, WorkspaceCapability.DeleteItems, ct);
        if (!auth.Succeeded) return Reject(auth);
        var member = auth.Member;

        var logging = await _activityLog.PrimeAsync(member, ct);
        var dataKey = logging ? await _workspaceQuery.GetWorkspaceDataKeyAsync(request.WorkspaceId, ct) : null;

        TxOutcome<bool>? outcome;
        try
        {
            outcome = await SerializableTransaction.RunAsync(_context, _logger, "Restore archived items", async () =>
            {
                var boardName = await _context.Boards
                    .Where(b => b.Id == request.BoardId && b.WorkspaceId == request.WorkspaceId)
                    .Select(b => b.Name)
                    .FirstOrDefaultAsync(ct);
                if (boardName is null)
                    return TxOutcome<bool>.Fail(NotFound(new { error = "Board not found in this workspace." }));

                var archived = await _context.ArchivedItems
                    .Where(i => i.Archive.WorkspaceId == request.WorkspaceId && itemIds.Contains(i.Id))
                    .ToListAsync(ct);
                if (archived.Count != itemIds.Count)
                    return TxOutcome<bool>.Fail(
                        NotFound(new { error = "One or more archived items not found in this workspace." }));

                var validCategories = await FindWorkspaceCategoryIdsAsync(
                    request.WorkspaceId,
                    archived.Where(i => i.CategoryId.HasValue).Select(i => i.CategoryId!.Value).Distinct().ToList(),
                    ct);

                // The assignee may have left the workspace since the item was archived.
                var validAssignees = member.IsShared
                    ? await FindWorkspaceCollaboratorIdsAsync(
                        request.WorkspaceId,
                        archived.Select(i => i.AssigneeUserId).OfType<Guid>().Distinct().ToList(),
                        ct)
                    : [];

                var byId = archived.ToDictionary(i => i.Id);
                var ordered = itemIds.Select(id => byId[id]).ToList();

                var previous = await _context.Items
                    .Where(i => i.BoardId == request.BoardId && i.PreviousItem == null)
                    .SingleOrDefaultAsync(ct);

                var categoriesCleared = 0;
                var assigneesCleared = 0;

                // Request order: each item becomes the head, so the last id sits at the top.
                foreach (var row in ordered)
                {
                    var restored = new Item
                    {
                        Id = row.Id,
                        Name = row.Name,
                        Description = row.Description,
                        Priority = row.Priority,
                        Variant = row.Variant,
                        Props = row.Props,
                        EditCount = row.EditCount,
                        MovedCount = row.MovedCount,
                        DifferentBoardCount = row.DifferentBoardCount,
                        BoardId = request.BoardId,
                        PreviousItem = null,
                        CategoryId = row.CategoryId is Guid categoryId && validCategories.Contains(categoryId)
                            ? categoryId
                            : null,
                        AssigneeUserId = row.AssigneeUserId is Guid assignee && validAssignees.Contains(assignee)
                            ? assignee
                            : null,
                    };
                    if (row.CategoryId is not null && restored.CategoryId is null) categoriesCleared++;
                    if (row.AssigneeUserId is not null && restored.AssigneeUserId is null) assigneesCleared++;
                    if (previous != null)
                        previous.PreviousItem = restored.Id;
                    await _context.Items.AddAsync(restored, ct);
                    previous = restored;
                }

                _context.ArchivedItems.RemoveRange(ordered);

                if (dataKey is not null)
                    await _activityLog.RecordAsync(
                        member, WorkspaceLogAction.ArchivedItemsRestored, WorkspaceLogEntityType.Item, null,
                        new ArchivedItemsRestoredLogPayload(
                            ordered.Count,
                            WorkspaceActivityLog.FirstNames(ordered.Select(i => _crypto.Decrypt(i.Name, dataKey))),
                            _crypto.Decrypt(boardName, dataKey),
                            categoriesCleared,
                            assigneesCleared),
                        ct);

                await _context.SaveChangesAsync(ct);

                return TxOutcome<bool>.Ok(true);
            }, ct);
        }
        catch (DbUpdateException)
        {
            return BadRequest(new { error = "Failed to restore archived items." });
        }

        if (outcome is null) return ConcurrencyConflict();
        if (outcome.Failure is not null) return outcome.Failure;

        // Restored items count towards their board and their category.
        await PublishChangeAsync(
            request.WorkspaceId,
            _archiveQuery.InvalidateArchivedItemsAsync(request.WorkspaceId, CancellationToken.None),
            _boardQuery.InvalidateBoardDetailsAsync(request.WorkspaceId, CancellationToken.None),
            _categoryQuery.InvalidateCategoriesAsync(request.WorkspaceId, CancellationToken.None));

        return NoContent();
    }

    /// <summary>
    /// Returns the workspace's archive row, creating it on first use. Callers run inside a Serializable
    /// transaction: of two simultaneous first uses, one is aborted and its retry finds the row.
    /// </summary>
    private async Task<WorkspaceArchive> GetOrCreateArchiveAsync(Guid workspaceId, CancellationToken ct)
    {
        var archive = await _context.WorkspaceArchives
            .FirstOrDefaultAsync(a => a.WorkspaceId == workspaceId, ct);
        if (archive != null)
            return archive;

        archive = new WorkspaceArchive { Id = Guid.CreateVersion7(), WorkspaceId = workspaceId };
        await _context.WorkspaceArchives.AddAsync(archive, ct);
        return archive;
    }

    private async Task<HashSet<Guid>> FindWorkspaceCategoryIdsAsync(
        Guid workspaceId,
        List<Guid> categoryIds,
        CancellationToken ct)
    {
        if (categoryIds.Count == 0)
            return [];

        var found = await _context.Categories
            .AsNoTracking()
            .Where(c => c.WorkspaceId == workspaceId && categoryIds.Contains(c.Id))
            .Select(c => c.Id)
            .ToListAsync(ct);
        return found.ToHashSet();
    }

    private async Task<HashSet<Guid>> FindWorkspaceCollaboratorIdsAsync(
        Guid workspaceId,
        List<Guid> userIds,
        CancellationToken ct)
    {
        if (userIds.Count == 0)
            return [];

        var found = await _context.WorkspaceAccesses
            .AsNoTracking()
            .Where(wa => wa.WorkspaceId == workspaceId && userIds.Contains(wa.UserId))
            .Select(wa => wa.UserId)
            .ToListAsync(ct);
        return found.ToHashSet();
    }

    /// <summary>
    /// Validates the id list of a bulk request and returns it as given (duplicates are rejected, not merged).
    /// </summary>
    private (ActionResult? Error, List<Guid> ItemIds) ValidateItemIds(List<Guid> itemIds, string verb)
    {
        if (itemIds.Count == 0)
            return (BadRequest(new { error = "ItemIds list must not be empty." }), itemIds);

        if (itemIds.Count > MaxBulkItems)
            return (BadRequest(new { error = $"Cannot {verb} more than {MaxBulkItems} items at once." }), itemIds);

        if (itemIds.Any(id => id == Guid.Empty))
            return (BadRequest(new { error = "ItemIds must not contain empty ids." }), itemIds);

        if (itemIds.Distinct().Count() != itemIds.Count)
            return (BadRequest(new { error = "Duplicate item ids." }), itemIds);

        return (null, itemIds);
    }

    /// <summary>
    /// Runs after a commit: invalidates caches, then tells the other clients. A cache failure is logged and
    /// swallowed, because the change is already committed and a 500 would only make the client retry it.
    /// Callers pass <see cref="CancellationToken.None"/> so a client that disconnects cannot skip this.
    /// </summary>
    private async Task PublishChangeAsync(Guid workspaceId, params Task[] invalidations)
    {
        try
        {
            await Task.WhenAll(invalidations);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Cache invalidation failed after an archive change in workspace {WorkspaceId}", workspaceId);
        }

        await _realtime.NotifyAsync(workspaceId, WorkspaceRealtimeTopic.BoardData, SignalRConnectionIdToExclude);
    }

    private ActionResult ConcurrencyConflict() =>
        Conflict(new { error = "Concurrent update detected. Please retry." });

    /// <summary>Current members of a shared workspace, or null for a private one, which shows no people.</summary>
    private async Task<IReadOnlySet<Guid>?> MemberIdsAsync(WorkspaceMember member, CancellationToken ct) =>
        member.IsShared
            ? await _workspaceQuery.GetWorkspaceMemberIdsAsync(member.WorkspaceId, member.OwnerId, ct)
            : null;

    private static ArchivedItemDto ToDto(
        ArchivedItem source,
        string name,
        string description,
        string? sourceBoardName,
        IReadOnlySet<Guid>? memberIds) =>
        ForViewer(new ArchivedItemDto
        {
            Id = source.Id,
            Name = name,
            Description = description,
            Priority = source.Priority,
            CategoryId = source.CategoryId,
            AssigneeUserId = source.AssigneeUserId,
            SourceBoardName = sourceBoardName,
            ArchivedByUserId = source.ArchivedByUserId,
            ArchivedAt = source.ArchivedAt,
        }, memberIds);

    /// <summary>
    /// A copy with no people in a private workspace (<paramref name="memberIds"/> null), and with former
    /// members' ids replaced by the "is former" flags in a shared one.
    /// </summary>
    private static ArchivedItemDto ForViewer(ArchivedItemDto source, IReadOnlySet<Guid>? memberIds) =>
        new()
        {
            Id = source.Id,
            Name = source.Name,
            Description = source.Description,
            Priority = source.Priority,
            CategoryId = source.CategoryId,
            AssigneeUserId = memberIds is null ? null : FormerMembers.Visible(source.AssigneeUserId, memberIds),
            AssigneeIsFormer = memberIds is not null && FormerMembers.IsFormer(source.AssigneeUserId, memberIds),
            SourceBoardName = source.SourceBoardName,
            ArchivedByUserId = memberIds is null ? null : FormerMembers.Visible(source.ArchivedByUserId, memberIds),
            ArchivedByIsFormer = memberIds is not null && FormerMembers.IsFormer(source.ArchivedByUserId, memberIds),
            ArchivedAt = source.ArchivedAt,
        };
}

public class ArchiveItemRequest
{
    [Required]
    public Guid WorkspaceId { get; set; }

    [Required]
    public Guid ItemId { get; set; }
}

public class ArchiveItemsRequest
{
    [Required]
    public Guid WorkspaceId { get; set; }

    [Required]
    public List<Guid> ItemIds { get; set; } = [];
}

public class CreateArchivedItemRequest
{
    [Required]
    public Guid Id { get; set; }

    [Required]
    public Guid WorkspaceId { get; set; }

    [Required]
    [MaxLength(40)]
    public string Name { get; set; } = string.Empty;

    [MaxLength(200)]
    public string? Description { get; set; }

    public ItemPriority Priority { get; set; } = ItemPriority.None;

    public Guid? CategoryId { get; set; }

    /// <summary>Optional collaborator to assign. Ignored in private workspaces.</summary>
    public Guid? AssigneeUserId { get; set; }
}

public class DeleteArchivedItemsRequest
{
    [Required]
    public Guid WorkspaceId { get; set; }

    [Required]
    public List<Guid> ItemIds { get; set; } = [];
}

public class RestoreArchivedItemsRequest
{
    [Required]
    public Guid WorkspaceId { get; set; }

    [Required]
    public Guid BoardId { get; set; }

    [Required]
    public List<Guid> ItemIds { get; set; } = [];
}
