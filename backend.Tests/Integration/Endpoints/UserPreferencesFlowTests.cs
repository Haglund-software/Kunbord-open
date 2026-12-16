using System.Net.Http.Json;
using backend.Models;
using backend.Tests.Integration.Fixtures;
using Xunit;
using backend.Features;

namespace backend.Tests.Integration.Endpoints;

[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class UserPreferencesFlowTests(PostgresIntegrationFixture fixture)
{
    [Fact]
    public async Task PatchTheme_UpdatesOnlyTheCaller()
    {
        using var first = fixture.CreateClientForUser($"user_prefs_a_{Guid.NewGuid():N}");
        using var second = fixture.CreateClientForUser($"user_prefs_b_{Guid.NewGuid():N}");

        var patch = await first.PatchAsJsonAsync("/api/userpreferences", new PatchUserPreferencesRequest { Theme = AppTheme.Dark }, cancellationToken: TestContext.Current.CancellationToken);
        patch.EnsureSuccessStatusCode();

        var updated = await patch.Content.ReadFromJsonAsync<UserPreferencesDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(updated);
        Assert.Equal(AppTheme.Dark, updated.Theme);
        Assert.Equal(WorkspaceLocale.En, updated.Locale);
        Assert.True(updated.AnimationsEnabled);
        Assert.True(updated.ShowItemCount);
        Assert.True(updated.ShowBoardDescriptions);
        Assert.True(updated.StripedBoards);
        Assert.False(updated.EnableBoardTableView);

        var other = await second.GetAsync("/api/userpreferences", TestContext.Current.CancellationToken);
        other.EnsureSuccessStatusCode();
        var otherPrefs = await other.Content.ReadFromJsonAsync<UserPreferencesDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(otherPrefs);
        Assert.Equal(AppTheme.System, otherPrefs.Theme);
    }

    [Fact]
    public async Task PatchEnableBoardTableView_IsOptInAndPerUser()
    {
        using var first = fixture.CreateClientForUser($"user_prefs_c_{Guid.NewGuid():N}");
        using var second = fixture.CreateClientForUser($"user_prefs_d_{Guid.NewGuid():N}");

        var patch = await first.PatchAsJsonAsync("/api/userpreferences", new PatchUserPreferencesRequest { EnableBoardTableView = true }, cancellationToken: TestContext.Current.CancellationToken);
        patch.EnsureSuccessStatusCode();

        var updated = await patch.Content.ReadFromJsonAsync<UserPreferencesDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(updated);
        Assert.True(updated.EnableBoardTableView);

        var other = await second.GetAsync("/api/userpreferences", TestContext.Current.CancellationToken);
        other.EnsureSuccessStatusCode();
        var otherPrefs = await other.Content.ReadFromJsonAsync<UserPreferencesDto>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(otherPrefs);
        Assert.False(otherPrefs.EnableBoardTableView);
    }
}
