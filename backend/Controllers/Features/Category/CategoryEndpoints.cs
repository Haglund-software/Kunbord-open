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
[Route("api/Category")]
[Produces("application/json")]
public class CategoryEndpoints : WorkspaceScopedController
{
    private readonly DataContext _context;
    private readonly WorkspaceQuery _workspaceQuery;
    private readonly CategoryQuery _categoryQuery;
    private readonly ArchiveQuery _archiveQuery;
    private readonly ColorQuery _colorQuery;
    private readonly ICryptoService _crypto;
    private readonly IWorkspaceRealtimeNotifier _realtime;
    private readonly IWorkspaceActivityLog _activityLog;
    private readonly ILogger<CategoryEndpoints> _logger;

    public CategoryEndpoints(
        DataContext context,
        WorkspaceQuery workspaceQuery,
        CategoryQuery categoryQuery,
        ArchiveQuery archiveQuery,
        ColorQuery colorQuery,
        ICryptoService crypto,
        IWorkspaceRealtimeNotifier realtime,
        IWorkspaceActivityLog activityLog,
        ILogger<CategoryEndpoints> logger,
        IWorkspaceAuthorizer workspaceAuthorizer)
        : base(workspaceAuthorizer)
    {
        _logger = logger;
        _context = context;
        _workspaceQuery = workspaceQuery;
        _categoryQuery = categoryQuery;
        _archiveQuery = archiveQuery;
        _colorQuery = colorQuery;
        _crypto = crypto;
        _realtime = realtime;
        _activityLog = activityLog;
    }

    /// <summary>
    /// Get all categories for the given workspace (must be owned by authenticated user)
    /// </summary>
    [HttpGet]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<IEnumerable<CategoryDto>>> GetCategories(
        [FromQuery] Guid workspaceId, CancellationToken ct = default)
    {
        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.View, ct);
        if (!auth.Succeeded) return Reject(auth);

