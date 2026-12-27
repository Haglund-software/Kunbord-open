using System.ComponentModel.DataAnnotations;
using System.Data;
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
        await _workspaceQuery.InvalidateWorkspacesAsync(userId, ct);
        await _workspaceQuery.InvalidateCanViewUserInfoAsync(userId, ct);

        workspaces = await _workspaceQuery.GetWorkspacesAsync(userId, ct);
        return workspaces.Count > 0
            ? Ok(workspaces)
            : Conflict(new { error = "Your workspace is being set up. Please retry." });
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

        await using var transaction = await _context.Database.BeginTransactionAsync(
            IsolationLevel.Serializable, ct);
        try
        {
            // Duplicate name check, in memory because names are encrypted. Inside the transaction, so two
            // concurrent creates cannot both pass it.
            var existingWorkspaces = await _context.Workspaces
                .AsNoTracking()
                .Where(w => w.OwnerId == userId)
                .Select(w => new { w.Name, w.DataKey })
                .ToListAsync(ct);

            var isDuplicate = existingWorkspaces.Any(w => _crypto.Decrypt(w.Name, w.DataKey) == trimmed);
            if (isDuplicate)
            {
                await transaction.RollbackAsync(ct);
                return Conflict(new { error = "A workspace with this name already exists." });
            }

            var requestedPublicity = request.Publicity ?? WorkspacePublicity.Private;
            if (!Enum.IsDefined(requestedPublicity))
            {
                await transaction.RollbackAsync(ct);
                return BadRequest(new { error = "Workspace publicity is invalid." });
            }

            var workspaceId = Guid.CreateVersion7();
            var dataKey = _crypto.CreateDataKey();
            var workspace = new Workspace
            {
                Id = workspaceId,
                OwnerId = userId,
                Name = _crypto.Encrypt(trimmed, dataKey),
                Publicity = requestedPublicity,
                DataKey = dataKey,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow,
                Settings = new WorkspaceSettings
                {
                    Id = Guid.CreateVersion7(),
                    WorkspaceId = workspaceId,
                    Preferences = new WorkspacePreferences(),
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow,
                }
            };

            await _context.Workspaces.AddAsync(workspace, ct);

            if (requestedPublicity == WorkspacePublicity.Shared)
            {
                _context.WorkspaceAccesses.Add(WorkspaceOwnerAccess.CreateOwnerRow(userId, workspaceId));
            }

            await _context.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            await _workspaceQuery.InvalidateWorkspacesAsync(userId, ct);
            await _workspaceQuery.InvalidateCanViewUserInfoAsync(userId, ct);
            return Created((string?)null, new WorkspaceDto
            {
                Id = workspace.Id,
                Name = trimmed,
                Publicity = workspace.Publicity,
                Access = WorkspacePermission.Owner,
                BoardCount = 0,
                CreatedAt = workspace.CreatedAt,
                UpdatedAt = workspace.UpdatedAt,
            });
        }
        catch (Exception ex) when (PostgresConcurrency.IsSerializationFailure(ex))
        {
            await transaction.RollbackAsync(ct);
            return Conflict(new { error = "Workspace was modified concurrently. Please retry." });
        }
        catch (DbUpdateException ex)
        {
            await transaction.RollbackAsync(ct);
            return BadRequest(new { error = "Failed to create workspace: " + ex.InnerException?.Message });
        }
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


        // broadcast to all clients 

        return await BuildDtoAsync(id, userId, ct);
    }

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
        var currentName = _crypto.Decrypt(target.Name, target.DataKey);
        if (currentName == trimmed) return null;

        await _activityLog.PrimeAsync(actor, ct);

        // Serializable only on the path that actually writes, so the uniqueness check can't race.
        await using var transaction = await _context.Database.BeginTransactionAsync(
            IsolationLevel.Serializable, ct);
        try
        {
            var others = await _context.Workspaces
                .AsNoTracking()
                .Where(w => w.OwnerId == userId && w.Id != id)
                .Select(w => new { w.Name, w.DataKey })
                .ToListAsync(ct);

            if (others.Any(o => _crypto.Decrypt(o.Name, o.DataKey) == trimmed))
            {
                await transaction.RollbackAsync(ct);
                return Conflict(new { error = "A workspace with this name already exists." });
            }

            var encryptedName = _crypto.Encrypt(trimmed, target.DataKey);
            var now = DateTime.UtcNow;
            var affected = await _context.Workspaces
                .Where(w => w.Id == id && w.OwnerId == userId)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(w => w.Name, encryptedName)
                    .SetProperty(w => w.UpdatedAt, now), ct);

            if (affected == 0)
            {
                await transaction.RollbackAsync(ct);
                return NotFound(new { error = "Workspace not found." });
            }

            await _activityLog.RecordAsync(
                actor, WorkspaceLogAction.WorkspaceUpdated, WorkspaceLogEntityType.Workspace, id,
                new WorkspaceUpdatedLogPayload(new WorkspaceChangesLogPayload(Name: [currentName, trimmed])), ct);
            await _context.SaveChangesAsync(ct);

            await transaction.CommitAsync(ct);
        }
        catch (Exception ex) when (PostgresConcurrency.IsSerializationFailure(ex))
        {
            await transaction.RollbackAsync(ct);
            return Conflict(new { error = "Workspace was modified concurrently. Please retry." });
        }

        await _workspaceQuery.InvalidateWorkspaceListsForMembersAsync(id, userId, ct);
        await _realtime.NotifyAsync(id, WorkspaceRealtimeTopic.Workspace, SignalRConnectionIdToExclude);
        return null;
    }

    /// <summary>Returns null on success (or no-op), otherwise the error result.</summary>
    private async Task<ActionResult?> ChangePublicityCoreAsync(
        Guid id, Guid userId, WorkspacePublicity target, CancellationToken ct)
    {
        var change = await _publicity.ChangeAsync(id, userId, target, ct);
        if (change is PublicityChange.Changed changed)
            await PublishPublicityChangeAsync(id, userId, changed, ct);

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

    /// <summary>Side effects run after commit so no lock is held while talking to the cache or SignalR.</summary>
    private async Task PublishPublicityChangeAsync(
        Guid id, Guid userId, PublicityChange.Changed changed, CancellationToken ct)
    {
        var removed = changed.RemovedCollaboratorIds;
        List<Task> invalidations =
        [
            _workspaceQuery.InvalidateWorkspacesAsync(userId, ct),
            _workspaceQuery.InvalidateWorkspaceAccessAsync(id, ct),
        ];

        if (changed.BecamePrivate)
        {
            invalidations.Add(_workspaceQuery.InvalidateWorkspaceInvitesAsync(id, ct));
            // Going private reset LogRetentionDays to 0.
            invalidations.Add(_workspaceQuery.InvalidateWorkspaceSettingsAsync(id, ct));
            foreach (var collaboratorId in removed)
            {
                invalidations.Add(_workspaceQuery.InvalidateWorkspacesAsync(collaboratorId, ct));
                invalidations.Add(_workspaceQuery.InvalidateCanViewUserInfoAsync(collaboratorId, ct));
            }
        }

        await Task.WhenAll(invalidations);

        await _realtime.NotifyAsync(id, WorkspaceRealtimeTopic.Workspace, SignalRConnectionIdToExclude);
        await _realtime.NotifyAsync(id, WorkspaceRealtimeTopic.Access, SignalRConnectionIdToExclude);
        if (changed.BecamePrivate)
        {
            await _realtime.NotifyAsync(id, WorkspaceRealtimeTopic.Invites, SignalRConnectionIdToExclude);
            await _realtime.NotifyAsync(id, WorkspaceRealtimeTopic.Settings, SignalRConnectionIdToExclude);
            await Task.WhenAll(removed.Select(c => _realtime.RemoveUserFromWorkspaceAsync(c, id)));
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
                w.CreatedAt,
                w.UpdatedAt,
                BoardCount = w.Boards!.Count,
            })
            .FirstOrDefaultAsync(ct);

        if (row == null) return NotFound(new { error = "Workspace not found." });

        return Ok(new WorkspaceDto
        {
            Id = id,
            Name = _crypto.Decrypt(row.Name, row.DataKey),
            Publicity = row.Publicity,
            Access = WorkspacePermission.Owner,
            BoardCount = row.BoardCount,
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

            var collaboratorIds = await _context.WorkspaceAccesses
                .AsNoTracking()
                .Where(wa => wa.WorkspaceId == id)
                .Select(wa => wa.UserId)
                .ToListAsync(ct);

            await _context.Workspaces
                .Where(w => w.Id == id && w.OwnerId == userId)
                .ExecuteDeleteAsync(ct);

            await transaction.CommitAsync(ct);

            // First, and not tied to the request: the client going away must not leave the key cached.
            await _workspaceQuery.InvalidateWorkspaceDataKeyAsync(id, CancellationToken.None);
            await _workspaceQuery.InvalidateWorkspacesAsync(userId, ct);
            await _workspaceQuery.InvalidateCanViewUserInfoAsync(userId, ct);
            foreach (var collaboratorId in collaboratorIds)
            {
                await _workspaceQuery.InvalidateWorkspacesAsync(collaboratorId, ct);
                await _workspaceQuery.InvalidateCanViewUserInfoAsync(collaboratorId, ct);
            }
            await _categoryQuery.InvalidateCategoriesAsync(id, ct);
            await _boardQuery.InvalidateBoardDetailsAsync(id, ct);
            await _archiveQuery.InvalidateArchivedItemsAsync(id, ct);
            await _workspaceQuery.InvalidateWorkspaceSettingsAsync(id, ct);
            await _workspaceQuery.InvalidateWorkspaceAccessAsync(id, ct);

            await _realtime.NotifyAsync(id, WorkspaceRealtimeTopic.Workspace, SignalRConnectionIdToExclude);
            foreach (var collaboratorId in collaboratorIds)
            {
                if (collaboratorId == userId) continue;
                await _realtime.RemoveUserFromWorkspaceAsync(collaboratorId, id);
            }

            return NoContent();
        }
        catch (DbUpdateException)
        {
            await transaction.RollbackAsync(ct);
            return StatusCode(500, new { error = "Failed to delete workspace." });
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
