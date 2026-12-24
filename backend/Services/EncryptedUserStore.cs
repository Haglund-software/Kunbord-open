using backend.Data;
using backend.Models;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;

namespace backend.Services;

/// <summary>
/// Where Identity meets the encrypted columns: <c>UserManager</c> passes and gets plain emails and tokens, and only
/// ciphertext and hashes reach <see cref="User"/> and the database.
/// </summary>
public sealed class EncryptedUserStore(DataContext context, ICryptoService crypto, IdentityErrorDescriber describer)
    : UserStore<User, IdentityRole<Guid>, DataContext, Guid>(context, describer)
{
    public override Task<string?> GetEmailAsync(User user, CancellationToken cancellationToken = default) =>
        Task.FromResult(user.Email is null ? null : UserProfileCrypto.DecryptEmail(user.Email, user.DataKey, crypto));

    public override Task SetEmailAsync(User user, string? email, CancellationToken cancellationToken = default) =>
        base.SetEmailAsync(user, email is null ? null : crypto.Encrypt(email, user.DataKey), cancellationToken);

    /// <summary>UserManager calls this with the normalized address on every save, so the hash always follows the email.</summary>
    public override Task SetNormalizedEmailAsync(
        User user, string? normalizedEmail, CancellationToken cancellationToken = default) =>
        base.SetNormalizedEmailAsync(
            user, normalizedEmail is null ? null : crypto.HashEmail(normalizedEmail), cancellationToken);

    public override Task<User?> FindByEmailAsync(string normalizedEmail, CancellationToken cancellationToken = default) =>
        base.FindByEmailAsync(crypto.HashEmail(normalizedEmail), cancellationToken);

    /// <summary>All tokens, not only the pending email: what Identity keeps here is personal or secret.</summary>
    public override Task SetTokenAsync(
        User user, string loginProvider, string name, string? value, CancellationToken cancellationToken) =>
        base.SetTokenAsync(
            user, loginProvider, name, value is null ? null : crypto.Encrypt(value, user.DataKey), cancellationToken);

    public override async Task<string?> GetTokenAsync(
        User user, string loginProvider, string name, CancellationToken cancellationToken) =>
        await base.GetTokenAsync(user, loginProvider, name, cancellationToken) is string value
            ? crypto.Decrypt(value, user.DataKey)
            : null;
}
