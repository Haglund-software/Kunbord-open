using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using backend.Models;
using backend.SignalR;
using backend.Util;
using backend.Controllers;

namespace backend.Features;

[ApiController]
[Route("api/User")]
[Produces("application/json")]
public class UserEndpoints(
    WorkspaceQuery workspaceQuery,
    ColorQuery colorQuery,
    UserQuery userQuery,
    IWorkspaceRealtimeNotifier realtime) : KunbordController
{
    /// <summary>
    /// The authenticated user's Kunbord id: the id every other response uses for them, so the client can tell
    /// which member, assignee or invite creator is "me". Works before a profile exists.
    /// </summary>
    [HttpGet("me")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public ActionResult<CurrentUserDto> GetMe()
    {
        if (CurrentUserId is not Guid userId) return Unauthorized();
        return Ok(new CurrentUserDto(userId));
    }

    /// <summary>
    /// Every account on this Kunbord, the Owner first, then the Admins, then by name: username, avatar colour and
    /// instance role only. Any signed-in user may list them, also those they share no workspace with. What each may do
    /// is in <see cref="InstanceEndpoints.GetPermissions"/>, for the Owner and Admins.
    /// </summary>
    [HttpGet("all")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<List<UserListEntryDto>>> GetAll(CancellationToken ct = default)
    {
        if (CurrentUserId is null) return Unauthorized();
        return Ok(await userQuery.GetAllUsersAsync(ct));
    }

    /// <summary>
    /// Deletes the authenticated user's account: every workspace they own (for its members too), their access to
    /// other people's workspaces, their profile, and their sign-in account, then signs this browser out. Cannot be
    /// undone. The Owner gets 409 while other accounts exist.
    /// </summary>
    [HttpDelete("me")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> DeleteMe(
        [FromServices] UserAccountDeletion deletion,
        [FromServices] SignInManager<User> signIn,
        CancellationToken ct = default)
    {
        if (CurrentUserId is not Guid userId) return Unauthorized();

        if (await deletion.MustTransferOwnershipFirstAsync(userId, ct))
            return Conflict(new
            {
                error = "You own this Kunbord. Hand ownership to another account before deleting yours.",
                code = "transfer_ownership_first",
            });

        await deletion.DeleteAsync(userId, ct);
        await signIn.SignOutAsync();
        return NoContent();
    }

    /// <summary>
    /// Returns profile info for the authenticated user,
    /// or for another user who shares a workspace with the caller.
    /// </summary>
    [HttpGet("info")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<UserInfoDto>> GetUserInfo(
        [FromQuery] Guid? userId = null,
        CancellationToken ct = default)
    {
        if (CurrentUserId is not Guid callerUserId) return Unauthorized();

        var targetUserId = userId ?? callerUserId;

        if (!await workspaceQuery.CanViewUserInfoAsync(callerUserId, targetUserId, ct))
            return NotFound(new { error = "User not found.", code = "not_found" });

        // Every account has a profile from sign-up, so null means the account is gone.
        var result = await userQuery.GetUserInfoAsync(targetUserId, ct);
        if (result is null)
            return NotFound(new { error = "User not found.", code = "not_found" });

        return Ok(result);
    }

    /// <summary>
    /// Updates the authenticated user's profile.
    /// </summary>
    [HttpPut("info")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<UserInfoDto>> PutUserInfo(
        [FromBody] PutUserInfoRequest request,
        CancellationToken ct = default)
    {
        if (CurrentUserId is not Guid userId) return Unauthorized();

        var username = request.Username?.Trim() ?? string.Empty;
        if (string.IsNullOrEmpty(username))
            return BadRequest(new { error = "Username is required.", code = "invalid_username" });

        Guid? avatarColorId = request.AvatarColorId == Guid.Empty
            ? null
            : request.AvatarColorId;

        if (avatarColorId.HasValue)
        {
            var colors = await colorQuery.GetColorsAsync(ct);
            if (colors.All(c => c.Id != avatarColorId.Value))
            {
                return BadRequest(new
                {
                    error = "Avatar color is invalid.",
                    code = "invalid_avatar_color",
                });
            }
        }

        try
        {
            var result = await userQuery.UpdateUserInfoAsync(
                userId,
                username,
                avatarColorId,
                ct);
            if (result is null)
                return NotFound(new { error = "User not found.", code = "not_found" });

            // Not tied to the request: the profile is saved, so the others are told also when the client is gone.
            await workspaceQuery.InvalidateCanViewUserInfoAsync(userId, CancellationToken.None);
            var workspaceIds = await workspaceQuery.GetAccessibleWorkspaceIdsAsync(userId, CancellationToken.None);
            await realtime.NotifyUserProfileChangedAsync(userId, workspaceIds, SignalRConnectionIdToExclude);

            return Ok(result);
        }
        catch (DbUpdateException ex)
            when (PostgresConcurrency.IsUniqueViolationOnColumn(ex, nameof(Models.User.DisplayNameHash)))
        {
            return BadRequest(new
            {
                error = "Username is already taken.",
                code = "username_taken",
            });
        }
        catch (DbUpdateException)
        {
            return BadRequest(new
            {
                error = "Failed to save profile. Please try again.",
                code = "save_failed",
            });
        }
    }
}

public class PutUserInfoRequest
{
    [Required]
    [MaxLength(User.MaxDisplayNameLength)]
    public string Username { get; set; } = string.Empty;

    public Guid? AvatarColorId { get; set; }
}

public sealed record CurrentUserDto(Guid Id);
