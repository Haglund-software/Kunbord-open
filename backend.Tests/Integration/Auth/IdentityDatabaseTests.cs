using backend.Authorization;
using backend.Data;
using backend.Models;
using backend.Services;
using backend.Tests.Integration.Fixtures;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Xunit;

namespace backend.Tests.Integration.Auth;

/// <summary>
/// The Identity tables in the real schema: the seeded instance roles, the single-owner rule and one role per account.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class IdentityDatabaseTests(PostgresIntegrationFixture fixture)
{
    private const string Password = "correct horse battery";

    [Fact]
    public async Task InstanceRoles_AreSeeded_WithTheirFixedIds()
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var roles = scope.ServiceProvider.GetRequiredService<RoleManager<IdentityRole<Guid>>>();

        Assert.Equal(InstanceRoles.OwnerId, (await roles.FindByNameAsync(InstanceRoles.Owner))?.Id);
        Assert.Equal(InstanceRoles.AdminId, (await roles.FindByNameAsync(InstanceRoles.Admin))?.Id);
        Assert.Equal(InstanceRoles.MemberId, (await roles.FindByNameAsync(InstanceRoles.Member))?.Id);
    }

    [Fact]
    public async Task OnlyOneAccount_CanHoldTheOwnerRole()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<User>>();
        // Rolled back, so the Owner other tests may have signed up comes back.
        await using var transaction = await context.Database.BeginTransactionAsync(ct);
        await context.Database.ExecuteSqlAsync(
            $"DELETE FROM \"AspNetUserRoles\" WHERE \"RoleId\" = {InstanceRoles.OwnerId}", ct);

        var first = await CreateUserAsync(users);
        var second = await CreateUserAsync(users);
        Assert.True((await users.AddToRoleAsync(first, InstanceRoles.Owner)).Succeeded);

        var error = await Assert.ThrowsAsync<DbUpdateException>(() => users.AddToRoleAsync(second, InstanceRoles.Owner));
        var postgres = Assert.IsType<PostgresException>(error.InnerException);
        Assert.Equal(PostgresErrorCodes.UniqueViolation, postgres.SqlState);
        Assert.Equal("IX_AspNetUserRoles_SingleOwner", postgres.ConstraintName);

        await transaction.RollbackAsync(ct);
    }

    [Fact]
    public async Task AnAccount_CanHoldOnlyOneRole()
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<User>>();
        var user = await CreateUserAsync(users);
        Assert.True((await users.AddToRoleAsync(user, InstanceRoles.Member)).Succeeded);

        var error = await Assert.ThrowsAsync<DbUpdateException>(() => users.AddToRoleAsync(user, InstanceRoles.Admin));

        var postgres = Assert.IsType<PostgresException>(error.InnerException);
        Assert.Equal(PostgresErrorCodes.UniqueViolation, postgres.SqlState);
        Assert.Equal("IX_AspNetUserRoles_UserId", postgres.ConstraintName);
    }

    [Fact]
    public async Task AnyNumberOfAccounts_CanBeMembers()
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<User>>();

        foreach (var user in new[] { await CreateUserAsync(users), await CreateUserAsync(users) })
        {
            Assert.True((await users.AddToRoleAsync(user, InstanceRoles.Member)).Succeeded);
            Assert.True(await users.IsInRoleAsync(user, InstanceRoles.Member));
        }
    }

    [Fact]
    public async Task Passwords_ShorterThanTwelveCharacters_AreRefused()
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<User>>();

        var result = await users.CreateAsync(NewUser(), "elevenchars");

        Assert.False(result.Succeeded);
        Assert.Contains(result.Errors, e => e.Code == nameof(IdentityErrorDescriber.PasswordTooShort));
    }

    [Fact]
    public async Task TwoAccounts_CannotShareAnEmail()
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<User>>();
        var existing = await CreateUserAsync(users);

        var duplicate = NewUser(email: (await users.GetEmailAsync(existing))!.ToUpperInvariant());
        var result = await users.CreateAsync(duplicate, Password);

        Assert.False(result.Succeeded);
        Assert.Contains(result.Errors, e => e.Code == nameof(IdentityErrorDescriber.DuplicateEmail));
    }

    [Fact]
    public async Task AnAccount_CannotBeSavedWithoutAProfile()
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();
        context.Users.Add(new User());

        var error = await Assert.ThrowsAsync<DbUpdateException>(
            () => context.SaveChangesAsync(TestContext.Current.CancellationToken));

        var postgres = Assert.IsType<PostgresException>(error.InnerException);
        Assert.Equal(PostgresErrorCodes.CheckViolation, postgres.SqlState);
    }

    /// <summary>An account with a profile, as sign-up makes it.</summary>
    private User NewUser(string? email = null)
    {
        var user = new User();
        UserProfileCrypto.InitializeProfile(
            user,
            $"identity_{Guid.NewGuid():N}",
            email ?? $"identity_{Guid.NewGuid():N}@test.invalid",
            fixture.Factory.Services.GetRequiredService<ICryptoService>());
        return user;
    }

    private async Task<User> CreateUserAsync(UserManager<User> users)
    {
        var user = NewUser();
        var result = await users.CreateAsync(user, Password);
        Assert.True(result.Succeeded, string.Join(", ", result.Errors.Select(e => e.Code)));
        return user;
    }
}
