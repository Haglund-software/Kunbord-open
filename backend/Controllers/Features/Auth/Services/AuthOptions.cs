using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace backend.Features;

/// <summary>Who may create an account once the instance has its Owner.</summary>
[JsonConverter(typeof(JsonStringEnumConverter))]
public enum RegistrationMode
{
    /// <summary>Only with a valid workspace invite link.</summary>
    [JsonStringEnumMemberName("inviteOnly")]
    InviteOnly = 0,

    /// <summary>Anyone who can reach the instance.</summary>
    [JsonStringEnumMemberName("open")]
    Open = 1,

    /// <summary>No one; the Owner can still sign in.</summary>
    [JsonStringEnumMemberName("closed")]
    Closed = 2,
}

/// <summary>
/// Sign-up and sign-in settings, from the <c>Auth</c> section, e.g. <c>Auth__Registration=Open</c>. The first account
/// can always be created, whatever the mode: it becomes the Owner.
/// </summary>
public sealed class AuthOptions
{
    public const string SectionName = "Auth";

    public RegistrationMode Registration { get; set; } = RegistrationMode.InviteOnly;

    /// <summary>Sign-in and sign-up attempts per minute from one IP address.</summary>
    [Range(1, 100_000)]
    public int SignInRequestsPerMinute { get; set; } = 10;

    /// <summary>Requests that send an email (reset, confirmation, email change) per hour from one IP address.</summary>
    [Range(1, 100_000)]
    public int EmailRequestsPerHour { get; set; } = 5;
}
