using System.Net;
using System.Net.Http.Json;
using backend.Data;
using backend.Features;
using backend.Models;
using backend.Services;
using backend.Startup;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace backend.Tests.Integration.Endpoints;

/// <summary>How the app guards workspace data keys and the data decrypted with them.</summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class WorkspaceEncryptionTests(PostgresIntegrationFixture fixture)
{
    [Fact]
    public async Task DeletingAWorkspace_EvictsItsCachedDataKey()
    {
        var ct = TestContext.Current.CancellationToken;
        using var client = NewClient();
        var kept = await CreateWorkspaceAsync(client);
        var deleted = await CreateWorkspaceAsync(client);

        using var scope = fixture.Factory.Services.CreateScope();
        var workspaces = scope.ServiceProvider.GetRequiredService<WorkspaceQuery>();
        Assert.NotNull(await workspaces.GetWorkspaceDataKeyAsync(deleted.Id, ct));
        Assert.NotNull(await workspaces.GetWorkspaceDataKeyAsync(kept.Id, ct));

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/workspace/{deleted.Id}", ct)).StatusCode);

        Assert.Null(await workspaces.GetWorkspaceDataKeyAsync(deleted.Id, ct));
        Assert.NotNull(await workspaces.GetWorkspaceDataKeyAsync(kept.Id, ct));
    }

    [Fact]
    public async Task ConcurrentRenamesToTheSameName_LeaveOnlyOneCategoryWithIt()
    {
        var ct = TestContext.Current.CancellationToken;
        using var client = NewClient();
        var workspace = await CreateWorkspaceAsync(client);
        var first = await CreateCategoryAsync(client, workspace.Id, "First");
        var second = await CreateCategoryAsync(client, workspace.Id, "Second");

        // Several rounds: each one is a fresh chance for the two renames to interleave.
        for (var round = 0; round < 10; round++)
        {
            var name = $"Same {round}";
            var responses = await Task.WhenAll(
                client.PatchAsJsonAsync($"/api/category/{first.Id}?workspaceId={workspace.Id}", new CategoryRequest { Name = name }, ct),
                client.PatchAsJsonAsync($"/api/category/{second.Id}?workspaceId={workspace.Id}", new CategoryRequest { Name = name }, ct));

            Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK);
            Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Conflict);

            var categories = await client.GetFromJsonAsync<List<CategoryDto>>($"/api/category?workspaceId={workspace.Id}", ct);
            Assert.Single(categories!, c => c.Name == name);
        }
    }

    [Fact]
    public async Task CachedCategories_AreNotDecryptedAgainOnEachHit()
    {
        var ct = TestContext.Current.CancellationToken;
        using var client = NewClient();
        var workspace = await CreateWorkspaceAsync(client);
        await CreateCategoryAsync(client, workspace.Id, "Only");

        using var scope = fixture.Factory.Services.CreateScope();
        var categories = scope.ServiceProvider.GetRequiredService<CategoryQuery>();

        var firstHit = await categories.GetCategoriesAsync(workspace.Id, ct);
        var secondHit = await categories.GetCategoriesAsync(workspace.Id, ct);

        // A lazy result would build (and decrypt) a new object each time it is read.
        Assert.Same(firstHit.Single(), secondHit.Single());
    }

    [Theory]
    [InlineData(0)]
    [InlineData(32)]
    public async Task Database_RejectsAnythingButAWrappedDataKey(int length)
    {
        var ct = TestContext.Current.CancellationToken;
        using var scope = fixture.Factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();
        context.Workspaces.Add(NewWorkspace(await fixture.CreateAccountAsync("user_encryption_seed"), new byte[length]));

        var ex = await Assert.ThrowsAsync<DbUpdateException>(() => context.SaveChangesAsync(ct));

        Assert.Contains("CK_Workspaces_DataKey_WrappedLength", ex.InnerException!.Message);
    }

    [Fact]
    public async Task Replica_StaysUnready_WhileADataKeyNeedsAMissingMasterKey()
    {
        var ct = TestContext.Current.CancellationToken;
        using var scope = fixture.Factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();
        var crypto = scope.ServiceProvider.GetRequiredService<ICryptoService>();

        var unreadableKey = crypto.CreateDataKey();
        unreadableKey[0] = 200;
        var workspace = NewWorkspace(await fixture.CreateAccountAsync("user_encryption_seed"), unreadableKey);
        context.Workspaces.Add(workspace);
        await context.SaveChangesAsync(ct);

        try
        {
            Assert.False(await RunWarmupAsync(ct));
        }
        finally
        {
            context.Workspaces.Remove(workspace);
            await context.SaveChangesAsync(CancellationToken.None);
        }

        Assert.True(await RunWarmupAsync(ct));
    }

    [Fact]
    public async Task Replica_StaysUnready_WhileAProfileKeyNeedsAMissingMasterKey()
    {
        var ct = TestContext.Current.CancellationToken;
        var userId = TestUsers.Id($"user_encryption_profile_{Guid.NewGuid():N}");
        using var client = fixture.CreateClientForUser(userId);
        (await client.PutAsJsonAsync(
            "/api/user/info",
            new PutUserInfoRequest { Username = $"key{Guid.NewGuid():N}"[..20] },
            ct)).EnsureSuccessStatusCode();

        using var scope = fixture.Factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();
        var profile = await context.Users.SingleAsync(u => u.Id == userId, ct);
        var originalKey = profile.DataKey;

        var unreadableKey = originalKey.ToArray();
        unreadableKey[0] = 200;
        profile.DataKey = unreadableKey;
        await context.SaveChangesAsync(ct);

        try
        {
            Assert.False(await RunWarmupAsync(ct));
        }
        finally
        {
            profile.DataKey = originalKey;
            await context.SaveChangesAsync(CancellationToken.None);
        }

        Assert.True(await RunWarmupAsync(ct));
    }

    /// <summary>Runs a fresh warm-up to completion and returns whether it marked the replica ready.</summary>
    private async Task<bool> RunWarmupAsync(CancellationToken ct)
    {
        var services = fixture.Factory.Services;
        var readiness = new StartupReadiness();
        using var warmup = new StartupWarmupService(
            services.GetRequiredService<IServiceScopeFactory>(),
            services.GetRequiredService<IHostApplicationLifetime>(),
            readiness,
            NullLogger<StartupWarmupService>.Instance);

        await warmup.StartAsync(ct);
        await warmup.ExecuteTask!.WaitAsync(TimeSpan.FromSeconds(30), ct);
        return readiness.IsReady;
    }

    private HttpClient NewClient() => fixture.CreateClientForUser($"user_encryption_{Guid.NewGuid():N}");

    private static Models.Workspace NewWorkspace(Guid ownerId, byte[] dataKey)
    {
        var id = Guid.CreateVersion7();
        return new Models.Workspace
        {
            Id = id,
            OwnerId = ownerId,
            Name = "seed",
            DataKey = dataKey,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow,
            WorkspaceAccess = [WorkspaceOwnerAccess.CreateOwnerRow(ownerId, id)],
        };
    }

    private static async Task<WorkspaceDto> CreateWorkspaceAsync(HttpClient client)
    {
        var response = await client.PostAsJsonAsync(
            "/api/workspace",
            new CreateWorkspaceRequest { Name = $"Encrypted {Guid.NewGuid():N}"[..24] },
            TestContext.Current.CancellationToken);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<WorkspaceDto>(TestContext.Current.CancellationToken))!;
    }

    private static async Task<CategoryDto> CreateCategoryAsync(HttpClient client, Guid workspaceId, string name)
    {
        var response = await client.PostAsJsonAsync(
            $"/api/category?workspaceId={workspaceId}",
            new CategoryRequest { Name = name },
            TestContext.Current.CancellationToken);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<CategoryDto>(TestContext.Current.CancellationToken))!;
    }
}
