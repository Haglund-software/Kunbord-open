using System.ComponentModel.DataAnnotations;
using MimeKit;

namespace backend.Features;

/// <summary>How the connection to the SMTP server is secured.</summary>
public enum SmtpSecurity
{
    /// <summary>TLS from the start on port 465, otherwise STARTTLS when the server offers it. The password is only
    /// sent over an encrypted connection.</summary>
    Auto = 0,

    /// <summary>Always STARTTLS; refuses servers that do not offer it.</summary>
    StartTls = 1,

    /// <summary>TLS from the start (usually port 465).</summary>
    SslOnConnect = 2,

    /// <summary>No encryption. Only for a local test server such as Mailpit.</summary>
    None = 3,
}

/// <summary>
/// The SMTP server for account and notification emails, from the <c>Smtp</c> section (<c>Smtp__Host</c>,
/// <c>Smtp__Port</c>, ...). Without a host or <see cref="ResendOptions"/>, no email is sent: accounts work without
/// confirming their email, and passwords cannot be reset by email.
/// Links in the emails point at <c>PUBLIC_URL</c>, the address people open Kunbord on.
/// </summary>
public sealed class SmtpOptions : IValidatableObject
{
    public const string SectionName = "Smtp";

    public string? Host { get; set; }

    [Range(1, 65_535)]
    public int Port { get; set; } = 587;

    public string? Username { get; set; }

    public string? Password { get; set; }

    /// <summary>The sender, e.g. <c>Kunbord &lt;kunbord@example.com&gt;</c>. Required with a host.</summary>
    public string? From { get; set; }

    public SmtpSecurity Security { get; set; } = SmtpSecurity.Auto;

    public bool IsConfigured => !string.IsNullOrWhiteSpace(Host);

    /// <summary>Checked at startup, so a wrong sender fails there and not on every email.</summary>
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (IsConfigured && !IsEmailAddress(From))
            yield return new ValidationResult(
                "Smtp:From must be the sender's email address, e.g. \"Kunbord <kunbord@example.com>\", when Smtp:Host is set.",
                [nameof(From)]);
    }

    private static bool IsEmailAddress(string? value) =>
        value is not null && MailboxAddress.TryParse(value, out var mailbox) && mailbox.Domain.Length > 0;
}
