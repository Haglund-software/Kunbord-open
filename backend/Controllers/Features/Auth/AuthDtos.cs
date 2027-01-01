using System.ComponentModel.DataAnnotations;
using backend.Authorization;
using backend.Models;
using backend.Startup;

namespace backend.Features;

/// <summary>What the sign-in and sign-up pages need to know before anyone is signed in.</summary>
/// <param name="NeedsOwner">No account holds the Owner role yet: the next sign-up creates it, whatever the mode.</param>
/// <param name="EmailEnabled">Email can be sent, so "forgot password" works.</param>
/// <param name="Version">The release this backend is, such as <c>0.0.3</c>, or <c>dev</c> outside a release. An open
/// tab compares it with its own to see that Kunbord was updated.</param>
public sealed record AuthConfigDto(
    RegistrationMode Registration,
    bool NeedsOwner,
    bool EmailEnabled,
    bool EmailConfirmationRequired,
    int MinPasswordLength,
    string Version);

/// <summary>The caller's sign-in state. Always returned with 200, signed in or not.</summary>
/// <param name="MaskedEmail">The address as <see cref="EmailMask"/> shows it. The whole one is only sent by
/// <c>reveal-email</c>.</param>
/// <param name="Role">The instance role (<see cref="InstanceRoles"/>); null when signed out.</param>
/// <param name="AiEnabled">AI is on for the whole instance. False when signed out, whatever the setting is.</param>
/// <param name="CanUseAi">The account may use AI while <paramref name="AiEnabled"/>, where a workspace has it on.</param>
/// <param name="CanCreateWorkspaces">The account may create workspaces.</param>
public sealed record SessionDto(
    bool SignedIn,
    Guid? UserId = null,
    string? MaskedEmail = null,
    bool EmailConfirmed = false,
    string? Role = null,
    bool AiEnabled = false,
    bool CanUseAi = false,
    bool CanCreateWorkspaces = false)
{
    public static readonly SessionDto SignedOut = new(SignedIn: false);
}

/// <param name="EmailConfirmationRequired">True when the account cannot sign in until its email is confirmed; the
/// caller is then not signed in yet.</param>
public sealed record RegisterResponse(Guid UserId, string Role, bool EmailConfirmationRequired);

public sealed record RevealedEmailDto(string Email);

/// <param name="ConfirmationSent">True when the change waits for the link sent to the new address; false when it is
/// already done (no email is configured).</param>
public sealed record ChangeEmailResponse(bool ConfirmationSent);

public class RegisterRequest
{
    [Required]
    [EmailAddress]
    [BareEmailAddress]
    [MaxLength(BareEmailAddressAttribute.MaxLength)]
    public string Email { get; set; } = string.Empty;

    [Required]
    [MaxLength(AuthSetup.MaxPasswordLength)]
    public string Password { get; set; } = string.Empty;

    /// <summary>The name other people see (<see cref="User.DisplayName"/>). Must not be taken.</summary>
    [Required]
    [MaxLength(User.MaxDisplayNameLength)]
    public string Username { get; set; } = string.Empty;

    /// <summary>The workspace invite link's id and token, needed while sign-up is invite-only.</summary>
    public Guid? InviteId { get; set; }

    [MaxLength(InviteToken.MaxLength)]
    public string? InviteHash { get; set; }

    /// <summary>The language of the confirmation email.</summary>
    public WorkspaceLocale Language { get; set; } = WorkspaceLocale.En;
}

public class LoginRequest
{
    [Required]
    [MaxLength(256)]
    public string Email { get; set; } = string.Empty;

    [Required]
    [MaxLength(AuthSetup.MaxPasswordLength)]
    public string Password { get; set; } = string.Empty;
}

/// <summary>For "forgot password" and "send the confirmation again".</summary>
public class EmailLinkRequest
{
    [Required]
    [MaxLength(256)]
    public string Email { get; set; } = string.Empty;

    public WorkspaceLocale Language { get; set; } = WorkspaceLocale.En;
}

/// <summary>For sending the signed-in account's own confirmation again: the caller only knows the masked address.</summary>
public class OwnConfirmationRequest
{
    public WorkspaceLocale Language { get; set; } = WorkspaceLocale.En;
}

/// <summary>The <c>userId</c> and <c>code</c> from an email link.</summary>
public class EmailTokenRequest
{
    public Guid UserId { get; set; }

    [Required]
    [MaxLength(2048)]
    public string Code { get; set; } = string.Empty;
}

public class ResetPasswordRequest : EmailTokenRequest
{
    [Required]
    [MaxLength(AuthSetup.MaxPasswordLength)]
    public string NewPassword { get; set; } = string.Empty;
}

public class ChangePasswordRequest
{
    [Required]
    [MaxLength(AuthSetup.MaxPasswordLength)]
    public string CurrentPassword { get; set; } = string.Empty;

    [Required]
    [MaxLength(AuthSetup.MaxPasswordLength)]
    public string NewPassword { get; set; } = string.Empty;
}

public class ChangeEmailRequest
{
    [Required]
    [EmailAddress]
    [BareEmailAddress]
    [MaxLength(BareEmailAddressAttribute.MaxLength)]
    public string NewEmail { get; set; } = string.Empty;

    [Required]
    [MaxLength(AuthSetup.MaxPasswordLength)]
    public string Password { get; set; } = string.Empty;

    /// <summary>The language of the confirmation email.</summary>
    public WorkspaceLocale Language { get; set; } = WorkspaceLocale.En;
}
