using System.ComponentModel.DataAnnotations;
using MimeKit;

namespace backend.Services;

/// <summary>
/// Account and notification emails through <see href="https://resend.com">Resend</see>'s HTTPS API, for hosts that block
/// SMTP. On when <c>RESEND_API_KEY</c> is set, with the sender in <c>EMAIL_FROM</c>. Links in the emails point at
/// <c>PUBLIC_URL</c>.
/// </summary>
public sealed class ResendOptions : IValidatableObject
{
    public const string ApiKeySetting = "RESEND_API_KEY";

    public const string FromSetting = "EMAIL_FROM";

    public string? ApiKey { get; set; }

    /// <summary>The sender, on a domain verified in Resend, e.g. <c>Kunbord &lt;kunbord@mail.example.com&gt;</c>.</summary>
    public string? From { get; set; }

    public bool IsConfigured => !string.IsNullOrWhiteSpace(ApiKey);

    /// <summary>Checked at startup, so a wrong sender fails there and not on every email.</summary>
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (IsConfigured && !(MailboxAddress.TryParse(From ?? string.Empty, out var mailbox) && mailbox.Domain.Length > 0))
            yield return new ValidationResult(
                $"{FromSetting} must be the sender's email address, e.g. \"Kunbord <kunbord@mail.example.com>\", when "
                + $"{ApiKeySetting} is set.",
                [nameof(From)]);
    }
}
