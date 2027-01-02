using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using backend.Authorization;
using backend.Constants;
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
[Route("api/Workspace")]
[Produces("application/json")]
public class WorkspaceEndpoints : WorkspaceScopedController
{
    /// <summary>The caller may not create workspaces (<see cref="InstanceMember.CanCreateWorkspaces"/>).</summary>
    public const string CreationNotAllowedCode = "workspace_creation_not_allowed";

    private const string UnknownColorError = "A color with the provided ID does not exist.";

    private readonly DataContext _context;
    private readonly WorkspaceQuery _workspaceQuery;
    private readonly BoardQuery _boardQuery;
    private readonly CategoryQuery _categoryQuery;
    private readonly ArchiveQuery _archiveQuery;
    private readonly ICryptoService _crypto;
    private readonly IWorkspaceRealtimeNotifier _realtime;
    private readonly IWorkspacePublicityService _publicity;
    private readonly IWorkspaceActivityLog _activityLog;
    private readonly IInstanceAuthorizer _instance;
    private readonly ILogger<WorkspaceEndpoints> _logger;

    public WorkspaceEndpoints(
        DataContext context,
        WorkspaceQuery workspaceQuery,
        BoardQuery boardQuery,
        CategoryQuery categoryQuery,
        ArchiveQuery archiveQuery,
        ICryptoService crypto,
        IWorkspaceRealtimeNotifier realtime,
        IWorkspacePublicityService publicity,
        IWorkspaceActivityLog activityLog,
        IInstanceAuthorizer instance,
        ILogger<WorkspaceEndpoints> logger,
        IWorkspaceAuthorizer workspaceAuthorizer)
        : base(workspaceAuthorizer)
    {
        _context = context;
        _workspaceQuery = workspaceQuery;
        _boardQuery = boardQuery;
        _categoryQuery = categoryQuery;
        _archiveQuery = archiveQuery;
        _crypto = crypto;
        _realtime = realtime;
        _publicity = publicity;
        _activityLog = activityLog;
        _instance = instance;
        _logger = logger;
    }

    /// <summary>
    /// Get all workspaces for the authenticated user.
    /// </summary>
    [HttpGet]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<IEnumerable<WorkspaceDto>>> GetWorkspaces(CancellationToken ct = default)
    {
        if (CurrentUserId is not Guid userId) return Unauthorized();

        var workspaces = await _workspaceQuery.GetWorkspacesAsync(userId, ct);
        if (workspaces.Count > 0) return Ok(workspaces);

        // A new user's first load creates their default workspace. Serializable, so two tabs racing here still
        // end with one default workspace. Also for someone who may not create workspaces: the app needs one to show.
        await _workspaceQuery.EnsureDefaultUserWorkspaceAsync(userId, ct);
        await _workspaceQuery.InvalidateWorkspacesAsync(userId, CancellationToken.None);
        await _workspaceQuery.InvalidateCanViewUserInfoAsync(userId, CancellationToken.None);

        workspaces = await _workspaceQuery.GetWorkspacesAsync(userId, ct);
        return workspaces.Count > 0
            ? Ok(workspaces)
            : Conflict(new { error = "Your workspace is being set up. Please retry." });
    }

