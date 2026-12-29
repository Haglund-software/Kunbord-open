using System.ComponentModel.DataAnnotations;
using backend.Authorization;
using backend.Data;
using backend.Models;
using backend.Services;
using backend.SignalR;
using backend.Util;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using backend.Controllers;

namespace backend.Features;

[ApiController]
[Route("api/WorkspaceInvite")]
[Produces("application/json")]
public class WorkspaceInviteEndpoints : WorkspaceScopedController
{
    private readonly DataContext _context;
    private readonly WorkspaceQuery _workspaceQuery;
    private readonly WorkspaceInviteOptions _inviteOptions;
    private readonly ILogger<WorkspaceInviteEndpoints> _logger;
    private readonly IWorkspaceRealtimeNotifier _realtime;
    private readonly IWorkspaceActivityLog _activityLog;

    public WorkspaceInviteEndpoints(
        DataContext context,
        WorkspaceQuery workspaceQuery,
        IWorkspaceRealtimeNotifier realtime,
        IWorkspaceActivityLog activityLog,
        IWorkspaceAuthorizer workspaceAuthorizer,
        IOptions<WorkspaceInviteOptions> inviteOptions,
        ILogger<WorkspaceInviteEndpoints> logger)
        : base(workspaceAuthorizer)
    {
        _context = context;
        _workspaceQuery = workspaceQuery;
        _realtime = realtime;
        _activityLog = activityLog;
        _inviteOptions = inviteOptions.Value;
        _logger = logger;
    }

    /// <summary>Why this invite no longer lets anyone in, or null when it does.</summary>
    private static string? RedemptionError(WorkspaceInvite invite)
    {
        if (invite.RedeemedAt != null)
            return "Invite has already been used.";

        if (invite.Expiration <= DateTime.UtcNow)
            return "Invite has expired.";

        // A link only ever lets someone in to read; the owner or an admin raises the permission afterwards.
        // Links created with more, before that rule, must not hand it out.
        if (invite.DefaultPermission != WorkspacePermission.Read)
            return "Invite is no longer valid.";

        return invite.Workspace.Publicity == WorkspacePublicity.Shared
            ? null
            : "Workspace is not accepting collaborators.";
    }

    /// <summary>Runs after the join is saved. Not tied to the request: the client going away must not leave it unseen.</summary>
    private async Task InvalidateJoinCachesAsync(Guid workspaceId, Guid joinerUserId, Guid ownerUserId)
    {
        await _workspaceQuery.InvalidateWorkspaceAccessAsync(workspaceId);
        await _workspaceQuery.InvalidateWorkspaceInvitesAsync(workspaceId);
        // Every member's list has the member count, and the joiner is one of them now.
        await _workspaceQuery.InvalidateWorkspaceListsForMembersAsync(workspaceId);
        await _workspaceQuery.InvalidateCanViewUserInfoAsync(joinerUserId);
        await _workspaceQuery.InvalidateCanViewUserInfoAsync(ownerUserId);
    }

    /// <summary>
    /// List all invite links for a workspace.
    /// </summary>
    [HttpGet]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<List<WorkspaceInviteDto>>> GetWorkspaceInvites(
        [FromQuery] Guid workspaceId,
        CancellationToken ct = default)
    {
        if (workspaceId == Guid.Empty)
            return BadRequest(new { error = "Workspace ID is required." });

        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.ManageInvites, ct);
        if (!auth.Succeeded) return Reject(auth);

