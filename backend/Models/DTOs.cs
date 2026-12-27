using System.Text.Json.Serialization;

namespace backend.Models;

public class BoardDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public Guid? PreviousBoard { get; set; }
    public ColorDto? BoardColor { get; set; }
    public List<ItemDto> Items { get; set; } = [];
}

public class ItemDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public ItemPriority Priority { get; set; }
    public Guid? PreviousItem { get; set; }
    public Guid BoardId { get; set; }
    public Guid? CategoryId { get; set; }
    public Guid? AssigneeUserId { get; set; }

    /// <summary>Assigned to someone no longer in the workspace; <see cref="AssigneeUserId"/> is then null.</summary>
    public bool AssigneeIsFormer { get; set; }
}

public class ArchivedItemDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public ItemPriority Priority { get; set; }
    public Guid? CategoryId { get; set; }
    public Guid? AssigneeUserId { get; set; }

    /// <summary>Assigned to someone no longer in the workspace; <see cref="AssigneeUserId"/> is then null.</summary>
    public bool AssigneeIsFormer { get; set; }

    public string? SourceBoardName { get; set; }
    public Guid? ArchivedByUserId { get; set; }

    /// <summary>Archived by someone no longer in the workspace; <see cref="ArchivedByUserId"/> is then null.</summary>
    public bool ArchivedByIsFormer { get; set; }

    public DateTime ArchivedAt { get; set; }
}




public class BoardSummaryDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public Guid? PreviousBoard { get; set; }
    public ColorDto? BoardColor { get; set; }
    public int ItemCount { get; set; }
}

public class UserPreferencesDto
{
    [JsonConverter(typeof(JsonStringEnumConverter))]
    public WorkspaceLocale Locale { get; set; } = WorkspaceLocale.En;

    public AppTheme Theme { get; set; } = AppTheme.System;

    public bool AnimationsEnabled { get; set; } = true;

    public bool ShowItemCount { get; set; } = true;

    public bool ShowBoardDescriptions { get; set; } = true;

    public bool StripedBoards { get; set; } = true;

    public bool EnableBoardTableView { get; set; } = false;

    public static UserPreferencesDto FromEntity(UserPreferences entity) => new()
    {
        Locale = entity.Locale,
        Theme = entity.Theme,
        AnimationsEnabled = entity.AnimationsEnabled,
        ShowItemCount = entity.ShowItemCount,
        ShowBoardDescriptions = entity.ShowBoardDescriptions,
        StripedBoards = entity.StripedBoards,
        EnableBoardTableView = entity.EnableBoardTableView,
    };
}

/// <summary>The caller's own view of one workspace's boards (see <see cref="UserWorkspaceSettings"/>).</summary>
public sealed record UserWorkspaceSettingsDto(
    bool ShowItemCount,
    bool ShowBoardDescriptions,
    bool StripedBoards,
    bool ShowBoardTableSwitch)
{
    public static UserWorkspaceSettingsDto FromEntity(UserWorkspaceSettings entity) => new(
        entity.ShowItemCount,
        entity.ShowBoardDescriptions,
        entity.StripedBoards,
        entity.ShowBoardTableSwitch);
}

public class UserInfoDto
{
    public Guid Id { get; set; }
    public required string Username { get; set; }
    public ColorDto? AvatarColor { get; set; }
}

/// <summary>An account in the list of every account on this Kunbord.</summary>
public class UserListEntryDto : UserInfoDto
{
    /// <summary>The instance role, <c>Owner</c> or <c>Member</c> (see <see cref="backend.Authorization.InstanceRoles"/>).</summary>
    public required string Role { get; set; }
}

public class WorkspaceAccessDto : UserInfoDto
{
    public Guid UserId { get; set; }
    public Guid WorkspaceId { get; set; }

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public WorkspacePermission Permission { get; set; }
}

public class WorkspaceSettingsDto
{
    public Guid Id { get; set; }
    public WorkspacePreferences Preferences { get; set; } = new();
    public bool CompletedOnboarding { get; set; } = false;
    public short LogRetentionDays { get; set; }

    public static WorkspaceSettingsDto FromEntity(WorkspaceSettings settings) => new()
    {
        Id = settings.Id,
        CompletedOnboarding = settings.CompletedOnboarding,
        Preferences = settings.Preferences,
        LogRetentionDays = settings.LogRetentionDays,
    };
}

public class WorkspaceInviteDto
{
    public Guid Id { get; set; }

    /// <summary>
    /// Who created the invite. Null once they are no longer a member, so a former collaborator's id is never
    /// sent; the client shows "Former collaborator".
    /// </summary>
    public Guid? OwnerId { get; set; }
    public Guid WorkspaceId { get; set; }

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public WorkspacePermission DefaultPermission { get; set; }

    public DateTime Expiration { get; set; }
    public DateTime? RedeemedAt { get; set; }
}

public class WorkspaceDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public WorkspacePermission Access { get; set; } = WorkspacePermission.Read;

    public int NumberOfMembers { get; set; } = 0;

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public WorkspacePublicity Publicity { get; set; } = WorkspacePublicity.Private;
    public int BoardCount { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

public class ColorDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string HexCode { get; set; } = string.Empty;

    public static ColorDto FromEntity(Color color) => new()
    {
        Id = color.Id,
        Name = color.Name,
        HexCode = color.HexCode,
    };
}

public class CategoryDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public Guid? ColorTagId { get; set; }
    public int ItemCount { get; set; }

}

/// <summary>An AI category suggestion (see <c>AiEndpoints.GenerateCategories</c>). Not saved until accepted.</summary>
public class GeneratedCategoryDto
{
    public string Name { get; set; } = string.Empty;
    public Guid? ColorTagId { get; set; }
}

