using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using backend.Models;
using backend.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using backend.Controllers;

namespace backend.Features;

[ApiController]
[Route("api/UserPreferences")]
[Produces("application/json")]
public class UserPreferencesEndpoints : KunbordController
{
    private readonly UserQuery _userQuery;

    public UserPreferencesEndpoints(UserQuery userQuery)
    {
        _userQuery = userQuery;
    }

    [HttpGet]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<UserPreferencesDto>> GetUserPreferences(CancellationToken ct = default)
    {
        if (CurrentUserId is not Guid userId) return Unauthorized();

        var preferences = await _userQuery.GetUserPreferencesAsync(userId, ct);
        return Ok(preferences);
    }

    [HttpPatch]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<UserPreferencesDto>> PatchUserPreferences(
        [FromBody] PatchUserPreferencesRequest request,
        CancellationToken ct = default)
    {
        if (CurrentUserId is not Guid userId) return Unauthorized();

        if (!request.HasAnyField())
            return BadRequest(new { error = "At least one preference field must be provided." });

        if (request.Locale is not null && !Enum.IsDefined(request.Locale.Value))
            return BadRequest(new { error = "Invalid locale." });

        if (request.Theme is not null && !Enum.IsDefined(request.Theme.Value))
            return BadRequest(new { error = "Invalid theme." });

        try
        {
            var updated = await _userQuery.UpdateUserPreferencesAsync(
                userId,
                request.Locale,
                request.Theme,
                request.AnimationsEnabled,
                request.ShowItemCount,
                request.ShowBoardDescriptions,
                request.StripedBoards,
                request.EnableBoardTableView,
                ct);
            return Ok(updated);
        }
        catch (DbUpdateException)
        {
            return BadRequest(new { error = "Failed to update preferences." });
        }
    }
}

public class PatchUserPreferencesRequest
{
    [EnumDataType(typeof(WorkspaceLocale))]
    [JsonConverter(typeof(JsonStringEnumConverter))]
    public WorkspaceLocale? Locale { get; set; }

    [EnumDataType(typeof(AppTheme))]
    public AppTheme? Theme { get; set; }

    public bool? AnimationsEnabled { get; set; }

    public bool? ShowItemCount { get; set; }

    public bool? ShowBoardDescriptions { get; set; }

    public bool? StripedBoards { get; set; }

    public bool? EnableBoardTableView { get; set; }

    public bool HasAnyField() =>
        Locale is not null || Theme is not null || AnimationsEnabled is not null ||
        ShowItemCount is not null || ShowBoardDescriptions is not null || StripedBoards is not null ||
        EnableBoardTableView is not null;
}
