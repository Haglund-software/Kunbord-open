using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using backend.Data;
using backend.Features;
using backend.Models;
using backend.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace backend.Tests.Integration.Auth;

/// <summary>
/// Test users are named ("user_owner_..."). <see cref="Id"/> turns the name into the Kunbord id the test sign-in
/// (<see cref="TestAuthHandler"/>) gives that user, so a test can seed and query rows by it without asking the app
/// first.
/// </summary>
public static class TestUsers
{
    private static readonly ConcurrentDictionary<Guid, string> Names = new();

    public static Guid Id(string name)
    {
        var id = new Guid(MD5.HashData(Encoding.UTF8.GetBytes(name)));
        Names.TryAdd(id, name);
        return id;
    }

    /// <summary>The name behind an id from <see cref="Id"/>.</summary>
    public static string NameOf(Guid id) =>
        Names.TryGetValue(id, out var name)
            ? name
            : throw new InvalidOperationException($"{id} was not created with {nameof(TestUsers)}.{nameof(Id)}.");

    /// <summary>
    /// Creates the account behind an id from <see cref="Id"/>, unless it exists. One statement, so concurrent first
    /// requests (and a request after the account was deleted) all end with the one row. Like sign-up, it gives the account
    /// a profile: its display name is the test user's name. Unlike sign-up, the account may use AI, so only tests of that
    /// permission have to think about it.
    /// </summary>
    public static async Task EnsureAccountAsync(IServiceProvider services, Guid userId, CancellationToken ct)
    {
        var context = services.GetRequiredService<DataContext>();
        if (await context.Users.AsNoTracking().AnyAsync(u => u.Id == userId, ct))
            return;

        var name = NameOf(userId);
        var profile = new User { Id = userId };
        UserProfileCrypto.InitializeProfile(
            profile, name, $"{name}@test.invalid", services.GetRequiredService<ICryptoService>());

        await context.Database.ExecuteSqlAsync($"""
            INSERT INTO "AspNetUsers" ("Id", "UserName", "NormalizedUserName", "Email", "NormalizedEmail",
                                       "EmailConfirmed", "SecurityStamp", "ConcurrencyStamp", "PhoneNumberConfirmed",
                                       "TwoFactorEnabled", "LockoutEnabled", "AccessFailedCount",
                                       "DataKey", "DisplayName", "DisplayNameHash", "CanUseAi")
            VALUES ({userId}, {profile.UserName}, {profile.UserName!.ToUpperInvariant()}, {profile.Email}, {profile.NormalizedEmail},
                    TRUE, {Guid.NewGuid().ToString()}, {Guid.NewGuid().ToString()}, FALSE, FALSE, FALSE, 0,
                    {profile.DataKey}, {profile.DisplayName}, {profile.DisplayNameHash}, TRUE)
            ON CONFLICT ("Id") DO NOTHING
            """, ct);

        // As sign-up does: a list of all users cached by an earlier test would miss this account.
        await services.GetRequiredService<UserQuery>().InvalidateAllUsersAsync(ct);
    }
}
