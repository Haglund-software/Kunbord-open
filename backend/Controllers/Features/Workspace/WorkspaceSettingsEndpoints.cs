using System.ComponentModel.DataAnnotations;
using System.Globalization;
using backend.Authorization;
using backend.Constants;
using backend.Data;
using backend.Models;
using backend.Services;
using backend.SignalR;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using backend.Controllers;

namespace backend.Features;

/// <summary>
/// Workspace Settings management endpoints
/// </summary>
[ApiController]
[Route("api/WorkspaceSettings")]
[Produces("application/json")]
public class WorkspaceSettingsEndpoints : WorkspaceScopedController
{
    private readonly DataContext _context;
    private readonly WorkspaceQuery _workspaceQuery;
    private readonly IWorkspaceRealtimeNotifier _realtime;
    private readonly IWorkspaceActivityLog _activityLog;
    private readonly ICryptoService _crypto;
    private readonly INotificationService _notifications;
    private readonly ILogger<WorkspaceSettingsEndpoints> _logger;

    public WorkspaceSettingsEndpoints(
        DataContext context,
        WorkspaceQuery workspaceQuery,
        IWorkspaceRealtimeNotifier realtime,
        IWorkspaceActivityLog activityLog,
        ICryptoService crypto,
        INotificationService notifications,
        IWorkspaceAuthorizer workspaceAuthorizer,
        ILogger<WorkspaceSettingsEndpoints> logger)
        : base(workspaceAuthorizer)
    {
        _context = context;
        _workspaceQuery = workspaceQuery;
        _realtime = realtime;
        _activityLog = activityLog;
        _crypto = crypto;
        _notifications = notifications;
        _logger = logger;
    }

    /// <summary>
    /// Get settings for the given workspace (must be owned by the authenticated user).
    /// Auto-creates settings if they don't exist yet.
    /// </summary>
    [HttpGet]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<WorkspaceSettingsDto>> GetWorkspaceSettings(
        [FromQuery] Guid workspaceId, CancellationToken ct = default)
    {
        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.View, ct);
        if (!auth.Succeeded) return Reject(auth);

