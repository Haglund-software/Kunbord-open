using Microsoft.AspNetCore.Identity;

namespace backend.Models;

/// <summary>
/// A sign-in account (ASP.NET Core Identity) and its Kunbord profile, in one row. <see cref="IdentityUser{TKey}.Id"/>
/// is the only user id the rest of the schema stores and the only one clients ever see. Identity's
/// <see cref="IdentityUser{TKey}.UserName"/> is the email, kept in plain text because sign-in looks it up; the name
/// other people see is <see cref="DisplayName"/>, encrypted. Every account has one: sign-up sets it.
/// </summary>
public class User : IdentityUser<Guid>
{
    /// <summary>The most characters a display name may have, at sign-up and when changed.</summary>
    public const int MaxDisplayNameLength = 40;

    /// <summary>Random (v4), not v7: a v7 id would tell anyone who sees it when the account was created.</summary>
    public User() => Id = Guid.NewGuid();

    public DateTime CreatedAt { get; set; }

    /// <summary>
    /// This account's random data key, wrapped with a master key (see <c>CryptoService</c>). It encrypts
    /// <see cref="DisplayName"/>.
    /// </summary>
    public byte[] DataKey { get; set; } = [];

    /// <summary>
    /// The username other people see (the API calls it <c>username</c>), encrypted with <see cref="DataKey"/>. Not
    /// called <c>Username</c>, which <see cref="IdentityUser{TKey}.UserName"/> would shadow. Read and write it
    /// through <c>UserProfileCrypto</c>.
    /// </summary>
    public string DisplayName { get; set; } = string.Empty;

    /// <summary>
    /// A keyed hash of the display name. The unique index is on this column, because the same name encrypts
    /// differently every time.
    /// </summary>
    public byte[] DisplayNameHash { get; set; } = [];

    public Guid? AvatarColorId { get; set; }

    public Color? AvatarColor { get; set; }
}
