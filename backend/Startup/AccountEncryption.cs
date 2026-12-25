using System.Security.Cryptography;
using backend.Data;
using backend.Models;
using backend.Services;
using Microsoft.EntityFrameworkCore;

namespace backend.Startup;

/// <summary>
/// The part of <see cref="MigrateCommand"/> that SQL can't do: encrypts the emails of accounts from before they were
/// encrypted, and recomputes the username and email hashes when <c>ENCRYPTION_BLIND_INDEX_KEY</c> has changed. Without
/// that, a new key would lock everyone out, because sign-in finds accounts by the email's hash.
/// </summary>
internal static class AccountEncryption
{
    /// <summary>
    /// Throws when the configured master keys can't decrypt an account. Runs before the migrations, so with a missing or
    /// wrong key the database stays as it was, and a version that is still serving keeps working.
    /// </summary>
    public static async Task CheckMasterKeysAsync(
        DataContext context, ICryptoService crypto, ILogger logger, CancellationToken ct)
    {
        // Only columns that every released version has: the pending migrations have not run yet.
        var accounts = context.Users.AsNoTracking().Select(u => new { u.Id, u.DisplayName, u.DataKey }).AsAsyncEnumerable();
        await foreach (var account in accounts.WithCancellation(ct))
        {
            try
            {
                UserProfileCrypto.DecryptDisplayName(account.DisplayName, account.DataKey, crypto);
            }
            catch (CryptographicException ex)
            {
                // The id is not in the exception: telemetry drops it from log fields, but not from messages.
                logger.LogError("Account {UserId} can't be decrypted", account.Id);
                throw new InvalidOperationException(
                    "An account can't be decrypted. Its data key was wrapped with "
                    + $"ENCRYPTION_MASTER_KEY_{account.DataKey[0]}: check that it is set, and that it is still the same key.",
                    ex);
            }
        }
    }

    /// <summary>
    /// Checks every account and saves only those that need a change, all in one transaction. Safe to run again, and
    /// it signs nobody out.
    /// </summary>
    public static async Task RunAsync(DataContext context, ICryptoService crypto, ILogger logger, CancellationToken ct)
    {
        // Oldest first: when two accounts need the same new hash, the older one gets it.
        var accounts = await context.Users.OrderBy(u => u.CreatedAt).ThenBy(u => u.Id).ToListAsync(ct);

        var encrypted = accounts.Count(account => EncryptEmail(account, crypto));
        var encryptedTokens = await EncryptTokensAsync(context, crypto, ct);
        var rehashed = UpdateHashes(accounts, crypto, logger);
        if (encrypted + encryptedTokens + rehashed == 0)
            return;

        // A new stamp, as Identity sets on its own saves: a backend that is still running and loaded the account
        // before this then fails to save it, instead of writing the old values back.
        foreach (var entry in context.ChangeTracker.Entries<User>().Where(e => e.State == EntityState.Modified))
            entry.Entity.ConcurrencyStamp = Guid.NewGuid().ToString();

        await context.SaveChangesAsync(ct);

        if (encrypted > 0)
            logger.LogInformation("Encrypted the email of {Count} account(s)", encrypted);
        if (rehashed > 0)
            logger.LogWarning(
                "ENCRYPTION_BLIND_INDEX_KEY has changed: recomputed the username and email hashes of {Count} account(s)",
                rehashed);
    }

    /// <summary>True when the email was still readable. Every email has an @, and base64 never does.</summary>
    private static bool EncryptEmail(User account, ICryptoService crypto)
    {
        if (account.Email is null || !account.Email.Contains('@'))
            return false;

        UserProfileCrypto.SetEmail(account, account.Email, crypto);
        // It was a copy of the email.
        account.UserName = account.Id.ToString();
        account.NormalizedUserName = account.UserName.ToUpperInvariant();
        return true;
    }

    /// <summary>The only token from before is the new address of an email change that waits for its confirmation.</summary>
    private static async Task<int> EncryptTokensAsync(DataContext context, ICryptoService crypto, CancellationToken ct)
    {
        var tokens = await context.UserTokens.Where(t => t.Value!.Contains("@")).ToListAsync(ct);
        foreach (var token in tokens)
        {
            // Tracked already, so this doesn't query.
            var account = (await context.Users.FindAsync([token.UserId], ct))!;
            token.Value = crypto.Encrypt(token.Value!, account.DataKey);
        }
        return tokens.Count;
    }

    /// <returns>How many accounts had a hash made with another key.</returns>
    private static int UpdateHashes(List<User> accounts, ICryptoService crypto, ILogger logger)
    {
        var current = accounts.Select(account => HashesOf(account, crypto)).ToList();

        // Hashes already in place keep their owner. A set of strings, because arrays compare by reference.
        var usernames = new HashSet<string>();
        var emails = new HashSet<string>();
        foreach (var (account, hashes) in accounts.Zip(current))
        {
            if (account.DisplayNameHash.AsSpan().SequenceEqual(hashes.Username))
                usernames.Add(Convert.ToBase64String(hashes.Username));
            if (hashes.Email is not null && account.NormalizedEmail == hashes.Email)
                emails.Add(hashes.Email);
        }

        var changed = 0;
        foreach (var (account, hashes) in accounts.Zip(current))
        {
            var usernameChanged = !account.DisplayNameHash.AsSpan().SequenceEqual(hashes.Username);
            var emailChanged = account.NormalizedEmail != hashes.Email;

            // Two accounts can share a name or address only if one was made while the other's hash was out of date.
            // The unique index allows one of them, so the other keeps its old hash rather than stopping the update.
            if (usernameChanged && !usernames.Add(Convert.ToBase64String(hashes.Username)))
            {
                logger.LogWarning("Account {UserId} has the same username as another account; it should choose a new one", account.Id);
                usernameChanged = false;
            }
            if (emailChanged && hashes.Email is not null && !emails.Add(hashes.Email))
            {
                logger.LogWarning("Account {UserId} has the same email as another account, so it can't sign in", account.Id);
                emailChanged = false;
            }

            if (usernameChanged)
                account.DisplayNameHash = hashes.Username;
            if (emailChanged)
                account.NormalizedEmail = hashes.Email;
            if (usernameChanged || emailChanged)
                changed++;
        }
        return changed;
    }

    private static (byte[] Username, string? Email) HashesOf(User account, ICryptoService crypto)
    {
        var username = UserProfileCrypto.DecryptDisplayName(account, crypto);
        var email = account.Email is null
            ? null
            : UserProfileCrypto.DecryptEmail(account.Email, account.DataKey, crypto);
        return (crypto.HashUsername(username), email is null ? null : UserProfileCrypto.HashEmail(email, crypto));
    }
}
