using System.ComponentModel.DataAnnotations;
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
    private readonly CategoryQuery _categoryQuery;
    private readonly ICryptoService _crypto;
    private readonly IWorkspaceRealtimeNotifier _realtime;
    private readonly IWorkspaceActivityLog _activityLog;
    private readonly INotificationService _notifications;
    private readonly ILogger<ItemEndpoints> _logger;

    public ItemEndpoints(
        DataContext context,
        WorkspaceQuery workspaceQuery,
        BoardQuery boardQuery,
        CategoryQuery categoryQuery,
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
        _categoryQuery = categoryQuery;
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
                   ?? ConcurrentUpdate;
        }

        // The only 409 from the work is a taken id: the same create, sent twice at once, may have just won.
        if (outcome.Failure is ConflictObjectResult)
            return await ExistingItemResponseAsync(request.Id, auth.Member, dataKey, ct) ?? outcome.Failure;

        if (outcome.Failure is not null) return outcome.Failure;
        var created = outcome.Value!;

        // Not tied to the request: the client going away must not leave the old counts cached.
        await _boardQuery.InvalidateBoardDetailsAsync(request.WorkspaceId, CancellationToken.None);
        if (created.CategoryId is not null)
            await _categoryQuery.InvalidateCategoriesAsync(request.WorkspaceId, CancellationToken.None);
        await _workspaceQuery.InvalidateWorkspacesAsync(auth.Member.UserId, CancellationToken.None);
        await _realtime.NotifyBoardChangesAsync(request.WorkspaceId, [request.BoardId], SignalRConnectionIdToExclude);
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
    [ProducesResponseType(StatusCodes.Status409Conflict)]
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

        if (request.TargetBoardId == Guid.Empty)
            return BadRequest(new { error = "TargetBoardId is invalid." });

        var logging = await _activityLog.PrimeAsync(auth.Member, ct);

        TxOutcome<PatchedItem>? outcome;
        try
        {
            // Someone may move, edit or archive the item at the same time. The helper then starts over with what it is by then.
            outcome = await SerializableTransaction.RunAsync(_context, _logger, "Update item", async () =>
            {
                var item = await _context.Items
                    .Where(i => i.Id == id && i.Board.WorkspaceId == request.WorkspaceId)
                    .FirstOrDefaultAsync(ct);

                if (item is null)
                    return TxOutcome<PatchedItem>.Fail(NotFound(new { error = "Item not found or not owned by user." }));

                var before = ItemSnapshot.Of(item);
                var moveTarget = request.TargetBoardId is Guid targetBoardId && targetBoardId != item.BoardId
                    ? targetBoardId
                    : (Guid?)null;

                var fieldError = await EditItemAsync(item, before, request, moveTarget, auth.Member, dataKey, logging, ct);
                if (fieldError is not null) return TxOutcome<PatchedItem>.Fail(fieldError);

                // Before the move: it changes the row without EF knowing.
                await _context.SaveChangesAsync(ct);
                if (moveTarget is Guid destinationBoardId)
                    await MovePrivateItemAsync(id, destinationBoardId, request.WorkspaceId, afterItemId: null, ct);

                return TxOutcome<PatchedItem>.Ok(new PatchedItem(item, before, moveTarget));
            }, ct);
        }
        catch (DbUpdateException)
        {
            return BadRequest(new { error = "Failed to update item." });
        }
        catch (PostgresException ex) when (IsMoveRefused(ex))
        {
            return MoveFailed;
        }

        if (outcome is null) return ConcurrentUpdate;
        if (outcome.Failure is not null) return outcome.Failure;
        var saved = outcome.Value!;
        var boardId = saved.MoveTarget ?? saved.Before.BoardId;

        // Not tied to the request: the client going away must not leave the old counts cached.
        if (saved.MoveTarget is not null)
            await _boardQuery.InvalidateBoardDetailsAsync(request.WorkspaceId, CancellationToken.None);
        if (saved.Item.CategoryId != saved.Before.CategoryId)
            await _categoryQuery.InvalidateCategoriesAsync(request.WorkspaceId, CancellationToken.None);
        await _realtime.NotifyBoardChangesAsync(
            request.WorkspaceId, [saved.Before.BoardId, boardId], SignalRConnectionIdToExclude);
        await NotifyAssigneeAsync(
            auth.Member, id, saved.Before.AssigneeUserId, saved.Item.AssigneeUserId, boardId, saved.Item.Name, dataKey);

        var memberIds = await _workspaceQuery.GetVisibleMemberIdsAsync(auth.Member, ct);
        return Ok(ItemResponse(saved.Item, dataKey, memberIds, saved.MoveTarget));
    }

    /// <param name="Item">The saved item. It still has the board and place from before the move.</param>
    /// <param name="MoveTarget">The board it moved to, or null when it stayed.</param>
    private sealed record PatchedItem(Item Item, ItemSnapshot Before, Guid? MoveTarget);

    private sealed record ItemSnapshot(
        string Name,
        string Description,
        ItemPriority Priority,
        Guid? CategoryId,
        Guid? AssigneeUserId,
        Guid BoardId)
    {
        public static ItemSnapshot Of(Item item) => new(
            item.Name, item.Description, item.Priority, item.CategoryId, item.AssigneeUserId, item.BoardId);
    }

    /// <summary>
    /// Sets the new values on a loaded item, and counts and logs the edit when they change something. Call inside the
    /// transaction that saves it. Returns the error when a value isn't allowed.
    /// </summary>
    /// <param name="moveTarget">The board it moves to in the same save, for the log entry.</param>
    private async Task<ActionResult?> EditItemAsync(
        Item item,
        ItemSnapshot before,
        UpdateItemRequest request,
        Guid? moveTarget,
        WorkspaceMember actor,
        byte[] dataKey,
        bool logging,
        CancellationToken ct)
    {
        var fieldError = await ApplyItemFields(item, request, dataKey, actor.IsShared, ct);
        if (fieldError is not null) return fieldError;

        if (FieldsChanged(item, before, dataKey))
            item.EditCount++;

        if (!logging) return null;
        var payload = await ItemUpdatePayloadAsync(item, before, moveTarget, actor.WorkspaceId, dataKey, ct);
        if (payload is not null)
            await RecordItemUpdateAsync(actor, item.Id, payload, ct);
        return null;
    }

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
    /// it either waits and then finds this entry, or came first, and then the transaction starts over with an item that
    /// isn't assigned to them.
    /// </summary>
    private async Task RecordItemUpdateAsync(
        WorkspaceMember actor,
        Guid itemId,
        ItemUpdatedLogPayload payload,
        CancellationToken ct)
    {
        if (payload.Changes.AssigneeUserId is [Guid previous, _])
            await _context.LockAccountsAsync([previous], ct);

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

    /// <summary>The item, or the place to move it to, isn't in this workspace.</summary>
    private ActionResult MoveFailed => BadRequest(new { error = "Failed to move item." });

    /// <summary>Whether the move function itself said no (<see cref="MoveFailed"/>). Any other error is a fault of ours.</summary>
    private static bool IsMoveRefused(PostgresException ex) => ex.SqlState == PostgresErrorCodes.RaiseException;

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
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<ItemDto>> MoveItem(Guid id, [FromBody] MoveUserItemRequest request, CancellationToken ct = default)
    {
        if (request.AfterItemId.HasValue && request.AfterItemId.Value == id)
            return BadRequest(new { error = "Cannot place an item after itself." });

        var auth = await AuthorizeAsync(request.WorkspaceId, WorkspaceCapability.EditItems, ct);
        if (!auth.Succeeded) return Reject(auth);

        var logging = await _activityLog.PrimeAsync(auth.Member, ct);
        var dataKey = logging ? await _workspaceQuery.GetWorkspaceDataKeyAsync(request.WorkspaceId, ct) : null;

        TxOutcome<Guid>? outcome;
        try
        {
            // Two people moving to the same place collide on it; the helper retries the loser.
            outcome = await SerializableTransaction.RunAsync(_context, _logger, "Move item", async () =>
            {
                var source = await _context.Items
                    .AsNoTracking()
                    .Where(i => i.Id == id && i.Board.WorkspaceId == request.WorkspaceId)
                    .Select(i => new { i.Name, i.BoardId })
                    .FirstOrDefaultAsync(ct);
                if (source is null) return TxOutcome<Guid>.Fail(MoveFailed);

                await MovePrivateItemAsync(id, request.TargetBoardId, request.WorkspaceId, request.AfterItemId, ct);

                if (dataKey is not null)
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

                return TxOutcome<Guid>.Ok(source.BoardId);
            }, ct);
        }
        catch (PostgresException ex) when (IsMoveRefused(ex))
        {
            return MoveFailed;
        }

        if (outcome is null) return ConcurrentUpdate;
        if (outcome.Failure is not null) return outcome.Failure;

        // Not tied to the request: the client going away must not leave the old boards cached.
        await _boardQuery.InvalidateBoardDetailsAsync(request.WorkspaceId, CancellationToken.None);
        await _realtime.NotifyBoardChangesAsync(
            request.WorkspaceId, [outcome.Value, request.TargetBoardId], SignalRConnectionIdToExclude);
        return Ok();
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
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult> MoveMultipleItems([FromBody] BulkMoveRequest request, CancellationToken ct = default)
    {
        if (request.Moves.Count == 0)
            return BadRequest(new { error = "Moves list must not be empty." });

        if (request.Moves.Count > 100)
            return BadRequest(new { error = "Cannot move more than 100 items at once." });

        // JSON can hold a null here, whatever the type says.
        if (request.Moves.Any(m => m is null))
            return BadRequest(new { error = "Moves list must not contain null." });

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

        var itemIds = request.Moves.ConvertAll(m => m.ItemId);
        var targetBoardIds = request.Moves.ConvertAll(m => m.TargetBoardId);

        TxOutcome<List<Guid>>? outcome;
        try
        {
            outcome = await SerializableTransaction.RunAsync(_context, _logger, "Move items", async () =>
            {
                var sourceBoardIds = await BoardIdsAsync(itemIds, request.WorkspaceId, ct);

                foreach (var move in request.Moves)
                    await MovePrivateItemAsync(move.ItemId, move.TargetBoardId, request.WorkspaceId, move.AfterItemId, ct);

                if (dataKey is not null)
                {
                    var names = await ItemNamesAsync(itemIds, request.WorkspaceId, dataKey, _ => true, ct);
                    await RecordItemsMovedAsync(auth.Member, NamesInOrder(itemIds, names), targetBoardIds, dataKey, ct);
                    await _context.SaveChangesAsync(ct);
                }

                return TxOutcome<List<Guid>>.Ok([.. sourceBoardIds, .. targetBoardIds]);
            }, ct);
        }
        catch (PostgresException ex) when (IsMoveRefused(ex))
        {
            return MoveFailed;
        }

        if (outcome is null) return ConcurrentUpdate;

        // Not tied to the request: the client going away must not leave the old boards cached.
        await _boardQuery.InvalidateBoardDetailsAsync(request.WorkspaceId, CancellationToken.None);
        await _realtime.NotifyBoardChangesAsync(request.WorkspaceId, outcome.Value!, SignalRConnectionIdToExclude);
        return Ok();
    }

    /// <summary>
    /// Logs a bulk move. The entry names the board only when all the items went to the same one.
    /// </summary>
    /// <param name="names">The first moved items (<see cref="NamesInOrder"/>).</param>
    /// <param name="targetBoardIds">Where each moved item went, one for each.</param>
    private async Task RecordItemsMovedAsync(
        WorkspaceMember actor, List<string> names, List<Guid> targetBoardIds, byte[] dataKey, CancellationToken ct)
    {
        var toBoard = targetBoardIds.Distinct().Count() == 1
            ? (await BoardNamesAsync(targetBoardIds, actor.WorkspaceId, dataKey, ct)).GetValueOrDefault(targetBoardIds[0])
            : null;
        await _activityLog.RecordAsync(
            actor, WorkspaceLogAction.ItemsMoved, WorkspaceLogEntityType.Item, null,
            new ItemsLogPayload(targetBoardIds.Count, names, ToBoard: toBoard), ct);
    }

    /// <summary>
    /// Change the name, description and place of several items in one request: all of them, or none when one fails. The
    /// moves run in the order of the list, so an item can go after one that moved before it. The frontend moves the
    /// selected cards with it.
    /// </summary>
    [HttpPatch("bulk")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult> BulkPatchItem([FromBody] BulkPatchItemRequest request, CancellationToken ct = default)
    {
        if (request.Items.Count == 0)
            return BadRequest(new { error = "Items list must not be empty." });

        if (request.Items.Count > 100)
            return BadRequest(new { error = "Cannot update more than 100 items at once." });

        // JSON can hold a null here, whatever the type says.
        if (request.Items.Any(i => i is null))
            return BadRequest(new { error = "Items list must not contain null." });

        var itemIds = request.Items.ConvertAll(i => i.Id);
        if (itemIds.Distinct().Count() != itemIds.Count)
            return BadRequest(new { error = "Duplicate item IDs in request." });

        if (request.Items.Any(i => i.AfterItemId == i.Id))
            return BadRequest(new { error = "Cannot place an item after itself." });

        if (request.Items.Any(i => i.AfterItemId is not null && i.TargetBoardId is null))
            return BadRequest(new { error = "AfterItemId needs a TargetBoardId." });

        var auth = await AuthorizeAsync(request.WorkspaceId, WorkspaceCapability.EditItems, ct);
        if (!auth.Succeeded) return Reject(auth);

        var dataKey = await _workspaceQuery.GetWorkspaceDataKeyAsync(request.WorkspaceId, ct);
        if (dataKey == null)
            return NotFound(new { error = "Workspace not found." });

        var logging = await _activityLog.PrimeAsync(auth.Member, ct);
        var moves = request.Items.FindAll(i => i.TargetBoardId is not null);
        var targetBoardIds = moves.ConvertAll(m => m.TargetBoardId!.Value);

        TxOutcome<List<Guid>>? outcome;
        try
        {
            outcome = await SerializableTransaction.RunAsync(_context, _logger, "Update items", async () =>
            {
                var items = await _context.Items
                    .Where(i => itemIds.Contains(i.Id) && i.Board.WorkspaceId == request.WorkspaceId)
                    .ToDictionaryAsync(i => i.Id, ct);

                if (items.Count != itemIds.Count)
                    return TxOutcome<List<Guid>>.Fail(
                        NotFound(new { error = "One or more items not found or not owned by user." }));

                foreach (var patch in request.Items)
                {
                    var item = items[patch.Id];
                    var fields = new UpdateItemRequest
                    {
                        WorkspaceId = request.WorkspaceId,
                        Name = patch.Name,
                        Description = patch.Description,
                    };
                    // The moves get one log entry together, below.
                    var fieldError = await EditItemAsync(
                        item, ItemSnapshot.Of(item), fields, moveTarget: null, auth.Member, dataKey, logging, ct);
                    if (fieldError is not null) return TxOutcome<List<Guid>>.Fail(fieldError);
                }

                if (logging && moves.Count > 0)
                {
                    var names = moves.Select(m => _crypto.Decrypt(items[m.Id].Name, dataKey));
                    await RecordItemsMovedAsync(
                        auth.Member, WorkspaceActivityLog.FirstNames(names), targetBoardIds, dataKey, ct);
                }

                // Before the moves: they change the rows without EF knowing.
                await _context.SaveChangesAsync(ct);
                foreach (var move in moves)
                    await MovePrivateItemAsync(
                        move.Id, move.TargetBoardId!.Value, request.WorkspaceId, move.AfterItemId, ct);

                return TxOutcome<List<Guid>>.Ok([.. items.Values.Select(i => i.BoardId), .. targetBoardIds]);
            }, ct);
        }
        catch (DbUpdateException)
        {
            return BadRequest(new { error = "Failed to update items." });
        }
        catch (PostgresException ex) when (IsMoveRefused(ex))
        {
            return MoveFailed;
        }

        if (outcome is null) return ConcurrentUpdate;
        if (outcome.Failure is not null) return outcome.Failure;

        // Not tied to the request: the client going away must not leave the old counts cached.
        if (moves.Count > 0)
            await _boardQuery.InvalidateBoardDetailsAsync(request.WorkspaceId, CancellationToken.None);
        await _realtime.NotifyBoardChangesAsync(request.WorkspaceId, outcome.Value!, SignalRConnectionIdToExclude);
        return NoContent();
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

            // After the update, which holds the items where they are until the commit.
            var boardIds = await BoardIdsAsync(request.ItemIds, request.WorkspaceId, ct);

            if (names is { Count: > 0 })
            {
                await _activityLog.RecordAsync(
                    auth.Member, WorkspaceLogAction.ItemsCategoryChanged, WorkspaceLogEntityType.Item, null,
                    new ItemsLogPayload(names.Count, NamesInOrder(request.ItemIds, names), CategoryName: categoryName),
                    ct);
                await _context.SaveChangesAsync(ct);
            }

            // Not tied to the request: the client going away must not leave the old counts cached.
            await transaction.CommitAsync(CancellationToken.None);
            await _categoryQuery.InvalidateCategoriesAsync(request.WorkspaceId, CancellationToken.None);
            await _realtime.NotifyBoardChangesAsync(request.WorkspaceId, boardIds, SignalRConnectionIdToExclude);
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

            // After the update, which holds the items where they are until the commit.
            var boardIds = await BoardIdsAsync(request.ItemIds, request.WorkspaceId, ct);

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
            await _realtime.NotifyBoardChangesAsync(request.WorkspaceId, boardIds, SignalRConnectionIdToExclude);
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

    /// <summary>The boards these items are on now.</summary>
    private Task<List<Guid>> BoardIdsAsync(
        IReadOnlyCollection<Guid> itemIds, Guid workspaceId, CancellationToken ct) =>
        _context.Items
            .AsNoTracking()
            .Where(i => itemIds.Contains(i.Id) && i.Board.WorkspaceId == workspaceId)
            .Select(i => i.BoardId)
            .Distinct()
            .ToListAsync(ct);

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

public class BulkPatchItemRequest
{
    [Required]
    public Guid WorkspaceId { get; set; }

    [Required]
    public List<BulkItemPatch> Items { get; set; } = [];
}

/// <summary>What changes about one item. Whatever is null stays as it is.</summary>
public class BulkItemPatch
{
    [Required]
    public Guid Id { get; set; }

    [MaxLength(40)]
    public string? Name { get; set; }

    [MaxLength(200)]
    public string? Description { get; set; }

    /// <summary>Moves the item to this board, or within it when the item is already there.</summary>
    public Guid? TargetBoardId { get; set; }

    /// <summary>The item to go after on the target board. Null moves the item to the top.</summary>
    public Guid? AfterItemId { get; set; }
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
