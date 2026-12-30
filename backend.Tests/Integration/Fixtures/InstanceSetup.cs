using backend.Authorization;
using backend.Data;
using backend.Features;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace backend.Tests.Integration.Fixtures;

/// <summary>
/// Sets instance roles and settings straight in the database. The tests share one database, so a test that uses these
/// calls <see cref="ResetInstanceAsync"/> when it is done: others expect no Admin, and AI on.
/// </summary>
public static class InstanceSetup
{
    /// <summary>Gives a test user a role. The Owner role is taken from whoever holds it: there is only one.</summary>
    public static async Task SetInstanceRoleAsync(
        this PostgresIntegrationFixture fixture, Guid userId, string role, CancellationToken ct)
    {
        await fixture.WithDatabaseAsync(async context =>
        {
            var roleId = InstanceRoles.All.Single(r => r.Name == role).Id;
            await context.UserRoles
                .Where(r => r.UserId == userId || (role == InstanceRoles.Owner && r.RoleId == InstanceRoles.OwnerId))
                .ExecuteDeleteAsync(ct);
            context.UserRoles.Add(new IdentityUserRole<Guid> { UserId = userId, RoleId = roleId });
            await context.SaveChangesAsync(ct);
        });
        await fixture.ForgetUserListAsync();
    }

    public static Task SetPermissionsAsync(
        this PostgresIntegrationFixture fixture, Guid userId, bool ai, bool workspaces, CancellationToken ct) =>
        fixture.WithDatabaseAsync(context => context.Users
            .Where(u => u.Id == userId)
            .ExecuteUpdateAsync(s => s
                .SetProperty(u => u.CanUseAi, ai)
                .SetProperty(u => u.CanCreateWorkspaces, workspaces), ct));

    public static Task SetAiEnabledAsync(this PostgresIntegrationFixture fixture, bool enabled, CancellationToken ct) =>
        fixture.WithDatabaseAsync(context => context.InstanceSettings
            .ExecuteUpdateAsync(s => s.SetProperty(i => i.AiEnabled, enabled), ct));

    public static async Task ResetInstanceAsync(this PostgresIntegrationFixture fixture)
    {
        await fixture.SetAiEnabledAsync(true, CancellationToken.None);
        await fixture.WithDatabaseAsync(context => context.UserRoles
            .Where(r => r.RoleId == InstanceRoles.AdminId || r.RoleId == InstanceRoles.OwnerId)
            .ExecuteDeleteAsync());
        await fixture.ForgetUserListAsync();
    }

    /// <summary>The list of all users is cached, and these changes don't go through the app.</summary>
    private static async Task ForgetUserListAsync(this PostgresIntegrationFixture fixture)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<UserQuery>().InvalidateAllUsersAsync();
    }

    private static async Task WithDatabaseAsync(this PostgresIntegrationFixture fixture, Func<DataContext, Task> work)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        await work(scope.ServiceProvider.GetRequiredService<DataContext>());
    }
}
