using backend.Authorization;
using backend.Controllers;
using backend.Data;
using backend.Models;
using backend.Services;
using backend.Startup;
using backend.Util;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace backend.Features;

/// <summary>
/// Accounts: sign-up, sign-in with the HttpOnly session cookie, email confirmation, password reset and changes.
/// A 401 from anywhere in the API always means "not signed in"; a wrong password here is a 400 with a code.
/// Emails are sent in the background, so no answer waits on the mail server: those with a link from
/// <see cref="EmailOutbox"/>, and those about a change from <see cref="PendingEmails"/>.
/// </summary>
[ApiController]
[Route("api/auth")]
public class AuthEndpoints(
    UserManager<User> users,
    SignInManager<User> signIn,
    DataContext context,
    EmailOutbox outbox,
    PendingEmails pendingEmails,
    AuthEmails emails,
    IOptions<AuthOptions> authOptions,
    IOptions<IdentityOptions> identityOptions,
    ICryptoService crypto,
    UserQuery userQuery,
    IInstanceAuthorizer instance,
    IConfiguration configuration,
    ILogger<AuthEndpoints> logger) : KunbordController
{
    public const string SignInRateLimitPolicy = "auth-sign-in";
    public const string EmailRateLimitPolicy = "auth-email";

    /// <summary>Where a requested email change waits for its confirmation (in AspNetUserTokens).</summary>
    private const string PendingEmailProvider = "Kunbord";
    private const string PendingEmailName = "PendingEmail";

    /// <summary>The Postgres advisory lock <see cref="LockAccountsAsync"/> takes.</summary>
    private const long AccountsLockKey = 0x4B_756E_626F_7264;

    /// <summary>Checked against when the email has no account, so a wrong email takes as long as a wrong password.</summary>
    private static readonly Lazy<string> UnknownUserHash =
        new(() => new PasswordHasher<User>().HashPassword(new User(), Guid.NewGuid().ToString()));

    private enum PasswordCheck { Right, Wrong, LockedOut }

    [HttpGet("config")]
    [AllowAnonymous]
    public async Task<ActionResult<AuthConfigDto>> GetConfig(CancellationToken ct = default) =>
        Ok(new AuthConfigDto(
            authOptions.Value.Registration,
            NeedsOwner: !await HasOwnerAsync(ct),
            EmailEnabled: outbox.IsEnabled,
            EmailConfirmationRequired: identityOptions.Value.SignIn.RequireConfirmedEmail,
            MinPasswordLength: AuthSetup.MinPasswordLength,
            // Set in the image when it is built (Dockerfile).
            Version: configuration["KUNBORD_VERSION"] is { Length: > 0 } version ? version : "dev"));

    [HttpGet("session")]
    [AllowAnonymous]
    public async Task<ActionResult<SessionDto>> GetSession(CancellationToken ct = default)
    {
        var user = await CurrentAccountAsync();
        return Ok(user is null ? SessionDto.SignedOut : await SessionOfAsync(user, ct));
    }

    /// <summary>
    /// Creates an account with its username. The first one becomes the Owner; later ones are Members and follow
    /// <see cref="AuthOptions.Registration"/>. Signs in at once unless the email must be confirmed first.
    /// </summary>
    [HttpPost("register")]
    [AllowAnonymous]
    [EnableRateLimiting(SignInRateLimitPolicy)]
    [ProducesResponseType(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    public async Task<ActionResult<RegisterResponse>> Register([FromBody] RegisterRequest request, CancellationToken ct = default)
    {
        var username = request.Username.Trim();
        if (username.Length == 0)
            return BadRequest(new { error = "Username is required.", code = "invalid_username" });

        var email = request.Email.Trim();
        var user = new User();
        UserProfileCrypto.InitializeProfile(user, username, email, crypto);
        string role;

        await using (var transaction = await context.Database.BeginTransactionAsync(ct))
        {
            await LockAccountsAsync(ct);

            var hasOwner = await HasOwnerAsync(ct);
            if (hasOwner)
            {
                var refusal = await RefuseRegistrationAsync(request, ct);
                if (refusal is not null)
                    return refusal;
            }

            IdentityResult created;
            try
            {
                created = await users.CreateAsync(user, request.Password);
            }
            catch (DbUpdateException ex)
                when (PostgresConcurrency.IsUniqueViolationOnColumn(ex, nameof(Models.User.DisplayNameHash)))
            {
                return UsernameTaken();
            }

            if (!created.Succeeded)
                return IdentityErrors(created, "registration_failed");

            role = hasOwner ? InstanceRoles.Member : InstanceRoles.Owner;
            var added = await users.AddToRoleAsync(user, role);
            if (!added.Succeeded)
                throw new InvalidOperationException($"Could not give the new account the {role} role: {Describe(added)}");

            // Never cancel a commit: the client going away must not leave its outcome unknown.
            await transaction.CommitAsync(CancellationToken.None);
        }

        // The account exists from here on, so a client that disconnects must not leave it out of the cached list.
        await userQuery.InvalidateAllUsersAsync(CancellationToken.None);

        await QueueConfirmationAsync(user, email, request.Language);

        var confirmationRequired = identityOptions.Value.SignIn.RequireConfirmedEmail;
        if (!confirmationRequired)
            await signIn.SignInAsync(user, isPersistent: true);

        return StatusCode(StatusCodes.Status201Created, new RegisterResponse(user.Id, role, confirmationRequired));
    }

    /// <summary>
    /// Signs in with email and password. Five wrong passwords in a row lock the account for a few minutes.
    /// </summary>
    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting(SignInRateLimitPolicy)]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    public async Task<ActionResult<SessionDto>> Login([FromBody] LoginRequest request)
    {
        var user = await users.FindByEmailAsync(request.Email.Trim());
        if (user is null)
        {
            users.PasswordHasher.VerifyHashedPassword(new User(), UnknownUserHash.Value, request.Password);
            return InvalidCredentials();
        }

        var refused = await RefuseWrongPasswordAsync(user, request.Password, InvalidCredentials());
        if (refused is not null)
            return refused;

        // Checked only after the right password, so it does not tell strangers which accounts are unconfirmed.
        if (!await signIn.CanSignInAsync(user))
            return Forbidden("Confirm your email address first. We sent you a link.", "email_not_confirmed");

        await signIn.SignInAsync(user, isPersistent: true);
        // Not cancellable: the sign-in is done.
        return Ok(await SessionOfAsync(user, CancellationToken.None));
    }

    /// <summary>Signs this browser out. Anonymous, so it also clears a cookie that no longer works.</summary>
    [HttpPost("logout")]
    [AllowAnonymous]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Logout()
    {
        await signIn.SignOutAsync();
        return NoContent();
    }

    [HttpPost("confirm-email")]
    [AllowAnonymous]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> ConfirmEmail([FromBody] EmailTokenRequest request)
    {
        if (await ReadLinkAsync(request) is not (User user, string token))
            return InvalidLink();

        var result = await users.ConfirmEmailAsync(user, token);
        return result.Succeeded ? NoContent() : InvalidLink();
    }

    /// <summary>Sends the confirmation link again. Always 204, so it does not tell whether the email has an account.</summary>
    [HttpPost("resend-confirmation")]
    [AllowAnonymous]
    [EnableRateLimiting(EmailRateLimitPolicy)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    public async Task<IActionResult> ResendConfirmation([FromBody] EmailLinkRequest request)
    {
        var user = await users.FindByEmailAsync(request.Email.Trim());
        if (user is not null && !user.EmailConfirmed && await users.GetEmailAsync(user) is string email)
            await QueueConfirmationAsync(user, email, request.Language);

        return NoContent();
    }

    /// <summary>
    /// Sends the signed-in account's confirmation link again. Takes no address, because the session only shows it masked.
    /// </summary>
    [HttpPost("resend-own-confirmation")]
    [EnableRateLimiting(EmailRateLimitPolicy)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    public async Task<IActionResult> ResendOwnConfirmation([FromBody] OwnConfirmationRequest request)
    {
        var user = await CurrentAccountAsync();
        if (user is null)
            return Unauthorized();

        if (!user.EmailConfirmed && await users.GetEmailAsync(user) is string email)
            await QueueConfirmationAsync(user, email, request.Language);

        return NoContent();
    }

    /// <summary>
    /// The signed-in account's whole email address, for the "show" button in the settings. A POST, so that it is never
    /// cached and needs the header every write does.
    /// </summary>
    [HttpPost("reveal-email")]
    [EnableRateLimiting(SignInRateLimitPolicy)]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    public async Task<ActionResult<RevealedEmailDto>> RevealEmail()
    {
        var user = await CurrentAccountAsync();
        return user is not null && await users.GetEmailAsync(user) is string email
            ? Ok(new RevealedEmailDto(email))
            : Unauthorized();
    }

    /// <summary>Emails a password reset link. Always 204, so it does not tell whether the email has an account.</summary>
    [HttpPost("forgot-password")]
    [AllowAnonymous]
    [EnableRateLimiting(EmailRateLimitPolicy)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    public async Task<IActionResult> ForgotPassword([FromBody] EmailLinkRequest request)
    {
        var user = await users.FindByEmailAsync(request.Email.Trim());
        if (user is not null && await EmailableAddressAsync(user) is string email)
        {
            var token = await users.GeneratePasswordResetTokenAsync(user);
            outbox.Enqueue(emails.ResetPassword(email, user.Id, token, request.Language));
        }

        return NoContent();
    }

    /// <summary>
    /// Sets a new password from a reset link, and tells the account's address. Signs out every device and lifts a lockout.
    /// </summary>
    [HttpPost("reset-password")]
    [AllowAnonymous]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordRequest request)
    {
        if (await ReadLinkAsync(request) is not (User user, string token))
            return InvalidLink();

        var notice = await WriteNoticeAsync(user, emails.PasswordChanged);
        var result = await ChangeAndTellAsync(user, notice, () => users.ResetPasswordAsync(user, token, request.NewPassword));
        if (HasError(result, nameof(IdentityErrorDescriber.InvalidToken)))
            return InvalidLink();
        if (!result.Succeeded)
            return IdentityErrors(result, "invalid_password");

        await users.ResetAccessFailedCountAsync(user);
        if (await users.GetLockoutEnabledAsync(user))
            await users.SetLockoutEndDateAsync(user, null);
        return NoContent();
    }

    /// <summary>
    /// Changes the password, and tells the account's address. Other devices are signed out within a minute; this one stays
    /// signed in.
    /// </summary>
    [HttpPost("change-password")]
    [EnableRateLimiting(SignInRateLimitPolicy)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest request)
    {
        var user = await CurrentAccountAsync();
        if (user is null)
            return Unauthorized();

        var refused = await RefuseWrongPasswordAsync(user, request.CurrentPassword, WrongPassword());
        if (refused is not null)
            return refused;

        var notice = await WriteNoticeAsync(user, emails.PasswordChanged);
        var result = await ChangeAndTellAsync(
            user, notice, () => users.ChangePasswordAsync(user, request.CurrentPassword, request.NewPassword));
        if (!result.Succeeded)
            return IdentityErrors(result, "invalid_password");

        await signIn.RefreshSignInAsync(user);
        return NoContent();
    }

    /// <summary>
    /// Changes the sign-in email. With email configured, the change waits for the link sent to the new address, and the
    /// address the account has now is told about it; without, it happens at once.
    /// </summary>
    [HttpPost("change-email")]
    [EnableRateLimiting(EmailRateLimitPolicy)]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    public async Task<ActionResult<ChangeEmailResponse>> ChangeEmail([FromBody] ChangeEmailRequest request, CancellationToken ct = default)
    {
        var user = await CurrentAccountAsync();
        if (user is null)
            return Unauthorized();

        var refused = await RefuseWrongPasswordAsync(user, request.Password, WrongPassword());
        if (refused is not null)
            return refused;

        var newEmail = request.NewEmail.Trim();
        if (users.NormalizeEmail(newEmail) == users.NormalizeEmail(await users.GetEmailAsync(user)))
            return BadRequest(new { error = "That is already your email address.", code = "email_unchanged" });
        if (await users.FindByEmailAsync(newEmail) is not null)
            return EmailTaken();

        if (outbox.IsEnabled)
        {
            // Asking again replaces the pending address, so only the latest link works.
            var notice = await WriteNoticeAsync(user, emails.EmailChangeRequested);
            var pending = await ChangeAndTellAsync(
                user, notice, () => users.SetAuthenticationTokenAsync(user, PendingEmailProvider, PendingEmailName, newEmail));
            if (!pending.Succeeded)
                return IdentityErrors(pending, "email_change_failed");

            var token = await users.GenerateChangeEmailTokenAsync(user, newEmail);
            outbox.Enqueue(emails.ConfirmEmailChange(newEmail, user.Id, token, request.Language));
            return Ok(new ChangeEmailResponse(ConfirmationSent: true));
        }

        var changed = await SetEmailAsync(user, newEmail, emailToken: null, notice: null, ct);
        if (changed.Failure is not null)
            return changed.Failure;

        await signIn.RefreshSignInAsync(changed.Value!);
        return Ok(new ChangeEmailResponse(ConfirmationSent: false));
    }

    /// <summary>Completes an email change from the link sent to the new address, and tells the old one.</summary>
    [HttpPost("confirm-email-change")]
    [AllowAnonymous]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> ConfirmEmailChange([FromBody] EmailTokenRequest request, CancellationToken ct = default)
    {
        if (await ReadLinkAsync(request) is not (User user, string token))
            return InvalidLink();

        var newEmail = await users.GetAuthenticationTokenAsync(user, PendingEmailProvider, PendingEmailName);
        if (newEmail is null)
            return InvalidLink();

        // To the address the account has until now.
        var notice = await WriteNoticeAsync(user, emails.EmailChanged);
        var changed = await SetEmailAsync(user, newEmail, token, notice, ct);
        if (changed.Failure is not null)
            return changed.Failure;

        // The change signs out every device; keep this one signed in if it is the account's.
        if (CurrentUserId == user.Id)
            await signIn.RefreshSignInAsync(changed.Value!);
        return NoContent();
    }

    /// <summary>
    /// Sets the email, clears the pending change, saves the <paramref name="notice"/> about it and lets notification emails
    /// go to the new address without a wait, in one Serializable transaction. With a token, it must be the change-email
    /// token for <paramref name="newEmail"/>, and the email then counts as confirmed.
    /// </summary>
    /// <returns>
    /// The account as saved, or the error to answer with. Use the returned account from then on, not
    /// <paramref name="user"/>: a retry reloads the account, so <paramref name="user"/> may hold the values of an
    /// attempt that was rolled back.
    /// </returns>
    private async Task<TxOutcome<User>> SetEmailAsync(
        User user, string newEmail, string? emailToken, EmailMessage? notice, CancellationToken ct)
    {
        var outcome = await SerializableTransaction.RunAsync(context, logger, "Change email", async () =>
        {
            // Released when the attempt commits or rolls back, so a retry takes it again.
            await LockAccountsAsync(ct);

            // Read again on every attempt: a rolled-back attempt leaves its new email and stamps on the object, and
            // the stamps would fail the concurrency check and the token.
            var account = await users.FindByIdAsync(user.Id.ToString());
            if (account is null)
                return TxOutcome<User>.Fail(InvalidLink()); // deleted in the meantime

            var result = emailToken is null
                ? await users.SetEmailAsync(account, newEmail)
                : await users.ChangeEmailAsync(account, newEmail, emailToken);
            if (result.Succeeded)
                result = await users.RemoveAuthenticationTokenAsync(account, PendingEmailProvider, PendingEmailName);

            if (HasError(result, nameof(IdentityErrorDescriber.InvalidToken)))
                return TxOutcome<User>.Fail(InvalidLink());
            if (HasError(result, nameof(IdentityErrorDescriber.DuplicateEmail)))
                return TxOutcome<User>.Fail(EmailTaken());
            if (!result.Succeeded)
                return TxOutcome<User>.Fail(IdentityErrors(result, "email_change_failed"));

            await SaveNoticeAsync(account, notice);
            // Notification emails that failed did so at the old address.
            await NotificationEmailJob.ForgetFailuresAsync(context, account.Id, ct);
            return TxOutcome<User>.Ok(account);
        }, ct);
        if (outcome?.Value is not null)
            pendingEmails.SendSoon();

        // Null: every attempt was aborted by a concurrent change.
        return outcome ?? TxOutcome<User>.Fail(Conflict(new
        {
            error = "The account was changed at the same time. Try again.",
            code = "try_again",
        }));
    }

    /// <summary>
    /// Holds a Postgres advisory lock until the transaction ends. Creating an account and changing an email take it,
    /// so two sign-ups cannot both become the Owner, and two accounts cannot claim one address at the same moment.
    /// </summary>
    private Task LockAccountsAsync(CancellationToken ct) =>
        context.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({AccountsLockKey})", ct);

    /// <summary>
    /// Checks the password and counts a wrong one toward the lockout. Unlike SignInManager's check, it does not look
    /// at whether the email is confirmed, so the answer is about the password alone.
    /// </summary>
    private async Task<PasswordCheck> CheckPasswordAsync(User user, string password)
    {
        if (await users.IsLockedOutAsync(user))
            return PasswordCheck.LockedOut;

        if (await users.CheckPasswordAsync(user, password))
        {
            await users.ResetAccessFailedCountAsync(user);
            return PasswordCheck.Right;
        }

        // Counting fails when another request changed the account first: reload it and count again.
        for (var attempt = 0; attempt < 5 && !await users.IsLockedOutAsync(user); attempt++)
        {
            var counted = await users.AccessFailedAsync(user);
            if (counted.Succeeded)
                break;
            await context.Entry(user).ReloadAsync();
        }

        return await users.IsLockedOutAsync(user) ? PasswordCheck.LockedOut : PasswordCheck.Wrong;
    }

    /// <summary>
    /// Null when the password is right; otherwise <paramref name="wrong"/>, or the lockout answer when the account is
    /// locked.
    /// </summary>
    private async Task<ActionResult?> RefuseWrongPasswordAsync(User user, string password, ActionResult wrong) =>
        await CheckPasswordAsync(user, password) switch
        {
            PasswordCheck.Right => null,
            PasswordCheck.LockedOut => LockedOut(),
            _ => wrong,
        };

    /// <summary>The account and the decoded token from an email link; null when either is missing or malformed.</summary>
    private async Task<(User User, string Token)?> ReadLinkAsync(EmailTokenRequest request)
    {
        var user = await users.FindByIdAsync(request.UserId.ToString());
        var token = AuthEmails.DecodeToken(request.Code);
        return user is null || token is null ? null : (user, token);
    }

    /// <summary>Queues the link that confirms <paramref name="email"/>. Does nothing when email is off.</summary>
    private async Task QueueConfirmationAsync(User user, string email, WorkspaceLocale language)
    {
        if (!outbox.IsEnabled)
            return;

        var token = await users.GenerateEmailConfirmationTokenAsync(user);
        outbox.Enqueue(emails.ConfirmEmail(email, user.Id, token, language));
    }

    /// <summary>
    /// The account's address, or null when it should get no email: email is off, or the address is unconfirmed while
    /// confirming is required, and so may not belong to the account's owner.
    /// </summary>
    private async Task<string?> EmailableAddressAsync(User user) =>
        outbox.IsEnabled && (user.EmailConfirmed || !identityOptions.Value.SignIn.RequireConfirmedEmail)
            ? await users.GetEmailAsync(user)
            : null;

    /// <summary>
    /// Writes the email that tells someone about a change to their account, in the language of their preferences. Call it
    /// before the change, because the address may be what changes, and save it with the change
    /// (<see cref="ChangeAndTellAsync"/>). Null when the account should get no email.
    /// </summary>
    private async Task<EmailMessage?> WriteNoticeAsync(User user, Func<string, Guid, WorkspaceLocale, EmailMessage> write)
    {
        if (await EmailableAddressAsync(user) is not string email)
            return null;

        var language = await context.UserPreferences
            .AsNoTracking()
            .Where(p => p.OwnerId == user.Id)
            .Select(p => (WorkspaceLocale?)p.Locale)
            .FirstOrDefaultAsync();
        return write(email, user.Id, language ?? WorkspaceLocale.En);
    }

    /// <summary>
    /// Makes a change to the account and saves the notice about it in one transaction: nobody can ask for the notice again,
    /// so the change must not be saved without it. A change that fails leaves neither.
    /// </summary>
    private async Task<IdentityResult> ChangeAndTellAsync(
        User user, EmailMessage? notice, Func<Task<IdentityResult>> change)
    {
        await using var transaction = await context.Database.BeginTransactionAsync();
        var result = await change();
        if (!result.Succeeded)
            return result;

        await SaveNoticeAsync(user, notice);
        await transaction.CommitAsync();
        pendingEmails.SendSoon();
        return result;
    }

    /// <summary>Call it inside the transaction of the change, and wake the delivery after the commit.</summary>
    private async Task SaveNoticeAsync(User user, EmailMessage? notice)
    {
        if (notice is null)
            return;

        pendingEmails.Add(context, user, notice);
        await context.SaveChangesAsync();
    }

    /// <summary>Null when sign-up is allowed for an instance that already has its Owner.</summary>
    private async Task<ActionResult?> RefuseRegistrationAsync(RegisterRequest request, CancellationToken ct) =>
        authOptions.Value.Registration switch
        {
            RegistrationMode.Open => null,
            RegistrationMode.Closed => Forbidden("Sign-up is closed on this Kunbord.", "registration_closed"),
            _ => await RefuseWithoutUsableInviteAsync(request, ct),
        };

    private async Task<ActionResult?> RefuseWithoutUsableInviteAsync(RegisterRequest request, CancellationToken ct)
    {
        if (request.InviteId is not Guid inviteId || string.IsNullOrWhiteSpace(request.InviteHash))
            return Forbidden("Sign-up needs an invite link.", "invite_required");

        return await IsUsableInviteAsync(inviteId, request.InviteHash.Trim(), ct)
            ? null
            : Forbidden("This invite link cannot be used any more.", "invite_invalid");
    }

    /// <summary>The same rules the join endpoint applies to a link; the link is used when the new account joins.</summary>
    private async Task<bool> IsUsableInviteAsync(Guid inviteId, string token, CancellationToken ct)
    {
        var invite = await context.WorkspaceInvites
            .AsNoTracking()
            .Where(i => i.Id == inviteId)
            .Select(i => new { i.Hash, i.RedeemedAt, i.Expiration, i.DefaultPermission, i.Workspace.Publicity })
            .FirstOrDefaultAsync(ct);

        return invite is not null
            && InviteToken.Matches(invite.Hash, token)
            && invite.RedeemedAt is null
            && invite.Expiration > DateTime.UtcNow
            && invite.DefaultPermission == WorkspacePermission.Read
            && invite.Publicity == WorkspacePublicity.Shared;
    }

    private Task<bool> HasOwnerAsync(CancellationToken ct) =>
        context.UserRoles.AnyAsync(r => r.RoleId == InstanceRoles.OwnerId, ct);

    private async Task<User?> CurrentAccountAsync() =>
        CurrentUserId is Guid userId ? await users.FindByIdAsync(userId.ToString()) : null;

    private async Task<SessionDto> SessionOfAsync(User user, CancellationToken ct)
    {
        var member = await instance.FindMemberAsync(user.Id, ct);
        if (member is null)
            return SessionDto.SignedOut; // deleted since the account was read

        return new SessionDto(
            SignedIn: true,
            UserId: user.Id,
            MaskedEmail: await users.GetEmailAsync(user) is string email ? EmailMask.Mask(email) : null,
            EmailConfirmed: user.EmailConfirmed,
            Role: member.Role,
            AiEnabled: await instance.IsAiEnabledAsync(ct),
            CanUseAi: member.CanUseAi,
            CanCreateWorkspaces: member.CanCreateWorkspaces);
    }

    private static bool HasError(IdentityResult result, string code) => result.Errors.Any(e => e.Code == code);

    private BadRequestObjectResult IdentityErrors(IdentityResult result, string code) =>
        BadRequest(new { error = Describe(result), code, errors = result.Errors.Select(e => e.Code) });

    private static string Describe(IdentityResult result) => string.Join(" ", result.Errors.Select(e => e.Description));

    private BadRequestObjectResult InvalidCredentials() =>
        BadRequest(new { error = "Wrong email or password.", code = "invalid_credentials" });

    private BadRequestObjectResult WrongPassword() =>
        BadRequest(new { error = "Wrong password.", code = "wrong_password" });

    private BadRequestObjectResult InvalidLink() =>
        BadRequest(new { error = "This link is invalid or has expired.", code = "invalid_link" });

    private ObjectResult LockedOut() =>
        StatusCode(StatusCodes.Status429TooManyRequests,
            new { error = "Too many wrong passwords. Try again in a few minutes.", code = "locked_out" });

    private BadRequestObjectResult UsernameTaken() =>
        BadRequest(new { error = "Username is already taken.", code = "username_taken" });

    private ConflictObjectResult EmailTaken() =>
        Conflict(new { error = "Another account uses that email address.", code = "email_taken" });
}
