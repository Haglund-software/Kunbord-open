using System.ComponentModel.DataAnnotations;
using backend.Authorization;
using backend.Controllers;
using backend.Data;
using backend.Util;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace backend.Features;

/// <summary>
/// What the Owner and Admins decide for the whole Kunbord: what each account may do, who is an Admin, and whether AI is
/// on at all. User ids travel in the body, so they stay out of URLs (and so out of error reports and proxy logs).
/// </summary>
[ApiController]
[Route("api/Instance")]
[Produces("application/json")]
public class InstanceEndpoints(
    DataContext context,
    IInstanceAuthorizer instance,
    UserQuery userQuery,
    ILogger<InstanceEndpoints> logger) : KunbordController
{
    /// <summary>The caller's role, or the target's, does not allow the change.</summary>
    public const string NotAllowedCode = "instance_not_allowed";

    /// <summary>
    /// What every account may do. For the Owner and Admins only; names and roles are in <c>GET api/user/all</c>.
    /// </summary>
    [HttpGet("permissions")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<List<InstancePermissionsDto>>> GetPermissions(CancellationToken ct = default)
    {
        var caller = await FindManagerAsync(ct);
        if (caller is null) return NotAManager();

        var members = await instance.ListMembersAsync(ct);
        return Ok(members.Select(target => InstancePermissionsDto.For(caller, target)).ToList());
    }

    /// <summary>
    /// Changes what one account may do; a field left out stays as it is. The Owner may change anyone but themselves,
    /// Admins only Members. Applies to the account's next request.
    /// </summary>
    [HttpPatch("permissions")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<InstancePermissionsDto>> PatchPermissions(
        [FromBody] PatchInstancePermissionsRequest request,
        CancellationToken ct = default)
    {
        if (request.CanUseAi is null && request.CanCreateWorkspaces is null)
            return BadRequest(new { error = "At least one permission must be provided." });

        var caller = await FindManagerAsync(ct);
        if (caller is null) return NotAManager();

        var target = await instance.FindMemberAsync(request.UserId, ct);
        if (target is null) return UserNotFound();
        if (!InstanceRules.CanChangePermissions(caller, target))
            return NotAllowed("Only the Owner can change what an Admin may do, and nobody changes the Owner.");

        // A new stamp, as Identity sets on its own saves: those write every column, so one that loaded the row before
        // this would otherwise put the old permissions back.
        var updated = await context.Users
            .Where(u => u.Id == target.UserId)
            .ExecuteUpdateAsync(setters =>
            {
                setters.SetProperty(u => u.ConcurrencyStamp, Guid.NewGuid().ToString());
                if (request.CanUseAi is bool canUseAi)
                    setters.SetProperty(u => u.CanUseAi, canUseAi);
                if (request.CanCreateWorkspaces is bool canCreateWorkspaces)
                    setters.SetProperty(u => u.CanCreateWorkspaces, canCreateWorkspaces);
            }, ct);
        if (updated == 0) return UserNotFound(); // deleted since it was read

        return Ok(InstancePermissionsDto.For(caller, target with
        {
            AiAllowed = request.CanUseAi ?? target.AiAllowed,
            WorkspacesAllowed = request.CanCreateWorkspaces ?? target.WorkspacesAllowed,
        }));
    }

    /// <summary>
    /// Makes an account Admin, or a Member again. Owner only, and not for the Owner's own account. What the account may
    /// do stays as it was.
    /// </summary>
    [HttpPut("role")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<InstanceRoleDto>> PutRole(
        [FromBody] PutInstanceRoleRequest request,
        CancellationToken ct = default)
    {
        if (!InstanceRules.IsAssignableRole(request.Role))
            return BadRequest(new { error = $"Role must be {InstanceRoles.Admin} or {InstanceRoles.Member}." });

        var caller = await FindManagerAsync(ct);
        if (caller is null) return NotAManager();

        var roleId = request.Role == InstanceRoles.Admin ? InstanceRoles.AdminId : InstanceRoles.MemberId;
        var outcome = await SerializableTransaction.RunAsync(context, logger, "Change instance role", async () =>
        {
            var target = await instance.FindMemberAsync(request.UserId, ct);
            if (target is null)
                return TxOutcome<InstanceRoleDto>.Fail(UserNotFound());
            if (!InstanceRules.CanChangeRole(caller, target))
                return TxOutcome<InstanceRoleDto>.Fail(
                    NotAllowed("Only the Owner can change who is an Admin, and the Owner's own role can't change."));

            // An account has one role.
            await context.UserRoles.Where(r => r.UserId == target.UserId).ExecuteDeleteAsync(ct);
            context.UserRoles.Add(new IdentityUserRole<Guid> { UserId = target.UserId, RoleId = roleId });
            await context.SaveChangesAsync(ct);

            return TxOutcome<InstanceRoleDto>.Ok(new InstanceRoleDto(target.UserId, request.Role));
        }, ct);

        if (outcome is null)
            return Conflict(new { error = "This person's role changed. Reload and try again.", code = "try_again" });
        if (outcome.Failure is not null) return outcome.Failure;

        // Saved from here on, so a client that disconnects must not leave the old role in the cached list.
        await userQuery.InvalidateAllUsersAsync(CancellationToken.None);
        return Ok(outcome.Value);
    }

    /// <summary>
    /// Turns AI on or off for everyone, for the Owner and Admins. Workspaces keep their own setting, so turning it on
    /// again brings back AI where it was on. Clients read it from the session.
    /// </summary>
    [HttpPut("ai")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<InstanceAiDto>> PutAi(
        [FromBody] PutInstanceAiRequest request,
        CancellationToken ct = default)
    {
        var caller = await FindManagerAsync(ct);
        if (caller is null) return NotAManager();

        await context.InstanceSettings.ExecuteUpdateAsync(s => s.SetProperty(i => i.AiEnabled, request.Enabled), ct);
        return Ok(new InstanceAiDto(request.Enabled));
    }

    /// <summary>The caller when they are the Owner or an Admin, otherwise null.</summary>
    private async Task<InstanceMember?> FindManagerAsync(CancellationToken ct)
    {
        if (CurrentUserId is not Guid userId) return null;

        var caller = await instance.FindMemberAsync(userId, ct);
        return caller?.CanManageUsers == true ? caller : null;
    }

    private ObjectResult NotAManager() => NotAllowed("Only the Owner and Admins can manage this Kunbord.");

    private ObjectResult NotAllowed(string error) => Forbidden(error, NotAllowedCode);

    private NotFoundObjectResult UserNotFound() => NotFound(new { error = "User not found.", code = "not_found" });
}

public class PatchInstancePermissionsRequest
{
    [Required]
    public Guid UserId { get; set; }

    public bool? CanUseAi { get; set; }

    public bool? CanCreateWorkspaces { get; set; }
}

public class PutInstanceRoleRequest
{
    [Required]
    public Guid UserId { get; set; }

    /// <summary><c>Admin</c> or <c>Member</c>.</summary>
    [Required]
    public string Role { get; set; } = string.Empty;
}

public class PutInstanceAiRequest
{
    /// <summary>Required, so a body without it is refused instead of turning AI off.</summary>
    public required bool Enabled { get; set; }
}

/// <summary>What one account may do on this Kunbord. The Owner may always do everything.</summary>
/// <param name="CanChange">Whether the caller may change them (<see cref="InstanceRules.CanChangePermissions"/>).</param>
public sealed record InstancePermissionsDto(Guid UserId, bool CanUseAi, bool CanCreateWorkspaces, bool CanChange)
{
    public static InstancePermissionsDto For(InstanceMember caller, InstanceMember target) => new(
        target.UserId,
        target.CanUseAi,
        target.CanCreateWorkspaces,
        InstanceRules.CanChangePermissions(caller, target));
}

public sealed record InstanceRoleDto(Guid UserId, string Role);

public sealed record InstanceAiDto(bool Enabled);
