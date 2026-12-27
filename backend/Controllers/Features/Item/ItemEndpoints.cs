using System.ComponentModel.DataAnnotations;
using System.Data;
using System.Linq.Expressions;
using backend.Authorization;
using backend.Data;
using backend.Models;
using backend.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using NpgsqlTypes;
using backend.SignalR;
using backend.Util;
using backend.Controllers;

namespace backend.Features;

[ApiController]
[Route("api/Item")]
public class ItemEndpoints : WorkspaceScopedController
{
    private readonly DataContext _context;
    private readonly WorkspaceQuery _workspaceQuery;
    private readonly BoardQuery _boardQuery;
    private readonly ICryptoService _crypto;
    private readonly IWorkspaceRealtimeNotifier _realtime;
    private readonly IWorkspaceActivityLog _activityLog;
    private readonly INotificationService _notifications;
    private readonly ILogger<ItemEndpoints> _logger;

    public ItemEndpoints(
        DataContext context,
        WorkspaceQuery workspaceQuery,
        BoardQuery boardQuery,
        ICryptoService crypto,
        IWorkspaceRealtimeNotifier realtime,
        IWorkspaceActivityLog activityLog,
        INotificationService notifications,
        ILogger<ItemEndpoints> logger,
        IWorkspaceAuthorizer workspaceAuthorizer)
        : base(workspaceAuthorizer)
    {
        _context = context;
        _workspaceQuery = workspaceQuery;
        _boardQuery = boardQuery;
        _crypto = crypto;
        _realtime = realtime;
        _activityLog = activityLog;
        _notifications = notifications;
        _logger = logger;
    }