        var settings = await _workspaceQuery.GetWorkspaceSettingsAsync(workspaceId, ct);
        return Ok(settings);
    }

    /// <summary>
    /// Partially update preferences for the given workspace.
    /// Only fields present in the request body will be updated.
    /// </summary>
    [HttpPatch("preferences")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<WorkspaceSettingsDto>> PatchPreferences(
        [FromQuery] Guid workspaceId,
        [FromBody] PatchPreferencesRequest request,
        CancellationToken ct = default)
    {
        if (!request.HasAnyField())
            return BadRequest(new { error = "At least one preference field must be provided." });

        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.ManageWorkspace, ct);
        if (!auth.Succeeded) return Reject(auth);

        var settings = await _context.WorkspaceSettings
            .FirstOrDefaultAsync(s => s.WorkspaceId == workspaceId, ct);

        if (settings == null)
            return NotFound(new { error = "Workspace settings not found." });

        var prefs = settings.Preferences;

        if (request.ColumnLayout is not null) prefs.ColumnLayout = request.ColumnLayout.Value;
        if (request.CardDensity is not null) prefs.CardDensity = request.CardDensity.Value;
        if (request.WrapColumns is not null) prefs.WrapColumns = request.WrapColumns.Value;
        if (request.ExperimentalFeaturesEnabled is not null)
            prefs.ExperimentalFeaturesEnabled = request.ExperimentalFeaturesEnabled.Value;
        if (request.IsAiTextSuggestionsEnabled is not null)
            prefs.IsAiTextSuggestionsEnabled = request.IsAiTextSuggestionsEnabled.Value;
        if (request.AiContextExcludeBoards is not null)
            prefs.AiContextExcludeBoards = request.AiContextExcludeBoards.Value;
        if (request.AiContextExcludeCategories is not null)
            prefs.AiContextExcludeCategories = request.AiContextExcludeCategories.Value;
        if (request.AiContextIncludeRecentItems is not null)
            prefs.AiContextIncludeRecentItems = request.AiContextIncludeRecentItems.Value;

        try
        {
            await _context.SaveChangesAsync(CancellationToken.None);
        }
        catch (DbUpdateException ex)
        {
            return BadRequest(new { error = "Failed to update preferences: " + ex.InnerException?.Message });
        }

        // Not tied to the request: the client going away must not leave the old settings cached.
        await _workspaceQuery.InvalidateWorkspaceSettingsAsync(workspaceId, CancellationToken.None);
        await _realtime.NotifyAsync(workspaceId, WorkspaceRealtimeTopic.Settings, SignalRConnectionIdToExclude);
        return Ok(WorkspaceSettingsDto.FromEntity(settings));
    }

    /// <summary>
    /// Turn the activity log on or off, or change how many days it is kept. Owner only.
    /// Retention 0 turns logging off; the next purge then deletes every entry.
    /// </summary>
    [HttpPatch("logging")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<WorkspaceSettingsDto>> PatchLogging(
        [FromQuery] Guid workspaceId,
        [FromBody] PatchLoggingRequest request,
        CancellationToken ct = default)
    {
        if (!LogRetention.AllowedDays.Contains(request.LogRetentionDays))
            return BadRequest(new
            {
                error = $"LogRetentionDays must be one of {string.Join(", ", LogRetention.AllowedDays.Order())}."
            });

        var auth = await AuthorizeAsync(workspaceId, WorkspaceCapability.ManageWorkspace, ct);
        if (!auth.Succeeded) return Reject(auth);

        if (!auth.Member.IsShared && request.LogRetentionDays > 0)
            return BadRequest(new { error = "Only shared workspaces have an activity log." });

        // Before the change is tracked. Both directions are logged: turning it off while logging is still
        // on, turning it on directly below (the next purge removes the row if retention ends up 0).
        var wasLogging = await _activityLog.PrimeAsync(auth.Member, ct);

        var settings = await _context.WorkspaceSettings
            .FirstOrDefaultAsync(s => s.WorkspaceId == workspaceId, ct);

        if (settings == null)
            return NotFound(new { error = "Workspace settings not found." });

        var fromDays = settings.LogRetentionDays;
        if (fromDays == request.LogRetentionDays)
            return Ok(WorkspaceSettingsDto.FromEntity(settings));

        settings.LogRetentionDays = request.LogRetentionDays;
        settings.UpdatedAt = DateTime.UtcNow;

        var payload = new LogRetentionChangedLogPayload(fromDays, request.LogRetentionDays);
        if (wasLogging)
        {
            await _activityLog.RecordAsync(
                auth.Member, WorkspaceLogAction.LogRetentionChanged, WorkspaceLogEntityType.Workspace,
                workspaceId, payload, ct);
        }
        else if (auth.Member.IsShared)
        {
            // Logging was off, so the instance is primed as "off". Write the row directly.
            var dataKey = await _workspaceQuery.GetWorkspaceDataKeyAsync(workspaceId, ct);
            if (dataKey is not null)
                _context.WorkspaceLogs.Add(WorkspaceActivityLog.CreateEntry(
                    _crypto, dataKey, auth.Member, WorkspaceLogAction.LogRetentionChanged,
                    WorkspaceLogEntityType.Workspace, workspaceId, payload));
        }

        try
        {
            await _context.SaveChangesAsync(CancellationToken.None);
        }
        catch (DbUpdateException)
        {
            return BadRequest(new { error = "Failed to update logging." });
        }

        // Not tied to the request: the client going away must not leave the old settings cached.
        await _workspaceQuery.InvalidateWorkspaceSettingsAsync(workspaceId, CancellationToken.None);
        await _realtime.NotifyAsync(workspaceId, WorkspaceRealtimeTopic.Settings, SignalRConnectionIdToExclude);
        if (auth.Member.IsShared)
        {
            try
            {
                await NotifyLoggingChangedAsync(auth.Member, fromDays, request.LogRetentionDays, CancellationToken.None);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                // Best-effort: the change is already saved.
                _logger.LogWarning(ex, "Failed to notify members of a logging change in workspace {WorkspaceId}",
                    workspaceId);
            }
        }
        return Ok(WorkspaceSettingsDto.FromEntity(settings));
    }

    /// <summary>
    /// Everyone in the workspace is told when the activity log is turned on or off or its retention changes,
    /// since it records what they do. Call after the change has committed.
    /// </summary>
    private async Task NotifyLoggingChangedAsync(
        WorkspaceMember actor,
        short fromDays,
        short toDays,
        CancellationToken ct)
    {
        var kind = (fromDays, toDays) switch
        {
            (0, _) => NotificationKind.WorkspaceLoggingEnabled,
            (_, 0) => NotificationKind.WorkspaceLoggingDisabled,
            _ => NotificationKind.WorkspaceLogRetentionChanged,
        };

        var recipients = await _context.WorkspaceAccesses
            .AsNoTracking()
            .Where(wa => wa.WorkspaceId == actor.WorkspaceId)
            .Select(wa => wa.UserId)
            .ToListAsync(ct);

        var encryptedName = await _context.Workspaces
            .AsNoTracking()
            .Where(w => w.Id == actor.WorkspaceId)
            .Select(w => w.Name)
            .FirstOrDefaultAsync(ct);
        var dataKey = await _workspaceQuery.GetWorkspaceDataKeyAsync(actor.WorkspaceId, ct);

        // Plain text here; the notification service encrypts the name with the workspace data key.
        await _notifications.CreateAsync(
            recipients,
            kind,
            actorUserId: actor.UserId,
            entityId: actor.WorkspaceId,
            data: new NotificationData
            {
                WorkspaceId = actor.WorkspaceId,
                WorkspaceName = encryptedName is null || dataKey is null ? null : _crypto.Decrypt(encryptedName, dataKey),
                From = fromDays.ToString(CultureInfo.InvariantCulture),
                To = toDays.ToString(CultureInfo.InvariantCulture),
            },
            ct: ct);
    }
}

public class PatchLoggingRequest
{
    public short LogRetentionDays { get; set; }
}

public class PatchPreferencesRequest
{
    [EnumDataType(typeof(BoardColumnLayout))]
    public BoardColumnLayout? ColumnLayout { get; set; }

    [EnumDataType(typeof(CardDensity))]
    public CardDensity? CardDensity { get; set; }

    public bool? WrapColumns { get; set; }
    public bool? ExperimentalFeaturesEnabled { get; set; }
    public bool? IsAiTextSuggestionsEnabled { get; set; }
    public bool? AiContextExcludeBoards { get; set; }
    public bool? AiContextExcludeCategories { get; set; }
    public bool? AiContextIncludeRecentItems { get; set; }

    public bool HasAnyField() =>
        ColumnLayout is not null || CardDensity is not null ||
        WrapColumns is not null || ExperimentalFeaturesEnabled is not null ||
        IsAiTextSuggestionsEnabled is not null || AiContextExcludeBoards is not null ||
        AiContextExcludeCategories is not null || AiContextIncludeRecentItems is not null;
}
