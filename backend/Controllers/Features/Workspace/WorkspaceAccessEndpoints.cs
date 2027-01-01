using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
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
[Route("api/WorkspaceAccess")]
[Produces("application/json")]
public class WorkspaceAccessEndpoints : WorkspaceScopedController
{
    private readonly DataContext _context;
    private readonly WorkspaceQuery _workspaceQuery;
    private readonly IWorkspaceRealtimeNotifier _realtime;
    private readonly IWorkspaceActivityLog _activityLog;
    private readonly INotificationService _notifications;
    private readonly ILogger<WorkspaceAccessEndpoints> _logger;

    public WorkspaceAccessEndpoints(
        DataContext context,
        WorkspaceQuery workspaceQuery,
        IWorkspaceRealtimeNotifier realtime,
        IWorkspaceActivityLog activityLog,
        INotificationService notifications,
        ILogger<WorkspaceAccessEndpoints> logger,
        IWorkspaceAuthorizer workspaceAuthorizer)
        : base(workspaceAuthorizer)
    {
        _context = context;
        _workspaceQuery = workspaceQuery;
        _realtime = realtime;
        _activityLog = activityLog;
        _notifications = notifications;
        _logger = logger;
    }

    /// <summary>
    /// List everyone in a shared workspace, the owner included. Empty for a private one, which shows no people.
    /// </summary>
    [HttpGet]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<List<WorkspaceAccessDto>>> GetWorkspaceAccess(
        [FromQuery] Guid workspaceId,
        CancellationToken ct = default)
    {
        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.View, ct);
        if (!auth.Succeeded) return Reject(auth);

