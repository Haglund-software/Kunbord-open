using System.ComponentModel.DataAnnotations;
using MimeKit;

namespace backend.Features;

/// <summary>
/// Refuses text with more in it than an email address, such as "Name &lt;person@example.com&gt;", which
/// <see cref="EmailAddressAttribute"/> lets through. The mail server delivers that to the address inside, so it would get
/// around the rule of one account per address, and let a stranger choose what the email is addressed to. Spaces around the
/// address are fine: the endpoints trim them. Text longer than <see cref="MaxLength"/> is refused without parsing it.
/// </summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class BareEmailAddressAttribute() : ValidationAttribute("The {0} field must be an email address and nothing else.")
{
    /// <summary>
    /// The longest text an address may have, spaces included. Checked here too, because <see cref="MaxLengthAttribute"/> on
    /// the same property doesn't keep this check from running, and parsing a text as long as a request takes a lot of memory.
    /// </summary>
    public const int MaxLength = 256;

    public override bool IsValid(object? value)
    {
        // A missing one is up to [Required].
        if (value is not string text)
            return true;
        if (text.Length > MaxLength)
            return false;

        var address = text.Trim();
        return MailboxAddress.TryParse(address, out var mailbox) && mailbox.Address == address;
    }
}
