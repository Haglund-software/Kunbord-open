using System.Security.Claims;
using System.Text.Encodings.Web;
using backend.Data;
using backend.Models;
using backend.Services;
using Microsoft.AspNetCore.Authentication;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace backend.Tests.Integration.Auth;

/// <summary>
/// Signs a request in as the test user named in <see cref="HeaderName"/>, with the id <see cref="TestUsers.Id"/>
/// gives that name. The user row is created on the first request, so a test needs no registration step. Without the
/// header the request is anonymous.
/// </summary>
public sealed class TestAuthHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "Test";
    public const string HeaderName = "X-Test-User";

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var name = Request.Headers[HeaderName].ToString();
        if (string.IsNullOrWhiteSpace(name))
            return AuthenticateResult.NoResult();

        var userId = TestUsers.Id(name);
        await EnsureUserRowAsync(userId, name);

        var identity = new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, userId.ToString())], SchemeName);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName));
    }

    /// <summary>
    /// One statement, so concurrent first requests (and a request after the account was deleted) all end with the
    /// one row. Like sign-up, it gives the account a profile: its display name is the test user's name. Unlike sign-up,
    /// the account may use AI, so only tests of that permission have to think about it.
    /// </summary>
    private async Task EnsureUserRowAsync(Guid userId, string name)
    {
        var context = Context.RequestServices.GetRequiredService<DataContext>();
        if (await context.Users.AsNoTracking().AnyAsync(u => u.Id == userId, Context.RequestAborted))
            return;

        var crypto = Context.RequestServices.GetRequiredService<ICryptoService>();
        var profile = new User { Id = userId };
        UserProfileCrypto.InitializeProfile(profile, name, $"{name}@test.invalid", crypto);

        await context.Database.ExecuteSqlAsync($"""
            INSERT INTO "AspNetUsers" ("Id", "UserName", "NormalizedUserName", "Email", "NormalizedEmail",
                                       "EmailConfirmed", "SecurityStamp", "ConcurrencyStamp", "PhoneNumberConfirmed",
                                       "TwoFactorEnabled", "LockoutEnabled", "AccessFailedCount",
                                       "DataKey", "DisplayName", "DisplayNameHash", "CanUseAi")
            VALUES ({userId}, {profile.UserName}, {profile.UserName!.ToUpperInvariant()}, {profile.Email}, {profile.NormalizedEmail},
                    TRUE, {Guid.NewGuid().ToString()}, {Guid.NewGuid().ToString()}, FALSE, FALSE, FALSE, 0,
                    {profile.DataKey}, {profile.DisplayName}, {profile.DisplayNameHash}, TRUE)
            ON CONFLICT ("Id") DO NOTHING
            """, Context.RequestAborted);
    }
}