    /// <summary>
    /// The number of items on the boards of each of the caller's workspaces. Archived items are not counted.
    /// </summary>
    [HttpGet("item-counts")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<List<WorkspaceItemCountDto>>> GetItemCounts(CancellationToken ct = default)
    {
        if (CurrentUserId is not Guid userId) return Unauthorized();

        return Ok(await _workspaceQuery.GetItemCountsAsync(userId, ct));
    }

    /// <summary>
    /// Create a new workspace for the authenticated user, if the Owner and Admins of this Kunbord let them.
    /// </summary>
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<WorkspaceDto>> CreateWorkspace(
        [FromBody] CreateWorkspaceRequest request, CancellationToken ct = default)
    {
        if (CurrentUserId is not Guid userId) return Unauthorized();

        var caller = await _instance.FindMemberAsync(userId, ct);
        if (caller is null || !caller.CanCreateWorkspaces)
            return Forbidden("You do not have permission to create workspaces on this Kunbord.", CreationNotAllowedCode);

        var trimmed = request.Name.Trim();
        var publicity = request.Publicity ?? WorkspacePublicity.Private;
        if (!Enum.IsDefined(publicity))
            return BadRequest(new { error = "Workspace publicity is invalid." });
        if (!await ColorExistsAsync(request.ColorId, ct))
            return BadRequest(new { error = UnknownColorError });

        TxOutcome<Workspace>? outcome;
        try
        {
            // Two creates at once collide on the name check; the helper retries the loser.
            outcome = await SerializableTransaction.RunAsync(_context, _logger, "Create workspace", async () =>
            {
                // Duplicate name check, in memory because names are encrypted. Inside the transaction, so two
                // concurrent creates cannot both pass it.
                var existingWorkspaces = await _context.Workspaces
                    .AsNoTracking()
                    .Where(w => w.OwnerId == userId)
                    .Select(w => new { w.Name, w.DataKey })
                    .ToListAsync(ct);

                if (existingWorkspaces.Any(w => _crypto.Decrypt(w.Name, w.DataKey) == trimmed))
                    return TxOutcome<Workspace>.Fail(
                        Conflict(new { error = "A workspace with this name already exists." }));

                var newWorkspace = WorkspaceFactory.Create(
                    _crypto, userId, trimmed, publicity, request.Icon, request.ColorId);
                _context.Workspaces.Add(newWorkspace);
                await _context.SaveChangesAsync(ct);
                return TxOutcome<Workspace>.Ok(newWorkspace);
            }, ct);
        }
        catch (DbUpdateException ex)
        {
            return BadRequest(new { error = "Failed to create workspace: " + ex.InnerException?.Message });
        }

        if (outcome is null) return ConcurrentUpdate;
        if (outcome.Failure is not null) return outcome.Failure;
        var workspace = outcome.Value!;

        // Not tied to the request: the client going away must not leave the old list cached.
        await _workspaceQuery.InvalidateWorkspacesAsync(userId, CancellationToken.None);
        await _workspaceQuery.InvalidateCanViewUserInfoAsync(userId, CancellationToken.None);
        return Created((string?)null, new WorkspaceDto
        {
            Id = workspace.Id,
            Name = trimmed,
            Publicity = workspace.Publicity,
            Icon = workspace.Icon,
            ColorId = workspace.ColorId,
            Access = WorkspacePermission.Owner,
            BoardCount = 0,
            CreatedAt = workspace.CreatedAt,
            UpdatedAt = workspace.UpdatedAt,
        });
    }

    /// <summary>
    /// Legacy combined update (name + optional publicity). Kept for existing clients; prefer
    /// <see cref="RenameWorkspace"/> and <see cref="ChangeWorkspacePublicity"/>.
    /// </summary>
    [HttpPatch("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<WorkspaceDto>> PatchWorkspace(
        Guid id, [FromBody] PatchWorkspaceRequest request, CancellationToken ct = default)
    {
        var trimmed = (request.Name ?? string.Empty).Trim();
        if (trimmed.Length == 0)
            return BadRequest(new { error = "Workspace name cannot be empty." });

        if (request.Publicity != null &&
            !WorkspacePublicityService.TryResolvePublicityPatch(
                WorkspacePublicity.Private, request.Publicity, out _, out var rulesError))
            return BadRequest(new { error = rulesError });

        var auth = await AuthorizeAsync(id, WorkspaceCapability.ManageWorkspace, ct);
        if (!auth.Succeeded) return Reject(auth);
        var userId = auth.Member.UserId;

        var renamed = await RenameCoreAsync(auth.Member, trimmed, ct);
        if (renamed != null) return renamed;

        if (request.Publicity != null)
        {
            var changed = await ChangePublicityCoreAsync(id, userId, request.Publicity.Value, ct);
            if (changed != null) return changed;
        }

        return await BuildDtoAsync(id, userId, ct);
    }

    /// <summary>
    /// Rename a workspace owned by the authenticated user. No-op when the name is unchanged.
    /// </summary>
    [HttpPatch("{id:guid}/name")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<WorkspaceDto>> RenameWorkspace(
        Guid id, [FromBody] RenameWorkspaceRequest request, CancellationToken ct = default)
    {
        var trimmed = (request.Name ?? string.Empty).Trim();
        if (trimmed.Length == 0)
            return BadRequest(new { error = "Workspace name cannot be empty." });

        var auth = await AuthorizeAsync(id, WorkspaceCapability.ManageWorkspace, ct);
        if (!auth.Succeeded) return Reject(auth);
        var userId = auth.Member.UserId;

        var error = await RenameCoreAsync(auth.Member, trimmed, ct);
        if (error != null) return error;

        return await BuildDtoAsync(id, userId, ct);
    }

    /// <summary>
    /// Set the icon and the colour of a workspace owned by the authenticated user. Replaces both: null removes the icon,
    /// or goes back to the icon's default colour. No-op when neither changes.
    /// </summary>
    [HttpPut("{id:guid}/appearance")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<WorkspaceDto>> ChangeWorkspaceAppearance(
        Guid id, [FromBody] ChangeWorkspaceAppearanceRequest request, CancellationToken ct = default)
    {
        var auth = await AuthorizeAsync(id, WorkspaceCapability.ManageWorkspace, ct);
        if (!auth.Succeeded) return Reject(auth);
        var userId = auth.Member.UserId;

        if (!await ColorExistsAsync(request.ColorId, ct))
            return BadRequest(new { error = UnknownColorError });

        var workspace = await _context.Workspaces.FirstOrDefaultAsync(w => w.Id == id && w.OwnerId == userId, ct);
        if (workspace is null) return NotFound(new { error = "Workspace not found." });

        var iconChanged = workspace.Icon != request.Icon;
        var colorChanged = workspace.ColorId != request.ColorId;
        if (iconChanged || colorChanged)
        {
            workspace.Icon = request.Icon;
            workspace.ColorId = request.ColorId;
            workspace.UpdatedAt = DateTime.UtcNow;
            await _activityLog.RecordAsync(
                auth.Member, WorkspaceLogAction.WorkspaceUpdated, WorkspaceLogEntityType.Workspace, id,
                new WorkspaceUpdatedLogPayload(new WorkspaceChangesLogPayload(
                    IconChanged: iconChanged ? true : null,
                    ColorChanged: colorChanged ? true : null)), ct);

            // Not tied to the request: the client going away must not leave the old icon cached.
            await _context.SaveChangesAsync(CancellationToken.None);
            await _workspaceQuery.InvalidateWorkspaceListsForMembersAsync(id, CancellationToken.None);
            await _realtime.NotifyAsync(id, WorkspaceRealtimeTopic.Workspace, SignalRConnectionIdToExclude);
        }

        return await BuildDtoAsync(id, userId, ct);
    }

    /// <summary>Also true for null, the icon's default colour.</summary>
    private async Task<bool> ColorExistsAsync(Guid? colorId, CancellationToken ct) =>
        colorId is not Guid id || await _context.Colors.AnyAsync(c => c.Id == id, ct);

    /// <summary>
    /// Switch a workspace between private and shared. Going private is refused (409, code
    /// <c>workspace_has_members</c>) while collaborators have access; otherwise it removes invites and
    /// item assignees. Idempotent when the publicity already matches.
    /// </summary>
    [HttpPut("{id:guid}/publicity")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<WorkspaceDto>> ChangeWorkspacePublicity(
        Guid id, [FromBody] ChangeWorkspacePublicityRequest request, CancellationToken ct = default)
    {
        if (!WorkspacePublicityService.TryResolvePublicityPatch(
                WorkspacePublicity.Private, request.Publicity, out var publicity, out var rulesError))
            return BadRequest(new { error = rulesError });

        var auth = await AuthorizeAsync(id, WorkspaceCapability.ManageWorkspace, ct);
        if (!auth.Succeeded) return Reject(auth);
        var userId = auth.Member.UserId;

        var error = await ChangePublicityCoreAsync(id, userId, publicity, ct);
        if (error != null) return error;

        return await BuildDtoAsync(id, userId, ct);
    }

    /// <summary>Returns null on success (or no-op), otherwise the error result.</summary>
    private async Task<ActionResult?> RenameCoreAsync(WorkspaceMember actor, string trimmed, CancellationToken ct)
    {
        var id = actor.WorkspaceId;
        var userId = actor.UserId;
        var target = await _context.Workspaces
            .AsNoTracking()
            .Where(w => w.Id == id && w.OwnerId == userId)
            .Select(w => new { w.Name, w.DataKey })
            .FirstOrDefaultAsync(ct);

        if (target == null) return NotFound(new { error = "Workspace not found." });
        if (_crypto.Decrypt(target.Name, target.DataKey) == trimmed) return null;

        await _activityLog.PrimeAsync(actor, ct);

        // Serializable only on the path that actually writes, so the uniqueness check can't race.
        var outcome = await SerializableTransaction.RunAsync(_context, _logger, "Rename workspace", async () =>
        {
            var owned = await _context.Workspaces
                .AsNoTracking()
                .Where(w => w.OwnerId == userId)
                .Select(w => new { w.Id, w.Name, w.DataKey })
                .ToListAsync(ct);

            // Read again: on a retry, the request it lost to may have renamed or deleted this workspace.
            var workspace = owned.FirstOrDefault(w => w.Id == id);
            if (workspace is null)
                return TxOutcome<bool>.Fail(NotFound(new { error = "Workspace not found." }));

            if (owned.Any(w => w.Id != id && _crypto.Decrypt(w.Name, w.DataKey) == trimmed))
                return TxOutcome<bool>.Fail(Conflict(new { error = "A workspace with this name already exists." }));

            var previousName = _crypto.Decrypt(workspace.Name, workspace.DataKey);
            if (previousName == trimmed)
                return TxOutcome<bool>.Ok(false);

            var encryptedName = _crypto.Encrypt(trimmed, workspace.DataKey);
            var now = DateTime.UtcNow;
            await _context.Workspaces
                .Where(w => w.Id == id)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(w => w.Name, encryptedName)
                    .SetProperty(w => w.UpdatedAt, now), ct);

            await _activityLog.RecordAsync(
                actor, WorkspaceLogAction.WorkspaceUpdated, WorkspaceLogEntityType.Workspace, id,
                new WorkspaceUpdatedLogPayload(new WorkspaceChangesLogPayload(Name: [previousName, trimmed])), ct);
            await _context.SaveChangesAsync(ct);
            return TxOutcome<bool>.Ok(true);
        }, ct);

        if (outcome is null) return ConcurrentUpdate;
        if (outcome.Failure is not null) return outcome.Failure;
        if (!outcome.Value) return null;

        // Not tied to the request: the client going away must not leave the old name cached.
        await _workspaceQuery.InvalidateWorkspaceListsForMembersAsync(id, CancellationToken.None);
        await _realtime.NotifyAsync(id, WorkspaceRealtimeTopic.Workspace, SignalRConnectionIdToExclude);
        return null;
    }

    /// <summary>Returns null on success (or no-op), otherwise the error result.</summary>
    private async Task<ActionResult?> ChangePublicityCoreAsync(
        Guid id, Guid userId, WorkspacePublicity target, CancellationToken ct)
    {
        var change = await _publicity.ChangeAsync(id, userId, target, ct);
        if (change is PublicityChange.Changed)
            await PublishPublicityChangeAsync(id, userId, target);

        // PublicityChange is closed: a new case is a compile-time warning here until it is handled.
        return change switch
        {
            PublicityChange.NotFound => NotFound(new { error = "Workspace not found." }),
            PublicityChange.Conflict => Conflict(new { error = "Workspace was modified concurrently. Please retry." }),
            PublicityChange.HasMembers => Conflict(new
            {
                error = "Remove all collaborators before making this workspace private.",
                code = WorkspacePublicityService.WorkspaceHasMembersCode,
            }),
            PublicityChange.Unchanged or PublicityChange.Changed => null,
        };
    }

    /// <summary>
    /// Side effects run after commit so no lock is held while talking to the cache or SignalR. Not tied to the request: the
    /// client going away must not leave the old publicity cached.
    /// </summary>
    private async Task PublishPublicityChangeAsync(Guid id, Guid userId, WorkspacePublicity publicity)
    {
        var becamePrivate = publicity == WorkspacePublicity.Private;
        List<Task> invalidations =
        [
            _workspaceQuery.InvalidateWorkspacesAsync(userId),
            _workspaceQuery.InvalidateWorkspaceAccessAsync(id),
        ];

        if (becamePrivate)
        {
            invalidations.Add(_workspaceQuery.InvalidateWorkspaceInvitesAsync(id));
            // Going private reset LogRetentionDays to 0.
            invalidations.Add(_workspaceQuery.InvalidateWorkspaceSettingsAsync(id));
        }

        await Task.WhenAll(invalidations);

        await _realtime.NotifyAsync(id, WorkspaceRealtimeTopic.Workspace, SignalRConnectionIdToExclude);
        await _realtime.NotifyAsync(id, WorkspaceRealtimeTopic.Access, SignalRConnectionIdToExclude);
        if (becamePrivate)
        {
            await _realtime.NotifyAsync(id, WorkspaceRealtimeTopic.Invites, SignalRConnectionIdToExclude);
            await _realtime.NotifyAsync(id, WorkspaceRealtimeTopic.Settings, SignalRConnectionIdToExclude);
        }
    }

    private async Task<ActionResult<WorkspaceDto>> BuildDtoAsync(Guid id, Guid userId, CancellationToken ct)
    {
        var row = await _context.Workspaces
            .AsNoTracking()
            .Where(w => w.Id == id && w.OwnerId == userId)
            .Select(w => new
            {
                w.Name,
                w.DataKey,
                w.Publicity,
                w.Icon,
                w.ColorId,
                w.CreatedAt,
                w.UpdatedAt,
                BoardCount = w.Boards!.Count,
                // The owner is not counted.
                NumberOfMembers = w.WorkspaceAccess!.Count(a => a.UserId != w.OwnerId),
            })
            .FirstOrDefaultAsync(ct);

        if (row == null) return NotFound(new { error = "Workspace not found." });

        return Ok(new WorkspaceDto
        {
            Id = id,
            Name = _crypto.Decrypt(row.Name, row.DataKey),
            Publicity = row.Publicity,
            Icon = row.Icon,
            ColorId = row.ColorId,
            Access = WorkspacePermission.Owner,
            BoardCount = row.BoardCount,
            NumberOfMembers = row.NumberOfMembers,
            CreatedAt = row.CreatedAt,
            UpdatedAt = row.UpdatedAt,
        });
    }

    /// <summary>
    /// Delete a workspace owned by the authenticated user.
    /// Cascades to boards, items, categories, and workspace settings.
    /// Returns 409 if this is the user's last workspace.
    /// </summary>
    [HttpDelete("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult> DeleteWorkspace(Guid id, CancellationToken ct = default)
    {
        if (id == Guid.Empty) return BadRequest(new { error = "Workspace ID cannot be empty." });

        var auth = await AuthorizeAsync(id, WorkspaceCapability.ManageWorkspace, ct);
        if (!auth.Succeeded) return Reject(auth);
        var userId = auth.Member.UserId;

        await using var transaction = await _context.Database.BeginTransactionAsync(ct);
        try
        {
            if (!await _context.Workspaces.AnyAsync(w => w.Id == id && w.OwnerId == userId, ct))
            {
                await transaction.RollbackAsync(ct);
                return NotFound(new { error = "Workspace not found." });
            }

            var workspaceCount = await _workspaceQuery.GetOwnedWorkspaceCountAsync(userId, ct);

            if (workspaceCount <= 1)
            {
                await transaction.RollbackAsync(ct);
                return Conflict(new { error = "Cannot delete the last workspace for a user." });
            }

            var memberIds = await _workspaceQuery.GetCurrentMemberIdsAsync(id, ct);

            await _context.Workspaces
                .Where(w => w.Id == id && w.OwnerId == userId)
                .ExecuteDeleteAsync(ct);

            // Not tied to the request from here on: the client going away must not leave anything cached. The key goes first.
            await transaction.CommitAsync(CancellationToken.None);
            await _workspaceQuery.InvalidateWorkspaceDataKeyAsync(id, CancellationToken.None);
            foreach (var memberId in memberIds)
            {
                await _workspaceQuery.InvalidateWorkspacesAsync(memberId, CancellationToken.None);
                await _workspaceQuery.InvalidateCanViewUserInfoAsync(memberId, CancellationToken.None);
            }
            await _categoryQuery.InvalidateCategoriesAsync(id, CancellationToken.None);
            await _boardQuery.InvalidateBoardDetailsAsync(id, CancellationToken.None);
            await _archiveQuery.InvalidateArchivedItemsAsync(id, CancellationToken.None);
            await _workspaceQuery.InvalidateWorkspaceSettingsAsync(id, CancellationToken.None);
            await _workspaceQuery.InvalidateWorkspaceAccessAsync(id, CancellationToken.None);

            await _realtime.NotifyAsync(id, WorkspaceRealtimeTopic.Workspace, SignalRConnectionIdToExclude);
            foreach (var memberId in memberIds)
            {
                if (memberId == userId) continue;
                await _realtime.RemoveUserFromWorkspaceAsync(memberId, id);
            }

            return NoContent();
        }
        catch (Exception ex) when (PostgresConcurrency.IsSerializationFailure(ex))
        {
            // Only a deadlock (40P01) can occur at this isolation level.
            return ConcurrentUpdate;
        }
    }
}

public class CreateWorkspaceRequest
{
    [Required]
    [MaxLength(50)]
    public string Name { get; set; } = string.Empty;

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public WorkspacePublicity? Publicity { get; set; }

    [EnumDataType(typeof(WorkspaceIcon))]
    public WorkspaceIcon? Icon { get; set; }

    /// <summary>Null is the icon's default colour.</summary>
    public Guid? ColorId { get; set; }
}

public class ChangeWorkspaceAppearanceRequest
{
    /// <summary>Null is no icon.</summary>
    [EnumDataType(typeof(WorkspaceIcon))]
    public WorkspaceIcon? Icon { get; set; }

    /// <summary>Null is the icon's default colour.</summary>
    public Guid? ColorId { get; set; }
}

public class RenameWorkspaceRequest
{
    [Required]
    [MaxLength(50)]
    public string Name { get; set; } = string.Empty;
}

public class ChangeWorkspacePublicityRequest
{
    [Required]
    [JsonConverter(typeof(JsonStringEnumConverter))]
    public WorkspacePublicity Publicity { get; set; }
}

public class PatchWorkspaceRequest
{
    [Required]
    [MaxLength(50)]
    public string Name { get; set; } = string.Empty;

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public WorkspacePublicity? Publicity { get; set; }
}