        var invites = await _workspaceQuery.GetWorkspaceInvitesAsync(workspaceId, ct);
        return Ok(invites);
    }

    /// <summary>
    /// Create a single-use invite link for a shared workspace. Every link grants read access and expires after
    /// <see cref="WorkspaceInviteOptions.ExpirationMinutes"/>; the caller chooses neither.
    /// </summary>
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<WorkspaceInviteCreatedDto>> CreateInviteUrl(
        [FromQuery] Guid workspaceId,
        CancellationToken ct = default)
    {
        if (workspaceId == Guid.Empty)
            return BadRequest(new { error = "Workspace ID is required." });

        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.ManageInvites, ct);
        if (!auth.Succeeded) return Reject(auth);
        var member = auth.Member;

        if (!member.IsShared)
            return BadRequest(new { error = "Collaborators can only be invited to a shared workspace." });

        var now = DateTime.UtcNow;
        var activeInviteCount = await _context.WorkspaceInvites
            .CountAsync(i => i.WorkspaceId == workspaceId && i.RedeemedAt == null && i.Expiration > now, ct);

        if (activeInviteCount >= _inviteOptions.MaxActiveInvites)
            return Conflict(new
            {
                error = $"Workspace has reached the maximum of {_inviteOptions.MaxActiveInvites} active invite links.",
            });

        var token = InviteToken.GenerateToken();
        var invite = new WorkspaceInvite
        {
            Id = Guid.CreateVersion7(),
            OwnerId = member.UserId,
            WorkspaceId = workspaceId,
            DefaultPermission = WorkspacePermission.Read,
            Hash = InviteToken.HashToken(token),
            Expiration = now.AddMinutes(_inviteOptions.ExpirationMinutes),
        };

        await _context.WorkspaceInvites.AddAsync(invite, ct);
        await _activityLog.RecordAsync(
            member, WorkspaceLogAction.InviteCreated, WorkspaceLogEntityType.Invite, invite.Id,
            new InviteLogPayload(invite.DefaultPermission, invite.Expiration), ct);

        try
        {
            await _context.SaveChangesAsync(CancellationToken.None);
        }
        catch (DbUpdateException)
        {
            return Conflict(new { error = "Failed to create invite link." });
        }

        // Not tied to the request: the client going away must not leave the old list cached.
        await _workspaceQuery.InvalidateWorkspaceInvitesAsync(workspaceId, CancellationToken.None);
        await _realtime.NotifyAsync(workspaceId, WorkspaceRealtimeTopic.Invites, SignalRConnectionIdToExclude);

        return Created((string?)null, new WorkspaceInviteCreatedDto
        {
            Id = invite.Id,
            Hash = token,
            Expiration = invite.Expiration,
        });
    }

    /// <summary>
    /// Revoke a workspace invite link.
    /// </summary>
    [HttpDelete]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> DeleteInvite(
        [FromQuery] Guid workspaceId,
        [FromQuery] Guid inviteId,
        CancellationToken ct = default)
    {
        if (workspaceId == Guid.Empty)
            return BadRequest(new { error = "Workspace ID is required." });

        if (inviteId == Guid.Empty)
            return BadRequest(new { error = "Invite ID is required." });

        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.ManageInvites, ct);
        if (!auth.Succeeded) return Reject(auth);

        await _activityLog.PrimeAsync(auth.Member, ct);

        var invite = await _context.WorkspaceInvites
            .FirstOrDefaultAsync(i => i.Id == inviteId && i.WorkspaceId == workspaceId, ct);

        if (invite == null)
            return NotFound(new { error = "Invite not found." });

        // One SaveChangesAsync, so the delete and the log row commit together.
        _context.WorkspaceInvites.Remove(invite);
        await _activityLog.RecordAsync(
            auth.Member, WorkspaceLogAction.InviteDeleted, WorkspaceLogEntityType.Invite, invite.Id,
            new InviteLogPayload(invite.DefaultPermission, invite.Expiration), ct);

        try
        {
            await _context.SaveChangesAsync(CancellationToken.None);
        }
        catch (DbUpdateConcurrencyException)
        {
            return NotFound(new { error = "Invite not found." });
        }

        // Not tied to the request: the client going away must not leave the old list cached.
        await _workspaceQuery.InvalidateWorkspaceInvitesAsync(workspaceId, CancellationToken.None);
        await _realtime.NotifyAsync(workspaceId, WorkspaceRealtimeTopic.Invites, SignalRConnectionIdToExclude);

        return NoContent();
    }

    /// <summary>
    /// Join a workspace using a single-use invite link.
    /// </summary>
    [HttpPost("join")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<WorkspaceAccessDto>> JoinWorkspace(
        [FromBody] JoinWorkspaceInviteRequest request,
        CancellationToken ct = default)
    {
        if (CurrentUserId is not Guid callerId) return Unauthorized();

        if (request.Id == Guid.Empty)
            return BadRequest(new { error = "Invite ID is required." });

        var providedToken = request.Hash.Trim();
        if (string.IsNullOrEmpty(providedToken))
            return BadRequest(new { error = "Invite hash is required." });

        if (providedToken.Length > InviteToken.MaxLength)
            return NotFound(new { error = "Invite not found." });

        var preview = await _context.WorkspaceInvites
            .AsNoTracking()
            .Where(i => i.Id == request.Id)
            .Select(i => new { i.WorkspaceId, i.Workspace.OwnerId, i.Workspace.Publicity })
            .FirstOrDefaultAsync(ct);
        if (preview is null)
            return NotFound(new { error = "Invite not found." });

        // The joiner is the actor. They are not a member until the join commits, so their WorkspaceMember is
        // built from the invite. Prime before the transaction so RecordAsync does no reads inside it.
        await _activityLog.PrimeAsync(
            new WorkspaceMember(callerId, preview.WorkspaceId, preview.OwnerId, preview.Publicity,
                WorkspacePermission.Read),
            ct);

        TxOutcome<JoinedWorkspace>? outcome;
        try
        {
            outcome = await SerializableTransaction.RunAsync<JoinedWorkspace>(_context, _logger, "Join workspace", async () =>
            {
                // Keeps the workspace shared until the join commits. Making it private (WorkspacePublicityService) updates
                // this row, so it waits for the join and then finds the new member. The other way around, the join waits
                // here, starts over and finds the workspace private. Without the lock both can succeed, and the joiner
                // keeps an access row in a private workspace.
                await _context.Database.ExecuteSqlAsync(
                    $"SELECT 1 FROM \"Workspaces\" WHERE \"Id\" = {preview.WorkspaceId} FOR SHARE", ct);

                var invite = await _context.WorkspaceInvites
                    .AsNoTracking()
                    .Include(i => i.Workspace)
                    .FirstOrDefaultAsync(i => i.Id == request.Id, ct);

                if (invite == null || !InviteToken.Matches(invite.Hash, providedToken))
                    return TxOutcome<JoinedWorkspace>.Fail(NotFound(new { error = "Invite not found." }));

                var ownerId = invite.Workspace.OwnerId;

                // A repeated join (a retry after the first one committed) answers with the access the caller already
                // has, and an unused link stays unused.
                var existing = await _context.WorkspaceAccesses
                    .AsNoTracking()
                    .FirstOrDefaultAsync(wa => wa.WorkspaceId == invite.WorkspaceId && wa.UserId == callerId, ct);
                if (existing != null)
                    return TxOutcome<JoinedWorkspace>.Ok(new JoinedWorkspace(existing, ownerId, IsNew: false));

                if (RedemptionError(invite) is string error)
                    return TxOutcome<JoinedWorkspace>.Fail(BadRequest(new { error }));

                var redeemedAt = DateTime.UtcNow;
                var rowsAffected = await _context.WorkspaceInvites
                    .Where(i => i.Id == invite.Id && i.RedeemedAt == null && i.Expiration > redeemedAt)
                    .ExecuteUpdateAsync(s => s.SetProperty(i => i.RedeemedAt, redeemedAt), ct);

                if (rowsAffected == 0)
                    return TxOutcome<JoinedWorkspace>.Fail(BadRequest(new { error = "Invite has already been used." }));

                var access = new WorkspaceAccess
                {
                    UserId = callerId,
                    WorkspaceId = invite.WorkspaceId,
                    Permission = invite.DefaultPermission,
                };

                _context.WorkspaceAccesses.Add(access);
                var joiner = new WorkspaceMember(
                    callerId, invite.WorkspaceId, ownerId, invite.Workspace.Publicity, access.Permission);
                await _activityLog.RecordAsync(
                    joiner, WorkspaceLogAction.MemberJoined, WorkspaceLogEntityType.Member, null,
                    new MemberLogPayload([null, access.Permission]), ct, subjectUserId: callerId);
                await _context.SaveChangesAsync(ct);

                return TxOutcome<JoinedWorkspace>.Ok(new JoinedWorkspace(access, ownerId, IsNew: true));
            }, ct);
        }
        catch (DbUpdateException)
        {
            return Conflict(new { error = "Failed to join workspace." });
        }

        if (outcome is null)
            return Conflict(new { error = "Concurrent update detected. Please retry." });
        if (outcome.Failure is not null)
            return outcome.Failure;

        var joined = outcome.Value!;
        var response = WorkspaceUtil.ToDto(joined.Access, joined.OwnerId);
        if (!joined.IsNew)
            return Ok(response);

        await InvalidateJoinCachesAsync(joined.Access.WorkspaceId, callerId, joined.OwnerId);
        await _realtime.NotifyAsync(joined.Access.WorkspaceId, WorkspaceRealtimeTopic.Access, SignalRConnectionIdToExclude);
        await _realtime.NotifyAsync(joined.Access.WorkspaceId, WorkspaceRealtimeTopic.Invites, SignalRConnectionIdToExclude);

        return Created((string?)null, response);
    }

    /// <param name="IsNew">False when the caller was already a member, and nothing changed.</param>
    private sealed record JoinedWorkspace(WorkspaceAccess Access, Guid OwnerId, bool IsNew);
}

public class JoinWorkspaceInviteRequest
{
    public Guid Id { get; set; }

    [Required]
    public string Hash { get; set; } = "";
}

public class WorkspaceInviteCreatedDto
{
    public Guid Id { get; set; }
    public string Hash { get; set; } = "";
    public DateTime Expiration { get; set; }
}