        var categories = await _categoryQuery.GetCategoriesAsync(workspaceId, ct);
        return Ok(categories);
    }

    /// <summary>
    /// Create a new category in the given workspace (owned by authenticated user)
    /// </summary>
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<CategoryDto>> CreateCategory(
        [FromQuery] Guid workspaceId,
        [FromBody] CategoryRequest request,
        CancellationToken ct = default)
    {
        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.ManageCategories, ct);
        if (!auth.Succeeded) return Reject(auth);

        var name = request.Name.Trim();
        if (string.IsNullOrEmpty(name))
            return BadRequest(new { error = "Category name cannot be empty." });

        var dataKey = await _workspaceQuery.GetWorkspaceDataKeyAsync(workspaceId, ct);
        if (dataKey == null)
            return BadRequest(new { error = "Workspace not found." });

        if (request.ColorTagId != null)
        {
            var colors = await _colorQuery.GetColorsAsync(ct);

            var validColorTagId = colors.Any(c => c.Id == request.ColorTagId);

            if (!validColorTagId)
            {
                return BadRequest(new { error = "Color tag not found." });
            }

        }

        // Before any change is tracked: the settings lookup may save a missing settings row.
        await _activityLog.PrimeAsync(auth.Member, ct);

        // The duplicate-name check is re-read inside the transaction, so a double submit or two people adding at
        // once cannot create the same name twice.
        TxOutcome<Category>? outcome;
        try
        {
            outcome = await SerializableTransaction.RunAsync(_context, _logger, "Create category", async () =>
            {
                // Names are encrypted, so the duplicate check decrypts them.
                var existingNames = await _context.Categories
                    .AsNoTracking()
                    .Where(c => c.WorkspaceId == workspaceId)
                    .Select(c => c.Name)
                    .ToListAsync(ct);

                if (existingNames.Any(encName => _crypto.Decrypt(encName, dataKey) == name))
                    return TxOutcome<Category>.Fail(
                        Conflict(new { error = "A category with this name already exists." }));

                var created = new Category
                {
                    Id = Guid.CreateVersion7(),
                    Name = _crypto.Encrypt(name, dataKey),
                    ColorTagId = request.ColorTagId,
                    WorkspaceId = workspaceId,
                };

                await _context.Categories.AddAsync(created, ct);

                await _activityLog.RecordAsync(
                    auth.Member, WorkspaceLogAction.CategoryCreated, WorkspaceLogEntityType.Category, created.Id,
                    new NameLogPayload(name), ct);

                await _context.SaveChangesAsync(ct);
                return TxOutcome<Category>.Ok(created);
            }, ct);
        }
        catch (DbUpdateException)
        {
            return Conflict(new { error = "Failed to create category." });
        }

        if (outcome is null)
            return ConcurrentUpdate;
        if (outcome.Failure is not null) return outcome.Failure;
        var category = outcome.Value!;

        // Not tied to the request: the client going away must not leave the old categories cached.
        await _categoryQuery.InvalidateCategoriesAsync(workspaceId, CancellationToken.None);
        await _realtime.NotifyAsync(workspaceId, WorkspaceRealtimeTopic.BoardData, SignalRConnectionIdToExclude);

        return Created((string?)null, new CategoryDto
        {
            Id = category.Id,
            Name = name,
            ColorTagId = category.ColorTagId,
            ItemCount = 0,
        });
    }

    /// <summary>
    /// Update a category name and/or color (must belong to the given workspace, owned by authenticated user)
    /// </summary>
    [HttpPatch("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<CategoryDto>> UpdateCategory(
        Guid id,
        [FromQuery] Guid workspaceId,
        [FromBody] CategoryRequest request,
        CancellationToken ct = default)
    {
        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.ManageCategories, ct);
        if (!auth.Succeeded) return Reject(auth);


        var name = request.Name.Trim();
        if (string.IsNullOrEmpty(name))
            return BadRequest(new { error = "Category name cannot be empty." });

        var dataKey = await _workspaceQuery.GetWorkspaceDataKeyAsync(workspaceId, ct);
        if (dataKey == null)
            return BadRequest(new { error = "Workspace not found." });

        // Before any change is tracked: the settings lookup may save a missing settings row.
        await _activityLog.PrimeAsync(auth.Member, ct);

        // Encrypted names can't have a unique index, so this transaction is all that stops two renames, or a
        // rename and a create, from ending up with the same name.
        TxOutcome<Category>? outcome;
        try
        {
            outcome = await SerializableTransaction.RunAsync(_context, _logger, "Update category", async () =>
            {
                var existing = await _context.Categories
                    .FirstOrDefaultAsync(c => c.WorkspaceId == workspaceId && c.Id == id, ct);

                if (existing == null)
                    return TxOutcome<Category>.Fail(NotFound());

                var otherNames = await _context.Categories
                    .AsNoTracking()
                    .Where(c => c.WorkspaceId == workspaceId && c.Id != id)
                    .Select(c => c.Name)
                    .ToListAsync(ct);

                if (otherNames.Any(encName => _crypto.Decrypt(encName, dataKey) == name))
                    return TxOutcome<Category>.Fail(
                        Conflict(new { error = "A category with this name already exists." }));

                var oldName = _crypto.Decrypt(existing.Name, dataKey);
                var changes = new CategoryChangesLogPayload(
                    Name: WorkspaceActivityLog.Change(oldName, name),
                    ColorChanged: existing.ColorTagId != request.ColorTagId ? true : null);

                existing.Name = _crypto.Encrypt(name, dataKey);
                existing.ColorTagId = request.ColorTagId;

                if (!changes.IsEmpty)
                    await _activityLog.RecordAsync(
                        auth.Member, WorkspaceLogAction.CategoryUpdated, WorkspaceLogEntityType.Category, existing.Id,
                        new CategoryUpdatedLogPayload(name, changes), ct);

                await _context.SaveChangesAsync(ct);
                return TxOutcome<Category>.Ok(existing);
            }, ct);
        }
        catch (DbUpdateException)
        {
            return Conflict(new { error = "Failed to update category." });
        }

        if (outcome is null)
            return ConcurrentUpdate;
        if (outcome.Failure is not null) return outcome.Failure;
        var category = outcome.Value!;

        // Not tied to the request: the client going away must not leave the old categories cached.
        await _categoryQuery.InvalidateCategoriesAsync(workspaceId, CancellationToken.None);
        await _realtime.NotifyAsync(workspaceId, WorkspaceRealtimeTopic.BoardData, SignalRConnectionIdToExclude);

        return Ok(new CategoryDto
        {
            Id = category.Id,
            Name = name,
            ColorTagId = category.ColorTagId,
            ItemCount = 0,
        });
    }

    /// <summary>
    /// Delete a category (must belong to the given workspace, owned by authenticated user).
    /// Items in this category have their category cleared.
    /// </summary>
    [HttpDelete("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult> DeleteCategory(
        Guid id, [FromQuery] Guid workspaceId, CancellationToken ct = default)
    {
        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.ManageCategories, ct);
        if (!auth.Succeeded) return Reject(auth);

        var logging = await _activityLog.PrimeAsync(auth.Member, ct);
        var dataKey = logging ? await _workspaceQuery.GetWorkspaceDataKeyAsync(workspaceId, ct) : null;

        TxOutcome<List<Guid>>? outcome;
        try
        {
            // Serializable, so the list names every board the delete changes: when an item gets the category or moves at the
            // same time, the delete starts over.
            outcome = await SerializableTransaction.RunAsync(_context, _logger, "Delete category", async () =>
            {
                var category = await _context.Categories
                    .FirstOrDefaultAsync(c => c.WorkspaceId == workspaceId && c.Id == id, ct);

                if (category == null)
                    return TxOutcome<List<Guid>>.Fail(NotFound());

                var changedBoardIds = await _context.Items
                    .Where(i => i.CategoryId == id)
                    .Select(i => i.BoardId)
                    .Distinct()
                    .ToListAsync(ct);

                // The foreign keys clear it from the items, archived ones too.
                _context.Categories.Remove(category);

                if (dataKey is not null)
                    await _activityLog.RecordAsync(
                        auth.Member, WorkspaceLogAction.CategoryDeleted, WorkspaceLogEntityType.Category, id,
                        new NameLogPayload(_crypto.Decrypt(category.Name, dataKey)), ct);

                await _context.SaveChangesAsync(ct);
                return TxOutcome<List<Guid>>.Ok(changedBoardIds);
            }, ct);
        }
        catch (DbUpdateException)
        {
            return Conflict(new { error = "Failed to delete category." });
        }

        if (outcome is null)
            return ConcurrentUpdate;
        if (outcome.Failure is not null) return outcome.Failure;

        // Not tied to the request: the client going away must not leave the old categories cached.
        await _categoryQuery.InvalidateCategoriesAsync(workspaceId, CancellationToken.None);
        await _archiveQuery.InvalidateArchivedItemsAsync(workspaceId, CancellationToken.None);
        await _realtime.NotifyAsync(workspaceId, WorkspaceRealtimeTopic.BoardData, SignalRConnectionIdToExclude);
        await _realtime.NotifyBoardChangesAsync(workspaceId, outcome.Value!, SignalRConnectionIdToExclude);

        return NoContent();
    }
}

public class CategoryRequest
{
    [Required]
    [MaxLength(50)]
    public string Name { get; set; } = string.Empty;

    public Guid? ColorTagId { get; set; }
}