        return Ok(auth.Member.IsShared
            ? await _workspaceQuery.GetWorkspaceAccessListAsync(workspaceId, ct)
            : []);
    }

    /// <summary>
    /// Update a collaborator's permission on a workspace.
    /// </summary>
    [HttpPatch]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<WorkspaceAccessDto>> PatchWorkspaceAccess(
        [FromQuery] Guid workspaceId,
        [FromQuery] Guid userId,
        [FromBody] PatchWorkspaceAccessRequest request,
        CancellationToken ct = default)
    {
        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.ManagePermissions, ct);
        if (!auth.Succeeded) return Reject(auth);
        var workspace = auth.Member;

        if (!workspace.IsShared)
            return BadRequest(new { error = "Collaborators can only be updated on a shared workspace." });

        if (userId == Guid.Empty)
            return BadRequest(new { error = "User ID cannot be empty." });

        if (!WorkspaceRules.IsValidCollaboratorPermission(request.Permission))
            return BadRequest(new { error = "Permission must be read, edit, delete, or admin." });

        if (userId == workspace.OwnerId)
            return BadRequest(new { error = "Cannot update the workspace owner." });

        var access = await _context.WorkspaceAccesses
            .AsNoTracking()
            .FirstOrDefaultAsync(wa => wa.WorkspaceId == workspaceId && wa.UserId == userId, ct);

        if (access == null)
            return NotFound(new { error = "Workspace access not found." });

        var current = access.Permission;
        if (!WorkspaceRules.CanChangeCollaboratorPermission(workspace.Permission, current, request.Permission))
        {
            return StatusCode(StatusCodes.Status403Forbidden, new
            {
                error = "Only the workspace owner can change or grant admin access.",
            });
        }

        await _activityLog.PrimeAsync(workspace, ct);

        // The log row commits with the update, or not at all.
        await using (var transaction = await _context.Database.BeginTransactionAsync(ct))
        {
            // Only write over the level that was checked, so an admin cannot demote someone the owner has
            // just made admin.
            var updated = await _context.WorkspaceAccesses
                .Where(wa => wa.WorkspaceId == workspaceId && wa.UserId == userId && wa.Permission == current)
                .ExecuteUpdateAsync(s => s.SetProperty(wa => wa.Permission, request.Permission), ct);

            if (updated == 0)
            {
                await transaction.RollbackAsync(ct);
                return ConcurrentUpdate;
            }

            if (current != request.Permission)
            {
                await _activityLog.RecordAsync(
                    workspace, WorkspaceLogAction.MemberPermissionChanged, WorkspaceLogEntityType.Member, null,
                    new MemberLogPayload([current, request.Permission]), ct, subjectUserId: userId);
                await _context.SaveChangesAsync(ct);
            }

            await transaction.CommitAsync(CancellationToken.None);
        }

        access.Permission = request.Permission;

        // Not tied to the request: the client going away must not leave the old permission cached.
        await _workspaceQuery.InvalidateWorkspaceAccessAsync(workspaceId, CancellationToken.None);
        await _workspaceQuery.InvalidateWorkspacesAsync(userId, CancellationToken.None);
        await _realtime.NotifyAsync(workspaceId, WorkspaceRealtimeTopic.Access, SignalRConnectionIdToExclude);
        if (current != request.Permission)
            await NotifyPermissionChangedAsync(workspace, userId, current, request.Permission);

        return Ok(WorkspaceUtil.ToDto(access, workspace.OwnerId));
    }

    /// <summary>
    /// Tells a collaborator that someone changed what they may do. Call after the change has committed. Best-effort: never
    /// fails the request, and not cancelled with it either.
    /// </summary>
    private async Task NotifyPermissionChangedAsync(
        WorkspaceMember actor,
        Guid userId,
        WorkspacePermission from,
        WorkspacePermission to)
    {
        try
        {
            // Plain text here; the notification service encrypts the name with the workspace data key.
            await _notifications.CreateAsync(
                userId,
                NotificationKind.PermissionChanged,
                actorUserId: actor.UserId,
                entityId: actor.WorkspaceId,
                data: new NotificationData
                {
                    WorkspaceId = actor.WorkspaceId,
                    WorkspaceName = await _workspaceQuery.GetWorkspaceNameAsync(actor.WorkspaceId),
                    From = from.ToString(),
                    To = to.ToString(),
                });
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to notify a member of their new permission in workspace {WorkspaceId}",
                actor.WorkspaceId);
        }
    }

    /// <summary>
    /// Revoke a collaborator's access to a workspace.
    /// </summary>
    [HttpDelete]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> DeleteWorkspaceAccess(
        [FromQuery] Guid workspaceId,
        [FromQuery] Guid userId,
        CancellationToken ct = default)
    {
        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.ManageMembers, ct);
        if (!auth.Succeeded) return Reject(auth);
        var workspace = auth.Member;

        if (userId == Guid.Empty)
            return BadRequest(new { error = "User ID cannot be empty." });

        if (userId == workspace.OwnerId)
            return BadRequest(new { error = "Cannot remove the workspace owner." });

        await _activityLog.PrimeAsync(workspace, ct);

        var access = await _context.WorkspaceAccesses
            .FirstOrDefaultAsync(wa => wa.WorkspaceId == workspaceId && wa.UserId == userId, ct);

        if (access == null)
            return NotFound(new { error = "Workspace access not found." });

        // One SaveChangesAsync, so the deletes, the revoked invites and the log row commit together.
        _context.WorkspaceAccesses.Remove(access);
        await RevokeOpenInvitesAsync(workspaceId, userId, ct);
        await _activityLog.RecordAsync(
            workspace, WorkspaceLogAction.MemberRemoved, WorkspaceLogEntityType.Member, null,
            new MemberLogPayload([access.Permission, null]), ct, subjectUserId: userId);

        try
        {
            await _context.SaveChangesAsync(CancellationToken.None);
        }
        catch (DbUpdateConcurrencyException)
        {
            return NotFound(new { error = "Workspace access not found." });
        }

        await OnAccessRemovedAsync(workspace, userId);

        return NoContent();
    }

    /// <summary>
    /// Leave a workspace you collaborate on. Allowed at any permission level.
    /// </summary>
    [HttpDelete("me")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> LeaveWorkspace(
        [FromQuery] Guid workspaceId,
        CancellationToken ct = default)
    {
        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.View, ct);
        if (!auth.Succeeded) return Reject(auth);
        var member = auth.Member;

        if (member.IsAccountOwner)
            return BadRequest(new { error = "The workspace owner cannot leave their own workspace." });

        await _activityLog.PrimeAsync(member, ct);

        var access = await _context.WorkspaceAccesses
            .FirstOrDefaultAsync(wa => wa.WorkspaceId == workspaceId && wa.UserId == member.UserId, ct);

        if (access == null)
            return NotFound(new { error = "Workspace access not found." });

        // One SaveChangesAsync, so the deletes, the revoked invites and the log row commit together.
        _context.WorkspaceAccesses.Remove(access);
        await RevokeOpenInvitesAsync(workspaceId, member.UserId, ct);
        await _activityLog.RecordAsync(
            member, WorkspaceLogAction.MemberLeft, WorkspaceLogEntityType.Member, null,
            new MemberLogPayload([access.Permission, null]), ct, subjectUserId: member.UserId);

        try
        {
            await _context.SaveChangesAsync(CancellationToken.None);
        }
        catch (DbUpdateConcurrencyException)
        {
            return NotFound(new { error = "Workspace access not found." });
        }

        await OnAccessRemovedAsync(member, member.UserId);

        return NoContent();
    }

    /// <summary>
    /// How often the caller is emailed about new notifications, for each shared workspace they are in. Private
    /// workspaces have no notification emails, so they are not listed.
    /// </summary>
    [HttpGet("me/email-notifications")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<List<WorkspaceEmailNotificationsDto>>> GetMyEmailNotifications(
        CancellationToken ct = default)
    {
        if (CurrentUserId is not Guid userId) return Unauthorized();

        return Ok(await _workspaceQuery.GetEmailNotificationsAsync(userId, ct));
    }

    /// <summary>
    /// Change how often the caller is emailed about new notifications in this workspace. Any member may, for themselves.
    /// </summary>
    [HttpPatch("me/email-notifications")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<EmailNotificationsDto>> PatchMyEmailNotifications(
        [FromQuery] Guid workspaceId,
        [FromBody] PatchEmailNotificationsRequest request,
        CancellationToken ct = default)
    {
        if (request.Interval is not EmailNotificationInterval interval)
            return BadRequest(new { error = "Interval is required." });

        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.View, ct);
        if (!auth.Succeeded) return Reject(auth);
        var member = auth.Member;

        if (!member.IsShared)
            return BadRequest(new { error = "Only shared workspaces have notification emails." });

        var mine = _context.WorkspaceAccesses.Where(wa => wa.WorkspaceId == workspaceId && wa.UserId == member.UserId);
        var now = DateTime.UtcNow;
        var updated = interval == EmailNotificationInterval.Off
            ? await mine.ExecuteUpdateAsync(s => s
                .SetProperty(wa => wa.EmailInterval, interval)
                .SetProperty(wa => wa.LastNotificationEmailAt, (DateTime?)null)
                .SetProperty(wa => wa.FailedEmails, (short)0)
                .SetProperty(wa => wa.RetryEmailAt, (DateTime?)null), ct)
            // Turning emails on starts the clock; changing the interval keeps it.
            : await mine.ExecuteUpdateAsync(s => s
                .SetProperty(wa => wa.EmailInterval, interval)
                .SetProperty(wa => wa.LastNotificationEmailAt, wa => wa.LastNotificationEmailAt ?? now), ct);

        return updated == 0
            ? NotFound(new { error = "Workspace access not found." })
            : Ok(new EmailNotificationsDto(interval));
    }

    /// <summary>
    /// A collaborator who leaves or is removed takes their unused invite links with them, so nobody joins on
    /// the word of someone no longer in the workspace. Redeemed ones stay as history. Tracked, so the caller's
    /// SaveChangesAsync deletes them with the access row.
    /// </summary>
    private async Task RevokeOpenInvitesAsync(Guid workspaceId, Guid userId, CancellationToken ct)
    {
        var openInvites = await _context.WorkspaceInvites
            .Where(i => i.WorkspaceId == workspaceId && i.OwnerId == userId && i.RedeemedAt == null)
            .ToListAsync(ct);
        _context.WorkspaceInvites.RemoveRange(openInvites);
    }

    /// <summary>
    /// Runs after the removal is saved. Not tied to the request: the client going away must not leave the person in a cache
    /// or in the realtime group.
    /// </summary>
    private async Task OnAccessRemovedAsync(WorkspaceMember workspace, Guid userId)
    {
        await _workspaceQuery.InvalidateWorkspaceAccessAsync(workspace.WorkspaceId);
        // The invite list names its creators, and the removed member's open links are gone.
        await _workspaceQuery.InvalidateWorkspaceInvitesAsync(workspace.WorkspaceId);
        await _workspaceQuery.InvalidateWorkspacesAsync(userId);
        // The lists of those who remain have the member count.
        await _workspaceQuery.InvalidateWorkspaceListsForMembersAsync(workspace.WorkspaceId);
        await _workspaceQuery.InvalidateCanViewUserInfoAsync(userId);
        await _workspaceQuery.InvalidateCanViewUserInfoAsync(workspace.OwnerId);
        await _realtime.NotifyAsync(workspace.WorkspaceId, WorkspaceRealtimeTopic.Access, SignalRConnectionIdToExclude);
        await _realtime.NotifyAsync(workspace.WorkspaceId, WorkspaceRealtimeTopic.Invites, SignalRConnectionIdToExclude);
        await _realtime.RemoveUserFromWorkspaceAsync(userId, workspace.WorkspaceId);
    }
}

public sealed record EmailNotificationsDto(EmailNotificationInterval Interval);

/// <summary>The caller's own email setting in one shared workspace.</summary>
public sealed record WorkspaceEmailNotificationsDto(
    Guid WorkspaceId,
    string WorkspaceName,
    EmailNotificationInterval Interval);

public class PatchEmailNotificationsRequest
{
    [Required]
    [EnumDataType(typeof(EmailNotificationInterval))]
    public EmailNotificationInterval? Interval { get; set; }
}

public class PatchWorkspaceAccessRequest
{
    [Required]
    [JsonConverter(typeof(JsonStringEnumConverter))]
    public WorkspacePermission Permission { get; set; }
}
