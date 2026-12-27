using Microsoft.AspNetCore.Identity;

namespace backend.Models;

/// <summary>
/// A sign-in account (ASP.NET Core Identity) and its Kunbord profile, in one row. <see cref="IdentityUser{TKey}.Id"/>
/// is the only user id the rest of the schema stores and the only one clients ever see. People sign in with
/// <see cref="Email"/>, and the name other people see is <see cref="DisplayName"/>; both are encrypted, and sign-up
/// sets both. Identity's <see cref="IdentityUser{TKey}.UserName"/>, which it requires, is just the id.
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
    /// <see cref="DisplayName"/>, <see cref="Email"/> and the account's Identity tokens.
    /// </summary>
    public byte[] DataKey { get; set; } = [];

    /// <summary>
    /// The sign-in address, encrypted with <see cref="DataKey"/>: never show it or send to it as is. Read it with
    /// <c>UserManager.GetEmailAsync</c>, or with <c>UserProfileCrypto.DecryptEmail</c> in a query. Sign-in finds the
    /// account by <see cref="IdentityUser{TKey}.NormalizedEmail"/>, which holds a keyed hash of the address
    /// (<c>ICryptoService.HashEmail</c>).
    /// </summary>
    public override string? Email { get; set; }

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

    /// <summary>
    /// The account may ask for AI suggestions, in any workspace. Off for a new account until the Owner or an Admin
    /// turns it on. The Owner always may, so read it through <see cref="backend.Authorization.InstanceMember"/>.
    /// </summary>
    public bool CanUseAi { get; set; }

    /// <summary>
    /// The account may create workspaces. Without it, someone who has no workspace at all still gets the automatic
    /// private one. The Owner always may, so read it through <see cref="backend.Authorization.InstanceMember"/>.
    /// </summary>
    public bool CanCreateWorkspaces { get; set; } = true;
}