    /// <summary>
    /// Add a new item to the top of a board's linked list when the caller can edit items.
    /// </summary>
    [HttpPost]
    [Produces("application/json")]
    [ProducesResponseType(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<ItemDto>> AddItemToTop([FromBody] CreateItemRequest request,
        CancellationToken ct = default)
    {
        if (request.Id == Guid.Empty)
            return BadRequest(new { error = "Item Id is required." });

        if (request.WorkspaceId == Guid.Empty || request.BoardId == Guid.Empty)
            return BadRequest(new { error = "WorkspaceId and BoardId are required." });

        var auth = await AuthorizeAsync(request.WorkspaceId, WorkspaceCapability.EditItems, ct);
        if (!auth.Succeeded) return Reject(auth);

        var dataKey = await _workspaceQuery.GetWorkspaceDataKeyAsync(request.WorkspaceId, ct);
        if (dataKey == null)
            return NotFound(new { error = "Workspace not found." });

        // The client picks the id, so a retry of a create that already committed is answered with that item.
        var replay = await ExistingItemResponseAsync(request.Id, auth.Member, dataKey, ct);
        if (replay is not null) return replay;

        Guid? assigneeUserId = null;
        if (auth.Member.IsShared)
        {
            var assignee = await ResolveAssigneeAsync(request.WorkspaceId, request.AssigneeUserId, ct);
            if (assignee.Error is not null) return assignee.Error;
            assigneeUserId = assignee.UserId;
        }

        var logging = await _activityLog.PrimeAsync(auth.Member, ct);

        var trimmedName = request.Name.Trim();
        var description = request.Description ?? string.Empty;

        TxOutcome<Item>? outcome;
        try
        {
            // Two people adding to the same board collide on its head; the helper retries the loser.
            outcome = await SerializableTransaction.RunAsync(_context, _logger, "Add item", async () =>
            {
                var board = await _context.Boards
                    .AsNoTracking()
                    .Where(b => b.Id == request.BoardId && b.WorkspaceId == request.WorkspaceId)
                    .Select(b => new
                    {
                        b.Name,
                        CategoryAllowed = request.CategoryId == null
                            || request.CategoryId == Guid.Empty
                            || b.Workspace.Categories!.Any(c => c.Id == request.CategoryId),
                        IdTaken = _context.Items.Any(i => i.Id == request.Id)
                            || _context.ArchivedItems.Any(i => i.Id == request.Id),
                    })
                    .SingleOrDefaultAsync(ct);

                if (board is null)
                    return TxOutcome<Item>.Fail(NotFound(new { error = "Board not found." }));

                if (board.IdTaken)
                    return TxOutcome<Item>.Fail(Conflict(new { error = "An item with this id already exists." }));

                if (!board.CategoryAllowed)
                    return TxOutcome<Item>.Fail(
                        BadRequest(new { error = "Category not found or not in this workspace." }));

                var currentHead = await _context.Items
                    .Where(i => i.BoardId == request.BoardId && i.PreviousItem == null)
                    .SingleOrDefaultAsync(ct);

                var newItem = new Item
                {
                    Id = request.Id,
                    Name = _crypto.Encrypt(trimmedName, dataKey),
                    Description = _crypto.Encrypt(description, dataKey),
                    Priority = request.Priority,
                    BoardId = request.BoardId,
                    PreviousItem = null,
                    CategoryId = request.CategoryId == Guid.Empty ? null : request.CategoryId,
                    AssigneeUserId = assigneeUserId
                };

                await _context.Items.AddAsync(newItem, ct);

                if (currentHead is not null)
                    currentHead.PreviousItem = newItem.Id;

                if (logging)
                    await _activityLog.RecordAsync(
                        auth.Member, WorkspaceLogAction.ItemCreated, WorkspaceLogEntityType.Item, newItem.Id,
                        new NameLogPayload(trimmedName, _crypto.Decrypt(board.Name, dataKey)), ct);

                await _context.SaveChangesAsync(ct);
                return TxOutcome<Item>.Ok(newItem);
            }, ct);
        }
        catch (DbUpdateException)
        {
            return Conflict(new { error = "Failed to add item due to a database conflict." });
        }

        if (outcome is null)
        {
            // Every attempt lost a race. One of them may have been this same create, sent twice.
            return await ExistingItemResponseAsync(request.Id, auth.Member, dataKey, ct)
                   ?? (ActionResult<ItemDto>)Conflict(new { error = "Concurrent update detected. Please retry." });
        }

        // The only 409 from the work is a taken id: the same create, sent twice at once, may have just won.
        if (outcome.Failure is ConflictObjectResult)
            return await ExistingItemResponseAsync(request.Id, auth.Member, dataKey, ct) ?? outcome.Failure;

        if (outcome.Failure is not null) return outcome.Failure;
        var created = outcome.Value!;

        // Not tied to the request: the client going away must not leave the old boards cached.
        await _boardQuery.InvalidateBoardDetailsAsync(request.WorkspaceId, CancellationToken.None);
        await _workspaceQuery.InvalidateWorkspacesAsync(auth.Member.UserId, CancellationToken.None);
        await _realtime.NotifyAsync(request.WorkspaceId, WorkspaceRealtimeTopic.BoardData, SignalRConnectionIdToExclude);
        await NotifyAssigneeAsync(
            auth.Member, created.Id, previousAssignee: null, created.AssigneeUserId, request.BoardId,
            created.Name, dataKey);

        var dto = new ItemDto
        {
            Id = created.Id,
            Name = trimmedName,
            Description = description,
            Priority = created.Priority,
            PreviousItem = created.PreviousItem,
            BoardId = created.BoardId,
            CategoryId = created.CategoryId,
            AssigneeUserId = created.AssigneeUserId,
        };

        return CreatedAtAction(nameof(AddItemToTop), new { id = created.Id }, dto);
    }

    /// <summary>
    /// The item with <paramref name="itemId"/> on a board of the caller's workspace, or null when there is none.
    /// </summary>
    private async Task<ActionResult<ItemDto>?> ExistingItemResponseAsync(
        Guid itemId,
        WorkspaceMember member,
        byte[] dataKey,
        CancellationToken ct)
    {
        var existing = await _context.Items
            .AsNoTracking()
            .FirstOrDefaultAsync(i => i.Id == itemId && i.Board.WorkspaceId == member.WorkspaceId, ct);
        if (existing is null)
            return null;

        var memberIds = await _workspaceQuery.GetVisibleMemberIdsAsync(member, ct);
        return Ok(ItemResponse(existing, dataKey, memberIds, moveTarget: null));
    }


    ///<summary>
    /// Update data of the item with a Patch request
    /// </summary>
    [HttpPatch("{id:guid}")]
    [Produces("application/json")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ItemDto>> PatchItem(
        Guid id,
        [FromBody] UpdateItemRequest request,
        CancellationToken ct = default)
    {
        if (request.WorkspaceId == Guid.Empty)
            return BadRequest(new { error = "WorkspaceId is required." });

        var auth = await AuthorizeAsync(request.WorkspaceId, WorkspaceCapability.EditItems, ct);
        if (!auth.Succeeded) return Reject(auth);

        var dataKey = await _workspaceQuery.GetWorkspaceDataKeyAsync(request.WorkspaceId, ct);
        if (dataKey == null)
            return NotFound(new { error = "Workspace not found." });

        var item = await _context.Items
            .Where(i => i.Id == id && i.Board.WorkspaceId == request.WorkspaceId)
            .FirstOrDefaultAsync(ct);

        if (item is null)
            return NotFound(new { error = "Item not found or not owned by user." });

        if (request.TargetBoardId == Guid.Empty)
            return BadRequest(new { error = "TargetBoardId is invalid." });

        var moveTarget = request.TargetBoardId is Guid targetBoardId && targetBoardId != item.BoardId
            ? targetBoardId
            : (Guid?)null;

        var logging = await _activityLog.PrimeAsync(auth.Member, ct);

        var before = new ItemSnapshot(
            item.Name, item.Description, item.Priority, item.CategoryId, item.AssigneeUserId, item.BoardId);

        var fieldError = await ApplyItemFields(item, request, dataKey, auth.Member!.IsShared, ct);
        if (fieldError is not null) return fieldError;

        if (FieldsChanged(item, before, dataKey))
            item.EditCount++;

        var updatePayload = logging
            ? await ItemUpdatePayloadAsync(item, before, moveTarget, request.WorkspaceId, dataKey, ct)
            : null;

        if (moveTarget is Guid destinationBoardId)
        {
            await using var transaction = await _context.Database.BeginTransactionAsync(
                IsolationLevel.Serializable, ct);
            try
            {
                if (updatePayload is not null)
                    await RecordItemUpdateAsync(auth.Member, id, updatePayload, ct);
                await _context.SaveChangesAsync(ct);
                await MovePrivateItemAsync(
                    id,
                    destinationBoardId,
                    request.WorkspaceId,
                    afterItemId: null,
                    ct);
                _context.Entry(item).State = EntityState.Detached;
                await transaction.CommitAsync(CancellationToken.None);
            }
            catch (DbUpdateException ex)
            {
                await transaction.RollbackAsync(ct);
                return PostgresConcurrency.IsSerializationFailure(ex)
                    ? ConcurrentUpdate
                    : BadRequest(new { error = "Failed to update item." });
            }
            catch (PostgresException ex)
            {
                await transaction.RollbackAsync(ct);
                return MoveFailure(ex);
            }
        }
        else
        {
            await using var transaction = updatePayload is null
                ? null
                : await _context.Database.BeginTransactionAsync(ct);
            try
            {
                if (updatePayload is not null)
                    await RecordItemUpdateAsync(auth.Member, id, updatePayload, ct);
                // Without a transaction the save is the commit.
                await _context.SaveChangesAsync(transaction is null ? CancellationToken.None : ct);
                if (transaction is not null)
                    await transaction.CommitAsync(CancellationToken.None);
            }
            catch (DbUpdateException)
            {
                return BadRequest(new { error = "Failed to update item." });
            }
        }

        // Not tied to the request: the client going away must not leave the old boards cached.
        if (moveTarget is not null)
            await _boardQuery.InvalidateBoardDetailsAsync(request.WorkspaceId, CancellationToken.None);
        await _realtime.NotifyAsync(request.WorkspaceId, WorkspaceRealtimeTopic.BoardData, SignalRConnectionIdToExclude);
        await NotifyAssigneeAsync(
            auth.Member!, id, before.AssigneeUserId, item.AssigneeUserId, moveTarget ?? before.BoardId,
            item.Name, dataKey);

        var memberIds = await _workspaceQuery.GetVisibleMemberIdsAsync(auth.Member, ct);
        return Ok(ItemResponse(item, dataKey, memberIds, moveTarget));
    }

    private sealed record ItemSnapshot(
        string Name,
        string Description,
        ItemPriority Priority,
        Guid? CategoryId,
        Guid? AssigneeUserId,
        Guid BoardId);

    private bool FieldsChanged(Item item, ItemSnapshot before, byte[] dataKey) =>
        item.Priority != before.Priority
        || item.CategoryId != before.CategoryId
        || item.AssigneeUserId != before.AssigneeUserId
        || TextChanged(before.Name, item.Name, dataKey)
        || TextChanged(before.Description, item.Description, dataKey);

    /// <summary>Compares the plain text: encrypting the same text twice never gives the same result.</summary>
    private bool TextChanged(string before, string after, byte[] dataKey) =>
        before != after && _crypto.Decrypt(before, dataKey) != _crypto.Decrypt(after, dataKey);

    /// <summary>The ItemUpdated payload, or null when the patch changed nothing.</summary>
    private async Task<ItemUpdatedLogPayload?> ItemUpdatePayloadAsync(
        Item item,
        ItemSnapshot before,
        Guid? moveTarget,
        Guid workspaceId,
        byte[] dataKey,
        CancellationToken ct)
    {
        var oldName = _crypto.Decrypt(before.Name, dataKey);
        var newName = _crypto.Decrypt(item.Name, dataKey);

        string?[]? board = null;
        if (moveTarget is Guid target)
        {
            var boards = await BoardNamesAsync([before.BoardId, target], workspaceId, dataKey, ct);
            board = [boards.GetValueOrDefault(before.BoardId), boards.GetValueOrDefault(target)];
        }

        var changes = new ItemChangesLogPayload(
            Name: WorkspaceActivityLog.Change(oldName, newName),
            Priority: WorkspaceActivityLog.Change(before.Priority.ToString(), item.Priority.ToString()),
            CategoryName: before.CategoryId == item.CategoryId
                ? null
                : [await CategoryNameAsync(before.CategoryId, dataKey, ct), await CategoryNameAsync(item.CategoryId, dataKey, ct)],
            AssigneeUserId: WorkspaceActivityLog.Change(before.AssigneeUserId, item.AssigneeUserId),
            Board: board,
            DescriptionChanged: TextChanged(before.Description, item.Description, dataKey) ? true : null);

        return changes.IsEmpty ? null : new ItemUpdatedLogPayload(newName, changes);
    }

    /// <summary>
    /// Logs a changed item. Call inside the transaction that saves it. The entry names the previous assignee inside its
    /// encrypted payload, where no foreign key can clear the id, so their account is locked the way a key would: deleting
    /// it either waits and then finds this entry, or came first, and then the entry doesn't name them.
    /// </summary>
    private async Task RecordItemUpdateAsync(
        WorkspaceMember actor,
        Guid itemId,
        ItemUpdatedLogPayload payload,
        CancellationToken ct)
    {
        if (payload.Changes.AssigneeUserId is [Guid previous, var assignee]
            && !(await _context.LockAccountsAsync([previous], ct)).Contains(previous))
        {
            var changes = payload.Changes with { AssigneeUserId = [WorkspaceActivityLog.DeletedAccountUserId, assignee] };
            payload = payload with { Changes = changes };
        }

        await _activityLog.RecordAsync(
            actor, WorkspaceLogAction.ItemUpdated, WorkspaceLogEntityType.Item, itemId, payload, ct);
    }

    private async Task<ActionResult?> ApplyItemFields(
        Item item,
        UpdateItemRequest request,
        byte[] dataKey,
        bool isShared,
        CancellationToken ct)
    {
        string? name = null;
        if (request.Name is not null)
        {
            var trimmedName = request.Name.Trim();
            if (trimmedName.Length == 0)
                return BadRequest(new { error = "Name is required." });

            name = _crypto.Encrypt(trimmedName, dataKey);
        }

        string? description = request.Description is not null
            ? _crypto.Encrypt(request.Description.Trim(), dataKey)
            : null;

        Guid? categoryId = null;
        var setCategory = request.CategoryId.HasValue;
        if (setCategory && request.CategoryId!.Value != Guid.Empty)
        {
            var categoryAllowed = await _context.Categories
                .AsNoTracking()
                .AnyAsync(c =>
                    c.Id == request.CategoryId.Value &&
                    c.WorkspaceId == request.WorkspaceId, ct);

            if (!categoryAllowed)
                return BadRequest(new { error = "Category not found or not owned by this workspace." });

            categoryId = request.CategoryId.Value;
        }

        Guid? assigneeUserId = null;
        var setAssignee = request.AssigneeUserIdSpecified;
        if (setAssignee && isShared)
        {
            var assignee = await ResolveAssigneeAsync(request.WorkspaceId, request.AssigneeUserId, ct);
            if (assignee.Error is not null) return assignee.Error;
            assigneeUserId = assignee.UserId;
        }

        if (name is not null)
            item.Name = name;
        if (description is not null)
            item.Description = description;
        if (request.Priority.HasValue)
            item.Priority = request.Priority.Value;
        if (setCategory)
            item.CategoryId = categoryId;
        if (setAssignee)
            item.AssigneeUserId = assigneeUserId;

        return null;
    }

    /// <summary>
    /// Tells the new assignee they were assigned. Call after the change has committed. Unassigning, keeping
    /// the same assignee and assigning yourself notify nobody. Best-effort: never fails the request, and not
    /// cancelled with it either.
    /// </summary>
    private async Task NotifyAssigneeAsync(
        WorkspaceMember actor,
        Guid itemId,
        Guid? previousAssignee,
        Guid? assignee,
        Guid boardId,
        string encryptedItemName,
        byte[] dataKey)
    {
        if (assignee is not Guid assigneeId || assignee == previousAssignee || assigneeId == actor.UserId) return;

        try
        {
            var names = await _context.Boards
                .AsNoTracking()
                .Where(b => b.Id == boardId && b.WorkspaceId == actor.WorkspaceId)
                .Select(b => new { Board = b.Name, Workspace = b.Workspace.Name })
                .FirstOrDefaultAsync();

            // Plain text here; the notification service encrypts the names with the workspace data key.
            await _notifications.CreateAsync(
                assigneeId,
                NotificationKind.ItemAssigned,
                actorUserId: actor.UserId,
                entityId: itemId,
                data: new NotificationData
                {
                    WorkspaceId = actor.WorkspaceId,
                    WorkspaceName = names is null ? null : _crypto.Decrypt(names.Workspace, dataKey),
                    BoardId = boardId,
                    BoardName = names is null ? null : _crypto.Decrypt(names.Board, dataKey),
                    ItemName = _crypto.Decrypt(encryptedItemName, dataKey),
                });
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to notify the assignee of item {ItemId}", itemId);
        }
    }

    /// <summary>
    /// Validates an assignee id for a shared workspace. A blank id resolves to no assignee;
    /// otherwise the user must hold access to the workspace.
    /// </summary>
    private async Task<(Guid? UserId, ActionResult? Error)> ResolveAssigneeAsync(
        Guid workspaceId,
        Guid? assigneeUserId,
        CancellationToken ct)
    {
        var (userId, error) = await WorkspaceAssigneeResolver.ResolveAsync(
            _context, workspaceId, assigneeUserId, ct);

        return error is null ? (userId, null) : (null, BadRequest(new { error }));
    }

    /// <param name="memberIds">Current members, or null in a private workspace, which shows no assignee.</param>
    private ItemDto ItemResponse(Item item, byte[] dataKey, IReadOnlySet<Guid>? memberIds, Guid? moveTarget) =>
        new()
        {
            Id = item.Id,
            Name = _crypto.Decrypt(item.Name, dataKey),
            Description = _crypto.Decrypt(item.Description, dataKey),
            Priority = item.Priority,
            PreviousItem = moveTarget is null ? item.PreviousItem : null,
            BoardId = moveTarget ?? item.BoardId,
            CategoryId = item.CategoryId,
            AssigneeUserId = memberIds is null ? null : FormerMembers.Visible(item.AssigneeUserId, memberIds),
            AssigneeIsFormer = memberIds is not null && FormerMembers.IsFormer(item.AssigneeUserId, memberIds),
        };

    /// <summary>409, so the client knows it lost a race and can retry, rather than a 400 or a 500.</summary>
    private ActionResult ConcurrentUpdate =>
        Conflict(new { error = "Concurrent update detected. Please retry." });

    private ActionResult MoveFailure(PostgresException ex)
    {
        if (PostgresConcurrency.IsSerializationFailure(ex))
            return ConcurrentUpdate;

        return BadRequest(new { error = "Failed to move item." });
    }

    private Task MovePrivateItemAsync(
        Guid itemId,
        Guid targetBoardId,
        Guid workspaceId,
        Guid? afterItemId,
        CancellationToken ct)
    {
        var parameters = new[]
        {
            new NpgsqlParameter("p_item_id", NpgsqlDbType.Uuid) { Value = itemId },
            new NpgsqlParameter("p_target_board_id", NpgsqlDbType.Uuid) { Value = targetBoardId },
            new NpgsqlParameter("p_workspace_id", NpgsqlDbType.Uuid) { Value = workspaceId },
            new NpgsqlParameter("p_after_item_id", NpgsqlDbType.Uuid)
                { Value = (object?)afterItemId ?? DBNull.Value },
        };

        return _context.Database.ExecuteSqlRawAsync(
            "SELECT public.move_private_item(@p_item_id, @p_target_board_id, @p_workspace_id, @p_after_item_id);",
            parameters,
            ct);
    }

    /// <summary>
    /// Move an item to a new position within or across boards (only if owned by authenticated user)
    /// </summary>
    [HttpPut("{id:guid}/move")]
    [Produces("application/json")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ItemDto>> MoveItem(Guid id, [FromBody] MoveUserItemRequest request, CancellationToken ct = default)
    {
        if (request.AfterItemId.HasValue && request.AfterItemId.Value == id)
            return BadRequest(new { error = "Cannot place an item after itself." });

        var auth = await AuthorizeAsync(request.WorkspaceId, WorkspaceCapability.EditItems, ct);
        if (!auth.Succeeded) return Reject(auth);

        var logging = await _activityLog.PrimeAsync(auth.Member, ct);
        var dataKey = logging ? await _workspaceQuery.GetWorkspaceDataKeyAsync(request.WorkspaceId, ct) : null;

        try
        {
            // Read Committed, like the function's own autocommit before: the transaction only ties the
            // log row to the move.
            await using var transaction = await _context.Database.BeginTransactionAsync(ct);

            var source = dataKey is null
                ? null
                : await _context.Items
                    .AsNoTracking()
                    .Where(i => i.Id == id && i.Board.WorkspaceId == request.WorkspaceId)
                    .Select(i => new { i.Name, i.BoardId })
                    .FirstOrDefaultAsync(ct);

            await MovePrivateItemAsync(
                id,
                request.TargetBoardId,
                request.WorkspaceId,
                request.AfterItemId,
                ct);

            if (source is not null && dataKey is not null)
            {
                var boards = await BoardNamesAsync(
                    [source.BoardId, request.TargetBoardId], request.WorkspaceId, dataKey, ct);
                await _activityLog.RecordAsync(
                    auth.Member, WorkspaceLogAction.ItemMoved, WorkspaceLogEntityType.Item, id,
                    new ItemMovedLogPayload(
                        _crypto.Decrypt(source.Name, dataKey),
                        boards.GetValueOrDefault(source.BoardId, ""),
                        boards.GetValueOrDefault(request.TargetBoardId, "")),
                    ct);
                await _context.SaveChangesAsync(ct);
            }

            // Not tied to the request: the client going away must not leave the old boards cached.
            await transaction.CommitAsync(CancellationToken.None);
            await _boardQuery.InvalidateBoardDetailsAsync(request.WorkspaceId, CancellationToken.None);
            await _realtime.NotifyAsync(request.WorkspaceId, WorkspaceRealtimeTopic.BoardData, SignalRConnectionIdToExclude);
            return Ok();
        }
        catch (PostgresException ex)
        {
            return MoveFailure(ex);
        }
    }

    /// <summary>
    /// Deprecated: the current frontend no longer calls this. Kept so clients built from master keep
    /// working; remove once those are gone.
    /// Move multiple items to new positions within or across boards (only if owned by authenticated user).
    /// Items are moved sequentially in the order provided, each reusing the existing move_private_item SQL function.
    /// </summary>
    [HttpPut("move/bulk")]
    [Produces("application/json")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> MoveMultipleItems([FromBody] BulkMoveRequest request, CancellationToken ct = default)
    {
        if (request.Moves.Count == 0)
            return BadRequest(new { error = "Moves list must not be empty." });

        if (request.Moves.Count > 100)
            return BadRequest(new { error = "Cannot move more than 100 items at once." });

        // Validate no item references itself as afterItemId
        var selfRef = request.Moves.FirstOrDefault(m => m.AfterItemId.HasValue && m.AfterItemId.Value == m.ItemId);
        if (selfRef != null)
            return BadRequest(new { error = $"Cannot place item {selfRef.ItemId} after itself." });

        if (request.Moves.Select(m => m.ItemId).Distinct().Count() != request.Moves.Count)
            return BadRequest(new { error = "Duplicate item IDs in moves list." });

        var auth = await AuthorizeAsync(request.WorkspaceId, WorkspaceCapability.EditItems, ct);
        if (!auth.Succeeded) return Reject(auth);

        var logging = await _activityLog.PrimeAsync(auth.Member, ct);
        var dataKey = logging ? await _workspaceQuery.GetWorkspaceDataKeyAsync(request.WorkspaceId, ct) : null;

        await using var transaction = await _context.Database.BeginTransactionAsync(
            IsolationLevel.Serializable, ct);

        try
        {
            var itemIds = request.Moves.Select(m => m.ItemId).ToList();
            var names = dataKey is null ? null : await ItemNamesAsync(itemIds, request.WorkspaceId, dataKey, _ => true, ct);

            foreach (var move in request.Moves)
            {
                var parameters = new[]
                {
                    new NpgsqlParameter("p_item_id", NpgsqlDbType.Uuid) { Value = move.ItemId },
                    new NpgsqlParameter("p_target_board_id", NpgsqlDbType.Uuid) { Value = move.TargetBoardId },
                    new NpgsqlParameter("p_workspace_id", NpgsqlDbType.Uuid) { Value = request.WorkspaceId },
                    new NpgsqlParameter("p_after_item_id", NpgsqlDbType.Uuid)
                        { Value = (object?)move.AfterItemId ?? DBNull.Value },
                };

                await _context.Database.ExecuteSqlRawAsync(
                    "SELECT public.move_private_item(@p_item_id, @p_target_board_id, @p_workspace_id, @p_after_item_id);",
                    parameters,
                    ct);
            }

            if (names is not null && dataKey is not null)
            {
                var targets = request.Moves.Select(m => m.TargetBoardId).Distinct().ToList();
                var toBoard = targets.Count == 1
                    ? (await BoardNamesAsync(targets, request.WorkspaceId, dataKey, ct)).GetValueOrDefault(targets[0])
                    : null;
                await _activityLog.RecordAsync(
                    auth.Member, WorkspaceLogAction.ItemsMoved, WorkspaceLogEntityType.Item, null,
                    new ItemsLogPayload(itemIds.Count, NamesInOrder(itemIds, names), ToBoard: toBoard), ct);
                await _context.SaveChangesAsync(ct);
            }

            // Not tied to the request: the client going away must not leave the old boards cached.
            await transaction.CommitAsync(CancellationToken.None);
            await _boardQuery.InvalidateBoardDetailsAsync(request.WorkspaceId, CancellationToken.None);
            await _realtime.NotifyAsync(request.WorkspaceId, WorkspaceRealtimeTopic.BoardData, SignalRConnectionIdToExclude);
            return Ok();
        }
        catch (PostgresException ex)
        {
            await transaction.RollbackAsync(ct);
            return MoveFailure(ex);
        }
    }

    /// <summary>
    /// Bulk change item category (only if all parent boards are owned by authenticated user).
    /// Send an empty CategoryId (Guid.Empty) to remove the category.
    /// </summary>
    [HttpPut("category/bulk")]
    [Produces("application/json")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> BulkChangeCategory([FromBody] BulkChangeCategoryRequest request, CancellationToken ct = default)
    {
        if (request.ItemIds.Count == 0)
            return BadRequest(new { error = "ItemIds list must not be empty." });

        if (request.ItemIds.Count > 100)
            return BadRequest(new { error = "Cannot update more than 100 items at once." });

        if (request.ItemIds.Distinct().Count() != request.ItemIds.Count)
            return BadRequest(new { error = "Duplicate item IDs in request." });

        var auth = await AuthorizeAsync(request.WorkspaceId, WorkspaceCapability.EditItems, ct);
        if (!auth.Succeeded) return Reject(auth);

        // Resolve the target CategoryId: Guid.Empty means remove, otherwise validate ownership
        Guid? resolvedCategoryId = null;
        if (request.CategoryId != null && request.CategoryId != Guid.Empty)
        {
            var categoryBelongsToUser = await _context.Categories
                .AsNoTracking()
                .AnyAsync(c => c.Id == request.CategoryId && c.WorkspaceId == request.WorkspaceId, ct);

            if (!categoryBelongsToUser)
                return BadRequest(new { error = "Category not found or not in this workspace." });

            resolvedCategoryId = request.CategoryId;
        }

        var logging = await _activityLog.PrimeAsync(auth.Member, ct);
        var dataKey = logging ? await _workspaceQuery.GetWorkspaceDataKeyAsync(request.WorkspaceId, ct) : null;
        var categoryName = dataKey is null ? null : await CategoryNameAsync(resolvedCategoryId, dataKey, ct);

        // Read Committed: one UPDATE, and the transaction only undoes it when an id is missing and ties the log
        // row to it. Serializable would only add 40001 aborts.
        await using var transaction = await _context.Database.BeginTransactionAsync(ct);
        try
        {
            // Only items that change are logged, so a repeated request leaves no second entry.
            var names = dataKey is null
                ? null
                : await ItemNamesAsync(
                    request.ItemIds, request.WorkspaceId, dataKey, i => i.CategoryId != resolvedCategoryId, ct);

            var affected = await _context.Items
                .Where(i => request.ItemIds.Contains(i.Id) && i.Board.WorkspaceId == request.WorkspaceId)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(i => i.EditCount, i => i.CategoryId == resolvedCategoryId ? i.EditCount : i.EditCount + 1)
                    .SetProperty(i => i.CategoryId, resolvedCategoryId), ct);

            if (affected != request.ItemIds.Count)
            {
                await transaction.RollbackAsync(ct);
                return NotFound(new { error = "One or more items not found or not owned by user." });
            }

            if (names is { Count: > 0 })
            {
                await _activityLog.RecordAsync(
                    auth.Member, WorkspaceLogAction.ItemsCategoryChanged, WorkspaceLogEntityType.Item, null,
                    new ItemsLogPayload(names.Count, NamesInOrder(request.ItemIds, names), CategoryName: categoryName),
                    ct);
                await _context.SaveChangesAsync(ct);
            }

            await transaction.CommitAsync(CancellationToken.None);
            await _realtime.NotifyAsync(request.WorkspaceId, WorkspaceRealtimeTopic.BoardData, SignalRConnectionIdToExclude);
            return Ok();
        }
        catch (Exception ex) when (PostgresConcurrency.IsSerializationFailure(ex))
        {
            // Only a deadlock (40P01) can occur at this isolation level.
            return ConcurrentUpdate;
        }
        catch (DbUpdateException)
        {
            return BadRequest(new { error = "Failed to bulk update item categories." });
        }
    }


    /// <summary>
    /// Bulk change item priority (only if all parent boards are owned by authenticated user)
    /// </summary>
    [HttpPut("prio/bulk")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> BulkChangePrio([FromBody] BulkChangePrio request, CancellationToken ct = default)
    {
        if (request.ItemIds.Count == 0)
            return BadRequest(new { error = "ItemIds list must not be empty." });

        if (request.ItemIds.Count > 100)
            return BadRequest(new { error = "Cannot update more than 100 items at once." });

        if (request.ItemIds.Distinct().Count() != request.ItemIds.Count)
            return BadRequest(new { error = "Duplicate item IDs in request." });

        var auth = await AuthorizeAsync(request.WorkspaceId, WorkspaceCapability.EditItems, ct);
        if (!auth.Succeeded) return Reject(auth);

        var logging = await _activityLog.PrimeAsync(auth.Member, ct);
        var dataKey = logging ? await _workspaceQuery.GetWorkspaceDataKeyAsync(request.WorkspaceId, ct) : null;

        // Read Committed, as in BulkChangeCategory.
        await using var transaction = await _context.Database.BeginTransactionAsync(ct);
        try
        {
            // Only items that change are logged, so a repeated request leaves no second entry.
            var names = dataKey is null
                ? null
                : await ItemNamesAsync(
                    request.ItemIds, request.WorkspaceId, dataKey, i => i.Priority != request.NewPriority, ct);

            // Single UPDATE statement with ownership check baked into the WHERE clause
            var affected = await _context.Items
                .Where(i => request.ItemIds.Contains(i.Id) && i.Board.WorkspaceId == request.WorkspaceId)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(i => i.EditCount, i => i.Priority == request.NewPriority ? i.EditCount : i.EditCount + 1)
                    .SetProperty(i => i.Priority, request.NewPriority), ct);

            if (affected != request.ItemIds.Count)
            {
                await transaction.RollbackAsync(ct);
                return NotFound(new { error = "One or more items not found or not owned by user." });
            }

            if (names is { Count: > 0 })
            {
                await _activityLog.RecordAsync(
                    auth.Member, WorkspaceLogAction.ItemsPriorityChanged, WorkspaceLogEntityType.Item, null,
                    new ItemsLogPayload(
                        names.Count, NamesInOrder(request.ItemIds, names), Priority: request.NewPriority.ToString()),
                    ct);
                await _context.SaveChangesAsync(ct);
            }

            await transaction.CommitAsync(CancellationToken.None);
            await _realtime.NotifyAsync(request.WorkspaceId, WorkspaceRealtimeTopic.BoardData, SignalRConnectionIdToExclude);
            return NoContent();
        }
        catch (Exception ex) when (PostgresConcurrency.IsSerializationFailure(ex))
        {
            // Only a deadlock (40P01) can occur at this isolation level.
            return ConcurrentUpdate;
        }
        catch (DbUpdateException)
        {
            return BadRequest(new { error = "Failed to bulk update item priorities." });
        }
    }



    // Live items have no delete endpoint. They leave a board through the archive
    // (POST /api/archive, POST /api/archive/bulk) and are deleted for good from there.

    /// <summary>Decrypted names of those of <paramref name="itemIds"/> that match <paramref name="filter"/>.</summary>
    private async Task<Dictionary<Guid, string>> ItemNamesAsync(
        IReadOnlyCollection<Guid> itemIds,
        Guid workspaceId,
        byte[] dataKey,
        Expression<Func<Item, bool>> filter,
        CancellationToken ct)
    {
        var rows = await _context.Items
            .AsNoTracking()
            .Where(i => itemIds.Contains(i.Id) && i.Board.WorkspaceId == workspaceId)
            .Where(filter)
            .Select(i => new { i.Id, i.Name })
            .ToListAsync(ct);
        return rows.ToDictionary(r => r.Id, r => _crypto.Decrypt(r.Name, dataKey));
    }

    private async Task<Dictionary<Guid, string>> BoardNamesAsync(
        IReadOnlyCollection<Guid> boardIds, Guid workspaceId, byte[] dataKey, CancellationToken ct)
    {
        var rows = await _context.Boards
            .AsNoTracking()
            .Where(b => boardIds.Contains(b.Id) && b.WorkspaceId == workspaceId)
            .Select(b => new { b.Id, b.Name })
            .ToListAsync(ct);
        return rows.ToDictionary(r => r.Id, r => _crypto.Decrypt(r.Name, dataKey));
    }

    private async Task<string?> CategoryNameAsync(Guid? categoryId, byte[] dataKey, CancellationToken ct)
    {
        if (categoryId is not Guid id || id == Guid.Empty) return null;
        var name = await _context.Categories
            .AsNoTracking()
            .Where(c => c.Id == id)
            .Select(c => c.Name)
            .FirstOrDefaultAsync(ct);
        return name is null ? null : _crypto.Decrypt(name, dataKey);
    }

    private static List<string> NamesInOrder(IEnumerable<Guid> itemIds, Dictionary<Guid, string> names) =>
        WorkspaceActivityLog.FirstNames(itemIds.Where(names.ContainsKey).Select(id => names[id]));
}

public class CreateItemRequest
{
    public Guid Id { get; set; }

    [Required]
    [MaxLength(40)]
    public string Name { get; set; } = string.Empty;

    [MaxLength(200)]
    public string? Description { get; set; }

    [EnumDataType(typeof(ItemPriority))]
    public ItemPriority Priority { get; set; } = ItemPriority.None; // Default to 0

    public Guid? CategoryId { get; set; }

    /// <summary>Optional collaborator to assign. Ignored in private workspaces.</summary>
    public Guid? AssigneeUserId { get; set; }

    [Required]
    public Guid WorkspaceId { get; set; }

    [Required]
    public Guid BoardId { get; set; }
}

public class UpdateItemRequest
{
    [MaxLength(40)]
    public string? Name { get; set; }

    [MaxLength(200)]
    public string? Description { get; set; }

    [Required]
    public Guid WorkspaceId { get; set; }

    public Guid? CategoryId { get; set; }

    [EnumDataType(typeof(ItemPriority))]
    public ItemPriority? Priority { get; set; }

    public Guid? AssigneeUserId { get; set; }

    public bool AssigneeUserIdSpecified { get; set; }

    /// <summary>
    /// When set to another board, the item is moved to the top of that board in the same transaction.
    /// </summary>
    public Guid? TargetBoardId { get; set; }

    /*public Guid? ColorTagId { get; set; }*/
}

public class MoveUserItemRequest
{
    [Required]
    public Guid TargetBoardId { get; set; }
    [Required]
    public Guid WorkspaceId { get; set; }
    public Guid? AfterItemId { get; set; }
}

public class BulkChangePrio
{
    [Required]
    public Guid WorkspaceId { get; set; }
    [Required]
    public List<Guid> ItemIds { get; set; } = [];
    [EnumDataType(typeof(ItemPriority))]
    public ItemPriority NewPriority { get; set; } = ItemPriority.None;
}

public class BulkChangeCategoryRequest
{
    [Required]
    public List<Guid> ItemIds { get; set; } = [];
    [Required]
    public Guid WorkspaceId { get; set; }

    public Guid? CategoryId { get; set; }
}

public class BulkMoveRequest
{
    [Required]
    public Guid WorkspaceId { get; set; }

    [Required]
    public List<BulkMoveItem> Moves { get; set; } = [];
}

public class BulkMoveItem
{
    [Required]
    public Guid ItemId { get; set; }

    [Required]
    public Guid TargetBoardId { get; set; }

    public Guid? AfterItemId { get; set; }
}
