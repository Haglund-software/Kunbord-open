using backend.Authorization;
using backend.Controllers;
using backend.Data;
using backend.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace backend.Features;

/// <summary>
/// The caller's own view of a workspace's boards. Any member may read and change theirs, whatever their permission. No
/// one else sees it, so a change sends no realtime event. Not cached: it is one lookup by primary key.
/// </summary>
[ApiController]
[Route("api/UserWorkspaceSettings")]
[Produces("application/json")]
public class UserWorkspaceSettingsEndpoints(DataContext context, IWorkspaceAuthorizer workspaceAuthorizer)
    : WorkspaceScopedController(workspaceAuthorizer)
{
    [HttpGet("{workspaceId:guid}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<UserWorkspaceSettingsDto>> GetUserWorkspaceSettings(
        Guid workspaceId,
        CancellationToken ct = default)
    {
        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.View, ct);
        if (!auth.Succeeded) return Reject(auth);
        var userId = auth.Member.UserId;

        var settings = await context.UserWorkspaceSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.UserId == userId && s.WorkspaceId == workspaceId, ct);

        return Ok(UserWorkspaceSettingsDto.FromEntity(settings ?? new UserWorkspaceSettings()));
    }

    /// <summary>Only fields present in the request body are updated.</summary>
    [HttpPatch("{workspaceId:guid}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<UserWorkspaceSettingsDto>> PatchUserWorkspaceSettings(
        Guid workspaceId,
        [FromBody] PatchUserWorkspaceSettingsRequest request,
        CancellationToken ct = default)
    {
        if (!request.HasAnyField())
            return BadRequest(new { error = "At least one setting must be provided." });

        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.View, ct);
        if (!auth.Succeeded) return Reject(auth);

        var defaults = new UserWorkspaceSettings();
        try
        {
            // One statement, so two changes at the same moment can't both insert the row or undo each other.
            var saved = await context.UserWorkspaceSettings
                .FromSql($"""
                    INSERT INTO "UserWorkspaceSettings" AS s
                      ("UserId", "WorkspaceId", "ShowItemCount", "ShowBoardDescriptions", "StripedBoards",
                       "ShowBoardTableSwitch")
                    VALUES ({auth.Member.UserId}, {workspaceId},
                            {request.ShowItemCount ?? defaults.ShowItemCount},
                            {request.ShowBoardDescriptions ?? defaults.ShowBoardDescriptions},
                            {request.StripedBoards ?? defaults.StripedBoards},
                            {request.ShowBoardTableSwitch ?? defaults.ShowBoardTableSwitch})
                    ON CONFLICT ("UserId", "WorkspaceId") DO UPDATE SET
                      "ShowItemCount" = COALESCE({request.ShowItemCount}, s."ShowItemCount"),
                      "ShowBoardDescriptions" = COALESCE({request.ShowBoardDescriptions}, s."ShowBoardDescriptions"),
                      "StripedBoards" = COALESCE({request.StripedBoards}, s."StripedBoards"),
                      "ShowBoardTableSwitch" = COALESCE({request.ShowBoardTableSwitch}, s."ShowBoardTableSwitch")
                    RETURNING *
                    """)
                .AsNoTracking()
                .ToListAsync(ct);
            return Ok(UserWorkspaceSettingsDto.FromEntity(saved.Single()));
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.ForeignKeyViolation)
        {
            // The caller lost access after the check: they left, were removed, or the workspace is gone.
            return NotFound(new { error = "Workspace not found." });
        }
    }
}

public class PatchUserWorkspaceSettingsRequest
{
    public bool? ShowItemCount { get; set; }

    public bool? ShowBoardDescriptions { get; set; }

    public bool? StripedBoards { get; set; }

    public bool? ShowBoardTableSwitch { get; set; }

    public bool HasAnyField() =>
        ShowItemCount is not null || ShowBoardDescriptions is not null || StripedBoards is not null ||
        ShowBoardTableSwitch is not null;
}
