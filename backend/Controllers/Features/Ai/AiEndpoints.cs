using System.ComponentModel.DataAnnotations;
using backend.Authorization;
using backend.Constants;
using backend.Controllers;
using backend.Models;
using backend.SignalR;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace backend.Features;

/// <summary>
/// AI suggestions for item names, descriptions and categories, from the Neon AI Gateway. Suggestions go back to
/// the caller and are never saved. Every call draws from the workspace owner's monthly token pool
/// (<see cref="IAiQuota"/>).
/// </summary>
[ApiController]
[Route("api/Ai")]
[Produces("application/json")]
public class AiEndpoints : WorkspaceScopedController
{
    public const string RateLimitPolicy = "ai";
    public const int RequestsPerMinute = 10;
    public const string RateLimitedCode = "ai_rate_limited";

    /// <summary>The workspace has <see cref="WorkspacePreferences.IsAiTextSuggestionsEnabled"/> off.</summary>
    public const string AiDisabledCode = "ai_text_suggestions_disabled";

    /// <summary>AI is off for the whole instance (<see cref="InstanceSettings.AiEnabled"/>).</summary>
    public const string AiInstanceDisabledCode = "ai_instance_disabled";

    /// <summary>The caller may not use AI (<see cref="InstanceMember.CanUseAi"/>), in any workspace.</summary>
    public const string AiNotPermittedCode = "ai_not_permitted";

    /// <summary>Most earlier suggestions a request may ask the model to avoid; bounds the prompt's size.</summary>
    public const int MaxExcludedSuggestions = 9;

    /// <summary>Newest item names on the target board an item draft sees, when the owner allows it.</summary>
    public const int RecentItemsInContext = 10;

    private readonly WorkspaceQuery _workspaceQuery;
    private readonly IAiQuota _quota;
    private readonly IInstanceAuthorizer _instance;
    private readonly UserQuery _userQuery;
    private readonly CategoryQuery _categoryQuery;
    private readonly ColorQuery _colorQuery;
    private readonly BoardQuery _boardQuery;
    private readonly IWorkspaceRealtimeNotifier _realtime;
    private readonly ILogger<AiEndpoints> _logger;



    public AiEndpoints(
        UserQuery userQuery,
        WorkspaceQuery workspaceQuery,
        CategoryQuery categoryQuery,
        ColorQuery colorQuery,
        BoardQuery boardQuery,
        IAiQuota quota,
        IInstanceAuthorizer instance,
        IWorkspaceAuthorizer workspaceAuthorizer,
        IWorkspaceRealtimeNotifier realtime,
        ILogger<AiEndpoints> logger)
        : base(workspaceAuthorizer)
    {
        _logger = logger;
        _userQuery = userQuery;
        _workspaceQuery = workspaceQuery;
        _categoryQuery = categoryQuery;
        _colorQuery = colorQuery;
        _boardQuery = boardQuery;
        _quota = quota;
        _instance = instance;
        _realtime = realtime;
    }

