using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using backend.Data;
using backend.Features;
using backend.Models;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace backend.Tests.Integration.Endpoints;

/// <summary>The icon of a workspace, and the colour that can replace the icon's own.</summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class WorkspaceAppearanceTests(PostgresIntegrationFixture fixture)
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Create_SavesTheIconAndColour_AndNeitherIsRequired()
    {
        using var owner = fixture.CreateClientForUser($"user_icon_owner_{Guid.NewGuid():N}");

        var plain = await CreateAsync(owner, new { name = "Plain" });
        var duck = await CreateAsync(owner, new { name = "Pond", icon = "duck", colorId = DefaultColors.Cobalt.Id });

        AssertAppearance(plain, null, null);
        AssertAppearance(duck, "duck", DefaultColors.Cobalt.Id);
        AssertAppearance(await ListedAsync(owner, IdOf(plain)), null, null);
        AssertAppearance(await ListedAsync(owner, IdOf(duck)), "duck", DefaultColors.Cobalt.Id);
    }

    [Fact]
    public async Task Change_ReplacesBoth_AndEveryMemberSeesIt()
    {
        using var owner = fixture.CreateClientForUser($"user_icon_owner_{Guid.NewGuid():N}");
        var workspaceId = IdOf(await CreateAsync(owner, new { name = "Garden", publicity = "shared", icon = "leaf" }));
        var memberId = TestUsers.Id($"user_icon_member_{Guid.NewGuid():N}");
        using var member = fixture.CreateClientForUser(memberId);
        await fixture.AddCollaboratorAsync(owner, workspaceId, memberId, WorkspacePermission.Admin, Ct);
        // Cached for both before the change.
        AssertAppearance(await ListedAsync(owner, workspaceId), "leaf", null);
        AssertAppearance(await ListedAsync(member, workspaceId), "leaf", null);

        var changed = await JsonAsync(await ChangeAsync(
            owner, workspaceId, new { icon = "rose", colorId = DefaultColors.Pink.Id }));

        AssertAppearance(changed, "rose", DefaultColors.Pink.Id);
        Assert.Equal(1, changed.GetProperty("numberOfMembers").GetInt32());
        AssertAppearance(await ListedAsync(owner, workspaceId), "rose", DefaultColors.Pink.Id);
        AssertAppearance(await ListedAsync(member, workspaceId), "rose", DefaultColors.Pink.Id);

        AssertAppearance(await JsonAsync(await ChangeAsync(owner, workspaceId, new { })), null, null);
        AssertAppearance(await ListedAsync(member, workspaceId), null, null);
    }

    [Fact]
    public async Task OnlyTheOwnerCanChangeIt()
    {
        using var owner = fixture.CreateClientForUser($"user_icon_owner_{Guid.NewGuid():N}");
        var workspaceId = IdOf(await CreateAsync(owner, new { name = "Ours", publicity = "shared", icon = "bird" }));
        var adminId = TestUsers.Id($"user_icon_admin_{Guid.NewGuid():N}");
        using var admin = fixture.CreateClientForUser(adminId);
        using var stranger = fixture.CreateClientForUser($"user_icon_stranger_{Guid.NewGuid():N}");
        await fixture.AddCollaboratorAsync(owner, workspaceId, adminId, WorkspacePermission.Admin, Ct);

        Assert.Equal(HttpStatusCode.Forbidden, (await ChangeAsync(admin, workspaceId, new { icon = "bug" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await ChangeAsync(stranger, workspaceId, new { icon = "bug" })).StatusCode);

        AssertAppearance(await ListedAsync(owner, workspaceId), "bird", null);
    }

    [Fact]
    public async Task AnUnknownIconOrColour_IsRefused()
    {
        using var owner = fixture.CreateClientForUser($"user_icon_owner_{Guid.NewGuid():N}");
        var workspaceId = IdOf(await CreateAsync(owner, new { name = "Strict", icon = "stone" }));

        // 1 is a number the enum doesn't have, which the JSON converter lets through.
        object[] invalid = [new { icon = "comet" }, new { icon = 1 }, new { icon = "stone", colorId = Guid.NewGuid() }];
        foreach (var body in invalid)
            Assert.Equal(HttpStatusCode.BadRequest, (await ChangeAsync(owner, workspaceId, body)).StatusCode);
        var create = await owner.PostAsJsonAsync("/api/workspace", new { name = "Never", icon = 1 }, Ct);
        Assert.Equal(HttpStatusCode.BadRequest, create.StatusCode);

        AssertAppearance(await ListedAsync(owner, workspaceId), "stone", null);
    }

    [Fact]
    public async Task AChangeIsLogged_ButSavingTheSameAgainIsNot()
    {
        using var owner = fixture.CreateClientForUser($"user_icon_owner_{Guid.NewGuid():N}");
        var workspaceId = IdOf(await CreateAsync(owner, new { name = "Logged", publicity = "shared" }));
        (await owner.PatchAsJsonAsync($"/api/workspacesettings/logging?workspaceId={workspaceId}",
            new PatchLoggingRequest { LogRetentionDays = 7 }, Ct)).EnsureSuccessStatusCode();

        for (var i = 0; i < 2; i++)
            (await ChangeAsync(owner, workspaceId, new { icon = "volcano" })).EnsureSuccessStatusCode();

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();
        Assert.Equal(1, await context.WorkspaceLogs.CountAsync(
            l => l.WorkspaceId == workspaceId && l.Action == WorkspaceLogAction.WorkspaceUpdated, Ct));
    }

    private static async Task<JsonElement> CreateAsync(HttpClient client, object body) =>
        await JsonAsync(await client.PostAsJsonAsync("/api/workspace", body, Ct));

    private static Task<HttpResponseMessage> ChangeAsync(HttpClient client, Guid workspaceId, object body) =>
        client.PutAsJsonAsync($"/api/workspace/{workspaceId}/appearance", body, Ct);

    private static async Task<JsonElement> ListedAsync(HttpClient client, Guid workspaceId) =>
        (await JsonAsync(await client.GetAsync("/api/workspace", Ct))).EnumerateArray()
            .Single(w => IdOf(w) == workspaceId);

    private static async Task<JsonElement> JsonAsync(HttpResponseMessage response)
    {
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>(Ct);
    }

    private static Guid IdOf(JsonElement workspace) => workspace.GetProperty("id").GetGuid();

    private static void AssertAppearance(JsonElement workspace, string? icon, Guid? colorId)
    {
        Assert.Equal(icon, workspace.GetProperty("icon").GetString());
        var color = workspace.GetProperty("colorId");
        Assert.Equal(colorId, color.ValueKind == JsonValueKind.Null ? null : color.GetGuid());
    }
}