    /// <summary>
    /// Generate item name suggestions for the given workspace. Does not persist. POST so the prompt, which is
    /// workspace content, travels in the body and stays out of URLs (and so out of error reports and proxy logs).
    /// </summary>
    [HttpPost("name")]
    [EnableRateLimiting(RateLimitPolicy)]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType(StatusCodes.Status502BadGateway)]
    public async Task<ActionResult<GenerateNamesResponse>> GenerateNames(
        [FromQuery] Guid workspaceId,
        [FromBody] GenerateNamesRequest request,
        [FromServices] ICallNeonAi neonAi,
        CancellationToken ct = default)
    {
        var (accessError, member) = await VerifyAiFeatureAccess(workspaceId, WorkspaceCapability.EditItems, ct);
        if (accessError is not null)
            return accessError;

        if (CurrentUserId is not Guid userId)
            return Unauthorized();

        var userPrefs = await _userQuery.GetUserPreferencesAsync(userId, ct);
        var locale = userPrefs.Locale;

        var trimmedPrompt = request.Prompt.Trim();
        if (trimmedPrompt.Length == 0)
            return BadRequest(new { error = "Prompt cannot be empty." });

        var (error, names) = await GenerateAsync(
            member!,
            AiFeature.ItemName,
            token => neonAi.GenerateNamesAsync(trimmedPrompt, locale, NonBlank(request.Exclude), token),
            "Failed to generate name suggestions.",
            ct);
        if (error is not null)
            return error;

        return Ok(new GenerateNamesResponse { Names = [.. names] });
    }

    /// <summary>
    /// Generate item description suggestions for the given workspace. Does not persist. POST for the same
    /// reason as <see cref="GenerateNames"/>.
    /// </summary>
    [HttpPost("description")]
    [EnableRateLimiting(RateLimitPolicy)]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType(StatusCodes.Status502BadGateway)]
    public async Task<ActionResult<GenerateDescriptionResponse>> GenerateDescription(
        [FromQuery] Guid workspaceId,
        [FromBody] GenerateDescriptionRequest request,
        [FromServices] ICallNeonAi neonAi,
        CancellationToken ct = default)
    {
        var (accessError, member) = await VerifyAiFeatureAccess(workspaceId, WorkspaceCapability.EditItems, ct);
        if (accessError is not null)
            return accessError;

        if (CurrentUserId is not Guid userId)
            return Unauthorized();

        var userPrefs = await _userQuery.GetUserPreferencesAsync(userId, ct);
        var locale = userPrefs.Locale;

        var trimmedPrompt = request.Prompt.Trim();
        if (trimmedPrompt.Length == 0)
            return BadRequest(new { error = "Prompt cannot be empty." });

        var trimmedCardTitle = request.CardTitle.Trim();
        if (trimmedCardTitle.Length == 0)
            return BadRequest(new { error = "Card title cannot be empty." });

        var (error, descriptions) = await GenerateAsync(
            member!,
            AiFeature.ItemDescription,
            token => neonAi.GenerateDescriptionsAsync(
                trimmedPrompt, trimmedCardTitle, locale, NonBlank(request.Exclude), token),
            "Failed to generate descriptions.",
            ct);
        if (error is not null)
            return error;

        return Ok(new GenerateDescriptionResponse { Descriptions = [.. descriptions] });
    }

    /// <summary>
    /// Generate category suggestions, each with a colour from the palette, for the given workspace. Does not
    /// persist. Names the workspace already has are left out, so accepting a suggestion does not hit a duplicate.
    /// POST for the same reason as <see cref="GenerateNames"/>.
    /// </summary>
    [HttpPost("categories")]
    [EnableRateLimiting(RateLimitPolicy)]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType(StatusCodes.Status502BadGateway)]
    public async Task<ActionResult<GenerateCategoriesResponse>> GenerateCategories(
        [FromQuery] Guid workspaceId,
        [FromBody] GenerateCategoriesRequest request,
        [FromServices] ICallNeonAi neonAi,
        CancellationToken ct = default)
    {
        var (accessError, member) = await VerifyAiFeatureAccess(workspaceId, WorkspaceCapability.ManageCategories, ct);
        if (accessError is not null)
            return accessError;

        if (CurrentUserId is not Guid userId)
            return Unauthorized();

        var userPrefs = await _userQuery.GetUserPreferencesAsync(userId, ct);
        var locale = userPrefs.Locale;

        var trimmedPrompt = request.Prompt.Trim();
        if (trimmedPrompt.Length == 0)
            return BadRequest(new { error = "Prompt cannot be empty." });

        var existing = (await _categoryQuery.GetCategoriesAsync(workspaceId, ct)).ToList();

        var palette = (await _colorQuery.GetColorsAsync(ct)).ToList();

        var (error, categories) = await GenerateAsync(
            member!,
            AiFeature.Category,
            token => neonAi.GenerateCategoriesAsync(trimmedPrompt, palette, locale, NonBlank(request.Exclude), token),
            "Failed to generate categories.",
            ct);
        if (error is not null)
            return error;

        // The existing names stay here: they are workspace content the user did not put in the prompt.
        var existingNames = existing.Select(c => c.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        return Ok(new GenerateCategoriesResponse
        {
            Categories =
            [
                .. categories
                    .Where(c => !existingNames.Contains(c.Name))
                    .Select(c => new GeneratedCategoryDto { Name = c.Name, ColorTagId = c.ColorTagId })
            ],
        });
    }

    /// <summary>
    /// Draft whole items for a board from a short prompt and the workspace context the owner allows (board names,
    /// category names, the board's newest item names; see <see cref="WorkspacePreferences"/>). Does not persist:
    /// an accepted draft is created through the item endpoint like any other item. Each draft's category comes
    /// back as the id of one of the workspace's categories, or null. POST for the same reason as
    /// <see cref="GenerateNames"/>.
    /// </summary>
    [HttpPost("items")]
    [EnableRateLimiting(RateLimitPolicy)]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType(StatusCodes.Status502BadGateway)]
    public async Task<ActionResult<GenerateItemsResponse>> GenerateItems(
        [FromQuery] Guid workspaceId,
        [FromBody] GenerateItemsRequest request,
        [FromServices] ICallNeonAi neonAi,
        CancellationToken ct = default)
    {
        var (accessError, member) = await VerifyAiFeatureAccess(workspaceId, WorkspaceCapability.EditItems, ct);
        if (accessError is not null)
            return accessError;

        if (CurrentUserId is not Guid userId)
            return Unauthorized();

        var userPrefs = await _userQuery.GetUserPreferencesAsync(userId, ct);
        var locale = userPrefs.Locale;

        var trimmedPrompt = request.Prompt.Trim();
        if (trimmedPrompt.Length == 0)
            return BadRequest(new { error = "Prompt cannot be empty." });

        // The board, and so its name, comes from the workspace, never from the client.
        var boards = (await _boardQuery.GetBoardDetailsAsync(workspaceId, ct)).ToList();
        var board = boards.FirstOrDefault(b => b.Id == request.BoardId);
        if (board is null)
            return NotFound(new { error = "Board not found." });

        var preferences = (await _workspaceQuery.GetWorkspaceSettingsAsync(workspaceId, ct)).Preferences;
        var categories = (await _categoryQuery.GetCategoriesAsync(workspaceId, ct)).ToList();
        var context = new AiWorkspaceContext(
            await _workspaceQuery.GetWorkspaceNameAsync(workspaceId, ct) ?? string.Empty,
            board.Name,
            preferences.AiContextExcludeBoards
                ? []
                : [.. boards.Where(b => b.Id != board.Id).Select(b => b.Name)],
            preferences.AiContextExcludeCategories ? [] : [.. categories.Select(c => c.Name)],
            preferences.AiContextIncludeRecentItems
                ? await _boardQuery.GetRecentItemNamesAsync(workspaceId, board.Id, RecentItemsInContext, ct)
                : []);

        var (error, drafts) = await GenerateAsync(
            member!,
            AiFeature.ItemDraft,
            token => neonAi.GenerateItemsAsync(trimmedPrompt, context, locale, NonBlank(request.Exclude), token),
            "Failed to draft items.",
            ct);
        if (error is not null)
            return error;

        // The model only ever sees category names; ids are matched back here.
        var categoryIdByName = new Dictionary<string, Guid>(StringComparer.OrdinalIgnoreCase);
        foreach (var category in categories)
            categoryIdByName.TryAdd(category.Name, category.Id);

        return Ok(new GenerateItemsResponse
        {
            Items =
            [
                .. drafts.Select(d => new GeneratedItemDto
                {
                    Name = d.Name,
                    Description = d.Description,
                    CategoryId = d.Category is not null && categoryIdByName.TryGetValue(d.Category, out var id)
                        ? id
                        : null,
                })
            ],
        });
    }

    /// <summary>
    /// This month's AI token usage: the caller's own pool with a breakdown by member, and the other owners'
    /// pools the caller used as a collaborator.
    /// </summary>
    [HttpGet("usage")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<AiUsageSummaryDto>> GetUsage(CancellationToken ct = default)
    {
        if (CurrentUserId is not Guid userId)
            return Unauthorized();

        return Ok(await _quota.GetSummaryAsync(userId, ct));
    }

    /// <summary>
    /// This month's AI token usage in one workspace. The owner and admins see each member's tokens; anyone else sees
    /// their own and one combined total for everyone else. POST so the workspace id travels in the body and stays
    /// out of URLs (and so out of error reports and proxy logs). Reads only.
    /// </summary>
    [HttpPost("usage/workspace")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<AiWorkspaceUsageDto>> GetWorkspaceUsage(
        [FromBody] WorkspaceAiUsageRequest request,
        CancellationToken ct = default)
    {
        var auth = await AuthorizeAsync(request.WorkspaceId, WorkspaceCapability.View, ct);
        if (!auth.Succeeded)
            return Reject(auth);

        return Ok(await _quota.GetWorkspaceSummaryAsync(auth.Member, ct));
    }

    /// <summary>
    /// Whether the caller can use AI in the workspace now, and how many tokens they have left there. The UI checks it
    /// before calling AI; every AI call checks the quota again. Reads only. POST for the same reason as usage.
    /// </summary>
    [HttpPost("allowance")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<AiAllowanceDto>> GetAllowance(
        [FromBody] WorkspaceAiUsageRequest request,
        CancellationToken ct = default)
    {
        var auth = await AuthorizeAsync(request.WorkspaceId, WorkspaceCapability.View, ct);
        if (!auth.Succeeded)
            return Reject(auth);

        return Ok(await _quota.GetAllowanceAsync(auth.Member, ct));
    }

    /// <summary>
    /// Sets a member's monthly AI token limit in a shared workspace: one of <see cref="AiLimitPresets.Values"/>, or
    /// null for Unlimited. The owner may limit anyone but themselves; admins only members below admin.
    /// </summary>
    [HttpPut("limit")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<AiLimitDto>> SetLimit(
        [FromBody] SetAiLimitRequest request,
        CancellationToken ct = default)
    {
        var auth = await AuthorizeAsync(request.WorkspaceId, WorkspaceCapability.ManageAiLimits, ct);
        if (!auth.Succeeded)
            return Reject(auth);
        var member = auth.Member;

        if (!member.IsShared)
            return BadRequest(new { error = "AI limits can only be set in a shared workspace." });

        if (!AiLimitPresets.IsValid(request.MonthlyTokenLimit))
            return BadRequest(new { error = "That AI limit is not one of the choices." });

        var result = await _quota.SetLimitAsync(member, request.UserId, request.MonthlyTokenLimit, ct);
        if (result == AiLimitResult.Saved)
            await NotifyAiUsageChangedAsync(member.WorkspaceId);

        return result switch
        {
            AiLimitResult.MemberNotFound => NotFound(new { error = "Workspace access not found." }),
            AiLimitResult.NotAllowed => StatusCode(StatusCodes.Status403Forbidden, new
            {
                error = "Only the workspace owner can set an admin's AI limit, and nobody limits the owner.",
            }),
            AiLimitResult.AccessChanged => Conflict(new
            {
                error = "This member's access changed. Reload and try again.",
            }),
            _ => Ok(new AiLimitDto { UserId = request.UserId, MonthlyTokenLimit = request.MonthlyTokenLimit }),
        };
    }

    /// <summary>
    /// Tells the workspace's other open clients to refetch the AI usage page and what each person has left, so a
    /// collaborator sees a new limit, or the tokens someone just used, without reloading. Carries only the workspace
    /// id. Skips the tab that made the change, which refreshes itself.
    /// </summary>
    private Task NotifyAiUsageChangedAsync(Guid workspaceId) =>
        _realtime.NotifyAsync(workspaceId, WorkspaceRealtimeTopic.AiUsage, SignalRConnectionIdToExclude);

    /// <summary>
    /// Checks the quota, makes the call and charges it. Failed calls are charged for whatever the gateway reports
    /// they used. A client that disconnects mid-call is not charged: the gateway's usage is never seen.
    /// </summary>
    private async Task<(ActionResult? Error, IReadOnlyList<T> Suggestions)> GenerateAsync<T>(
        WorkspaceMember member,
        AiFeature feature,
        Func<CancellationToken, Task<AiSuggestions<T>>> generate,
        string failureMessage,
        CancellationToken ct)
    {
        var quota = await _quota.CheckAsync(member, ct);
        if (!quota.Allowed)
            return (QuotaExceeded(quota), []);

        try
        {
            var result = await generate(ct);
            // CancellationToken.None: the tokens are spent, so record them even if the client has gone.
            await _quota.RecordAsync(member, result.Usage, CancellationToken.None);
            await NotifyAiUsageChangedAsync(member.WorkspaceId);
            return (null, result.Items);
        }
        catch (NeonAiException ex)
        {
            // The reason is one of the service's fixed messages (missing setting, gateway status, unusable reply),
            // never the prompt, so it is safe to log. Without it a misconfigured host shows only a bare 502. No user or
            // workspace id: the reasons are about the host and the gateway, not about who called.
            _logger.LogWarning("AI {Feature} call failed: {Reason}", feature, ex.Message);
            await _quota.RecordAsync(member, ex.Usage, CancellationToken.None);
            await NotifyAiUsageChangedAsync(member.WorkspaceId);
            return (StatusCode(StatusCodes.Status502BadGateway, new { error = failureMessage }), []);
        }
    }

    /// <summary>The excluded suggestions minus nulls and blanks, which JSON lets a client send.</summary>
    private static List<string> NonBlank(List<string?>? exclude) =>
        exclude?.OfType<string>().Where(s => !string.IsNullOrWhiteSpace(s)).ToList() ?? [];

    private ObjectResult QuotaExceeded(AiQuotaCheck quota) =>
        quota.Denial == AiQuotaDenial.MemberCapReached
            ? StatusCode(StatusCodes.Status429TooManyRequests, new
            {
                error = "You have used the AI tokens the workspace owner gave you this month.",
                code = AiQuotaCheck.MemberCapReachedCode,
            })
            : StatusCode(StatusCodes.Status429TooManyRequests, new
            {
                error = "The workspace owner's AI tokens for this month are used up.",
                code = AiQuotaCheck.PoolExhaustedCode,
            });

    /// <summary>
    /// Returns an error result when the caller may not use AI here, or the caller's membership when they may. AI must be
    /// on for the instance, allowed for the caller, whoever owns the workspace, and on in the workspace.
    /// Runs before the quota check, so a refused call is never charged.
    /// </summary>
    private async Task<(ActionResult? Error, WorkspaceMember? Member)> VerifyAiFeatureAccess(
        Guid workspaceId,
        WorkspaceCapability capability,
        CancellationToken ct)
    {
        var auth = await AuthorizeAsync(workspaceId, capability, ct);
        if (!auth.Succeeded)
            return (Reject(auth), null);

        if (!await _instance.IsAiEnabledAsync(ct))
            return (Forbidden("AI is turned off on this Kunbord.", AiInstanceDisabledCode), null);

        var caller = await _instance.FindMemberAsync(auth.Member.UserId, ct);
        if (caller is null || !caller.CanUseAi)
            return (Forbidden("You do not have permission to use AI on this Kunbord.", AiNotPermittedCode), null);

        var settings = await _workspaceQuery.GetWorkspaceSettingsAsync(workspaceId, ct);
        if (!settings.Preferences.IsAiTextSuggestionsEnabled)
            return (Forbidden("AI text suggestions are turned off for this workspace.", AiDisabledCode), null);

        return (null, auth.Member);
    }
}

public class WorkspaceAiUsageRequest
{
    [Required]
    public Guid WorkspaceId { get; set; }
}

public class SetAiLimitRequest
{
    [Required]
    public Guid WorkspaceId { get; set; }

    [Required]
    public Guid UserId { get; set; }

    /// <summary>Tokens per month, one of <see cref="AiLimitPresets.Values"/>; null for Unlimited.</summary>
    public long? MonthlyTokenLimit { get; set; }
}

public sealed class AiLimitDto
{
    public Guid UserId { get; init; }
    public long? MonthlyTokenLimit { get; init; }
}

public class GenerateNamesRequest
{
    [Required]
    [MaxLength(50)]
    public string Prompt { get; set; } = string.Empty;

    /// <summary>Names the caller has already been shown, so asking again gives new ones.</summary>
    [MaxLength(AiEndpoints.MaxExcludedSuggestions)]
    public List<string?>? Exclude { get; set; }
}

public class GenerateDescriptionRequest
{
    [Required]
    [MaxLength(50)]
    public string Prompt { get; set; } = string.Empty;

    [Required]
    [MaxLength(40)]
    public string CardTitle { get; set; } = string.Empty;

    /// <summary>Descriptions the caller has already been shown, so asking again gives a new one.</summary>
    [MaxLength(AiEndpoints.MaxExcludedSuggestions)]
    public List<string?>? Exclude { get; set; }
}

public class GenerateCategoriesRequest
{
    [Required]
    [MaxLength(50)]
    public string Prompt { get; set; } = string.Empty;

    /// <summary>Category names the caller has already been shown, so asking again gives new ones.</summary>
    [MaxLength(AiEndpoints.MaxExcludedSuggestions)]
    public List<string?>? Exclude { get; set; }
}

public class GenerateItemsRequest
{
    [Required]
    [MaxLength(50)]
    public string Prompt { get; set; } = string.Empty;

    [Required]
    public Guid BoardId { get; set; }

    /// <summary>Names of drafts the caller has already been shown, so asking again gives new ones.</summary>
    [MaxLength(AiEndpoints.MaxExcludedSuggestions)]
    public List<string?>? Exclude { get; set; }
}

public class GenerateNamesResponse
{
    public List<string> Names { get; set; } = [];
}

public class GenerateDescriptionResponse
{
    public List<string> Descriptions { get; set; } = [];
}

public class GenerateCategoriesResponse
{
    public List<GeneratedCategoryDto> Categories { get; set; } = [];
}

/// <summary>An AI item draft. Not saved until accepted, which creates it through the item endpoint.</summary>
public class GeneratedItemDto
{
    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public Guid? CategoryId { get; set; }
}

public class GenerateItemsResponse
{
    public List<GeneratedItemDto> Items { get; set; } = [];
}
