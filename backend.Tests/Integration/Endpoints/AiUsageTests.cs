using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using backend.Authorization;
using backend.Data;
using backend.Features;
using backend.Jobs;
using backend.Models;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace backend.Tests.Integration.Endpoints;

/// <summary>AI token quotas, usage recording and the owner's breakdown (<see cref="IAiQuota"/>).</summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class AiUsageTests(PostgresIntegrationFixture fixture)
{
    private static readonly long CallTokens = FakeNeonAi.Usage.InputTokens + FakeNeonAi.Usage.OutputTokens;

    [Fact]
    public async Task OwnerCall_IsCountedInTheirPool()
    {
        var ownerId = TestUsers.Id($"user_ai_owner_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);

        Assert.Equal(HttpStatusCode.OK, (await GenerateName(owner, workspaceId)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await GenerateDescription(owner, workspaceId)).StatusCode);

        var summary = await GetUsage(owner);
        Assert.Equal(KunbordWebApplicationFactory.AiPoolLimit, summary.Pool.Limit);
        Assert.Equal(2 * CallTokens, summary.Pool.Used);
        var workspaceRow = Assert.Single(summary.Pool.Workspaces);
        Assert.Equal(workspaceId, workspaceRow.WorkspaceId);
        Assert.Equal(2 * CallTokens, workspaceRow.TotalTokens);

        var workspace = await GetWorkspaceUsage(owner, workspaceId);
        Assert.True(workspace.CanSeeMembers);
        Assert.Equal(KunbordWebApplicationFactory.AiPoolLimit, workspace.PoolLimit);
        Assert.Equal(2 * CallTokens, workspace.Used);
        var row = Assert.Single(workspace.Members);
        Assert.Equal(ownerId, row.UserId);
        Assert.Equal(2 * FakeNeonAi.Usage.InputTokens, row.InputTokens);
        Assert.Equal(2 * FakeNeonAi.Usage.OutputTokens, row.OutputTokens);
    }

    [Fact]
    public async Task UsageInTwoWorkspaces_IsSplitPerWorkspace()
    {
        var ownerId = TestUsers.Id($"user_ai_split_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        var first = await CreateAiWorkspaceAsync(owner);
        var second = await CreateAiWorkspaceAsync(owner);

        Assert.Equal(HttpStatusCode.OK, (await GenerateName(owner, first)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await GenerateName(owner, first)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await GenerateName(owner, second)).StatusCode);

        var summary = await GetUsage(owner);
        Assert.Equal(3 * CallTokens, summary.Pool.Used);
        Assert.Collection(
            summary.Pool.Workspaces,
            w => Assert.Equal((first, 2 * CallTokens), (w.WorkspaceId!.Value, w.TotalTokens)),
            w => Assert.Equal((second, CallTokens), (w.WorkspaceId!.Value, w.TotalTokens)));
        Assert.Equal(2 * CallTokens, (await GetWorkspaceUsage(owner, first)).Used);
        Assert.Equal(CallTokens, (await GetWorkspaceUsage(owner, second)).Used);
    }

    [Fact]
    public async Task WorkspaceUsage_AdminSeesEveryMember_ButOnlyInThatWorkspace()
    {
        var ownerId = TestUsers.Id($"user_ai_ws_owner_{Guid.NewGuid():N}");
        var adminId = TestUsers.Id($"user_ai_ws_admin_{Guid.NewGuid():N}");
        var editorId = TestUsers.Id($"user_ai_ws_editor_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        using var admin = fixture.CreateClientForUser(adminId);
        using var editor = fixture.CreateClientForUser(editorId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);
        var otherWorkspaceId = await CreateAiWorkspaceAsync(owner);
        await AddCollaboratorAsync(owner, admin, workspaceId, adminId, WorkspacePermission.Admin);
        await AddCollaboratorAsync(owner, editor, workspaceId, editorId);

        Assert.Equal(HttpStatusCode.OK, (await GenerateName(owner, otherWorkspaceId)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await GenerateName(admin, workspaceId)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await GenerateName(editor, workspaceId)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await GenerateName(editor, workspaceId)).StatusCode);

        var usage = await GetWorkspaceUsage(admin, workspaceId);

        Assert.True(usage.CanSeeMembers);
        Assert.Null(usage.OthersTokens);
        Assert.Equal(3 * CallTokens, usage.Used);
        // The owner's use in their other workspace is not in this one, but they are listed as a member. The admin can
        // limit the editor only: not the owner, and not themselves.
        Assert.Collection(
            usage.Members,
            m => Assert.Equal((editorId, 2 * CallTokens, true), (m.UserId!.Value, m.TotalTokens, m.CanSetLimit)),
            m => Assert.Equal((adminId, CallTokens, false), (m.UserId!.Value, m.TotalTokens, m.CanSetLimit)),
            m => Assert.Equal((ownerId, 0L, false), (m.UserId!.Value, m.TotalTokens, m.CanSetLimit)));
        Assert.Equal(HttpStatusCode.NotFound, (await PostWorkspaceUsage(admin, otherWorkspaceId)).StatusCode);
    }

    [Fact]
    public async Task WorkspaceUsage_OtherCollaborators_SeeTheirOwnAndOneCombinedTotal()
    {
        var ownerId = TestUsers.Id($"user_ai_ws_view_owner_{Guid.NewGuid():N}");
        var adminId = TestUsers.Id($"user_ai_ws_view_admin_{Guid.NewGuid():N}");
        var editorId = TestUsers.Id($"user_ai_ws_view_editor_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        using var admin = fixture.CreateClientForUser(adminId);
        using var editor = fixture.CreateClientForUser(editorId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);
        await AddCollaboratorAsync(owner, admin, workspaceId, adminId, WorkspacePermission.Admin);
        await AddCollaboratorAsync(owner, editor, workspaceId, editorId);

        Assert.Equal(HttpStatusCode.OK, (await GenerateName(owner, workspaceId)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await GenerateName(admin, workspaceId)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await GenerateName(editor, workspaceId)).StatusCode);

        var response = await PostWorkspaceUsage(editor, workspaceId);
        var json = await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken);
        var usage = JsonSerializer.Deserialize<AiWorkspaceUsageDto>(json, JsonSerializerOptions.Web);

        Assert.NotNull(usage);
        Assert.False(usage.CanSeeMembers);
        Assert.Equal(3 * CallTokens, usage.Used);
        var own = Assert.Single(usage.Members);
        Assert.Equal((editorId, CallTokens), (own.UserId!.Value, own.TotalTokens));
        Assert.Equal(2 * CallTokens, usage.OthersTokens);
        Assert.Null(own.MonthlyTokenLimit);
        // No one else's id is sent at all.
        Assert.DoesNotContain(ownerId.ToString(), json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(adminId.ToString(), json, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task WorkspaceUsage_ForANonMember_Returns404()
    {
        using var owner = fixture.CreateClientForUser(TestUsers.Id($"user_ai_ws_404_owner_{Guid.NewGuid():N}"));
        using var stranger = fixture.CreateClientForUser(TestUsers.Id($"user_ai_ws_404_other_{Guid.NewGuid():N}"));
        var workspaceId = await CreateAiWorkspaceAsync(owner);

        Assert.Equal(HttpStatusCode.NotFound, (await PostWorkspaceUsage(stranger, workspaceId)).StatusCode);
    }

    [Fact]
    public async Task OverlongPromptOrCardTitle_Returns400_AndIsNotCharged()
    {
        var ownerId = TestUsers.Id($"user_ai_long_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);
        var ct = TestContext.Current.CancellationToken;

        var longPrompt = await owner.PostAsJsonAsync(
            $"/api/ai/name?workspaceId={workspaceId}", new GenerateNamesRequest { Prompt = new string('a', 51) }, ct);
        var longTitle = await owner.PostAsJsonAsync(
            $"/api/ai/description?workspaceId={workspaceId}",
            new GenerateDescriptionRequest { Prompt = "ctx", CardTitle = new string('a', 41) }, ct);

        Assert.Equal(HttpStatusCode.BadRequest, longPrompt.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, longTitle.StatusCode);
        Assert.Equal(0, (await GetUsage(owner)).Pool.Used);
    }

    [Fact]
    public async Task CategoryCall_ReturnsPaletteColouredSuggestions_AndIsCharged()
    {
        var ownerId = TestUsers.Id($"user_ai_category_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);

        var response = await GenerateCategories(owner, workspaceId);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<GenerateCategoriesResponse>(TestContext.Current.CancellationToken);
        var category = Assert.Single(body!.Categories);
        Assert.Equal(FakeNeonAi.CategoryName, category.Name);
        Assert.NotNull(category.ColorTagId);
        Assert.Equal(CallTokens, (await GetUsage(owner)).Pool.Used);
    }

    [Fact]
    public async Task CategorySuggestion_TheWorkspaceAlreadyHas_IsLeftOut()
    {
        var ownerId = TestUsers.Id($"user_ai_category_dup_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);
        var ct = TestContext.Current.CancellationToken;
        (await owner.PostAsJsonAsync(
            $"/api/category?workspaceId={workspaceId}",
            new CategoryRequest { Name = FakeNeonAi.CategoryName.ToUpperInvariant() }, ct)).EnsureSuccessStatusCode();

        var response = await GenerateCategories(owner, workspaceId);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<GenerateCategoriesResponse>(ct);
        Assert.Empty(body!.Categories);
    }

    [Fact]
    public async Task CategoryCall_WithoutManageCategories_IsForbidden_AndIsNotCharged()
    {
        var ownerId = TestUsers.Id($"user_ai_category_owner_{Guid.NewGuid():N}");
        var memberId = TestUsers.Id($"user_ai_category_editor_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        using var member = fixture.CreateClientForUser(memberId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);
        await AddCollaboratorAsync(owner, member, workspaceId, memberId);

        var response = await GenerateCategories(member, workspaceId);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal(0, (await GetUsage(owner)).Pool.Used);
    }

    [Fact]
    public async Task AiTextSuggestionsOff_EveryAiCall_Returns403_AndIsNotCharged()
    {
        var ownerId = TestUsers.Id($"user_ai_off_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        var workspaceId = await CreateAiWorkspaceAsync(owner, aiEnabled: false);

        foreach (var response in new[]
                 {
                     await GenerateName(owner, workspaceId),
                     await GenerateDescription(owner, workspaceId),
                     await GenerateCategories(owner, workspaceId),
                 })
        {
            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
            using var body = JsonDocument.Parse(
                await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
            Assert.Equal(AiEndpoints.AiDisabledCode, body.RootElement.GetProperty("code").GetString());
        }

        Assert.Equal(0, (await GetUsage(owner)).Pool.Used);
    }

    [Theory]
    [InlineData(AiEndpoints.AiInstanceDisabledCode)]
    [InlineData(AiEndpoints.AiNotPermittedCode)]
    public async Task AiOffForEveryoneOrForTheCaller_EveryAiCall_Returns403_AndIsNotCharged(string code)
    {
        var ct = TestContext.Current.CancellationToken;
        var ownerId = TestUsers.Id($"user_ai_denied_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);
        var board = await CreateBoardAsync(owner, workspaceId);

        try
        {
            if (code == AiEndpoints.AiInstanceDisabledCode)
                await fixture.SetAiEnabledAsync(false, ct);
            else
                await fixture.SetPermissionsAsync(ownerId, ai: false, workspaces: true, ct);

            foreach (var response in new[]
                     {
                         await GenerateName(owner, workspaceId),
                         await GenerateDescription(owner, workspaceId),
                         await GenerateCategories(owner, workspaceId),
                         await DraftItems(owner, workspaceId, board.Id),
                     })
            {
                Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
                using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
                Assert.Equal(code, body.RootElement.GetProperty("code").GetString());
            }

            Assert.Equal(0, (await GetUsage(owner)).Pool.Used);
        }
        finally
        {
            await fixture.SetAiEnabledAsync(true, CancellationToken.None);
        }

        // Back on, the workspace's own setting still is too.
        await fixture.SetPermissionsAsync(ownerId, ai: true, workspaces: true, ct);
        Assert.Equal(HttpStatusCode.OK, (await GenerateName(owner, workspaceId)).StatusCode);
    }

    [Fact]
    public async Task ThePermission_IsTheCallers_NotTheWorkspaceOwners()
    {
        var ct = TestContext.Current.CancellationToken;
        var ownerId = TestUsers.Id($"user_ai_perm_owner_{Guid.NewGuid():N}");
        var memberId = TestUsers.Id($"user_ai_perm_member_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        using var member = fixture.CreateClientForUser(memberId);
        var workspaceId = await CreateAiWorkspaceAsync(owner, aiEnabled: false);
        await AddCollaboratorAsync(owner, member, workspaceId, memberId);

        // The owner may not use AI, but still decides whether the others in their workspace do.
        await fixture.SetPermissionsAsync(ownerId, ai: false, workspaces: true, ct);
        Assert.Equal(HttpStatusCode.OK, (await SetAiTextSuggestions(owner, workspaceId, true)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await GenerateName(owner, workspaceId)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await GenerateName(member, workspaceId)).StatusCode);

        await fixture.SetPermissionsAsync(memberId, ai: false, workspaces: true, ct);
        Assert.Equal(HttpStatusCode.Forbidden, (await GenerateName(member, workspaceId)).StatusCode);
    }

    [Fact]
    public async Task OnlyTheOwner_CanTurnAiTextSuggestionsOn()
    {
        var ownerId = TestUsers.Id($"user_ai_toggle_owner_{Guid.NewGuid():N}");
        var adminId = TestUsers.Id($"user_ai_toggle_admin_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        using var admin = fixture.CreateClientForUser(adminId);
        var workspaceId = await CreateAiWorkspaceAsync(owner, aiEnabled: false);
        await AddCollaboratorAsync(owner, admin, workspaceId, adminId, WorkspacePermission.Admin);

        Assert.Equal(HttpStatusCode.Forbidden, (await SetAiTextSuggestions(admin, workspaceId, true)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.PatchAsJsonAsync(
            $"/api/workspacesettings/preferences?workspaceId={workspaceId}",
            new PatchPreferencesRequest { AiContextIncludeRecentItems = true },
            TestContext.Current.CancellationToken)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await GenerateName(admin, workspaceId)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await SetAiTextSuggestions(owner, workspaceId, true)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await GenerateName(admin, workspaceId)).StatusCode);
    }

    [Fact]
    public async Task ItemDraft_MapsCategoriesToIds_SendsTheDefaultContext_AndIsCharged()
    {
        var ownerId = TestUsers.Id($"user_ai_draft_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);
        var ct = TestContext.Current.CancellationToken;
        var categoryResponse = await owner.PostAsJsonAsync(
            $"/api/category?workspaceId={workspaceId}", new CategoryRequest { Name = "Bugs" }, ct);
        var category = await categoryResponse.Content.ReadFromJsonAsync<CategoryDto>(ct);
        var targetBoard = await CreateBoardAsync(owner, workspaceId);
        var otherBoard = await CreateBoardAsync(owner, workspaceId);
        await CreateItemAsync(owner, workspaceId, targetBoard.Id, "Existing item");

        var response = await DraftItems(owner, workspaceId, targetBoard.Id);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<GenerateItemsResponse>(ct);
        Assert.Collection(
            body!.Items,
            first =>
            {
                Assert.Equal(FakeNeonAi.ItemName, first.Name);
                Assert.Equal(category!.Id, first.CategoryId);
            },
            second => Assert.Null(second.CategoryId));

        // Board and category names are on by default; the board's own items are not.
        var context = ItemContext(targetBoard.Name);
        Assert.Equal([otherBoard.Name], context.Boards);
        Assert.Equal(["Bugs"], context.Categories);
        Assert.Empty(context.RecentItems);

        Assert.Equal(CallTokens, (await GetUsage(owner)).Pool.Used);
    }

    [Fact]
    public async Task ItemDraft_FollowsTheOwnersContextSwitches()
    {
        var ownerId = TestUsers.Id($"user_ai_draft_ctx_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);
        var ct = TestContext.Current.CancellationToken;
        (await owner.PostAsJsonAsync(
            $"/api/category?workspaceId={workspaceId}", new CategoryRequest { Name = "Bugs" }, ct)).EnsureSuccessStatusCode();
        var targetBoard = await CreateBoardAsync(owner, workspaceId);
        await CreateBoardAsync(owner, workspaceId);
        await CreateItemAsync(owner, workspaceId, targetBoard.Id, "Older item");
        await CreateItemAsync(owner, workspaceId, targetBoard.Id, "Newer item");
        (await owner.PatchAsJsonAsync(
            $"/api/workspacesettings/preferences?workspaceId={workspaceId}",
            new PatchPreferencesRequest
            {
                AiContextExcludeBoards = true,
                AiContextExcludeCategories = true,
                AiContextIncludeRecentItems = true,
            }, ct)).EnsureSuccessStatusCode();

        var response = await DraftItems(owner, workspaceId, targetBoard.Id);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var context = ItemContext(targetBoard.Name);
        Assert.Empty(context.Boards);
        Assert.Empty(context.Categories);
        Assert.Equal(["Newer item", "Older item"], context.RecentItems);
    }

    [Fact]
    public async Task ItemDraft_ForABoardOfAnotherWorkspace_Returns404_AndIsNotCharged()
    {
        var ownerId = TestUsers.Id($"user_ai_draft_other_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);
        var otherWorkspaceId = await CreateAiWorkspaceAsync(owner);
        var foreignBoard = await CreateBoardAsync(owner, otherWorkspaceId);

        var response = await DraftItems(owner, workspaceId, foreignBoard.Id);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal(0, (await GetUsage(owner)).Pool.Used);
    }

    [Fact]
    public async Task PreferencesSavedBeforeTheContextSwitches_ReadTheirDefaults()
    {
        var ownerId = TestUsers.Id($"user_ai_legacy_prefs_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        var workspaceId = await CreateAiWorkspaceAsync(owner, aiEnabled: false);
        var ct = TestContext.Current.CancellationToken;

        // A row written before the AI preferences existed: none of their keys are in the JSON.
        using (var scope = fixture.Factory.Services.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<DataContext>().Database.ExecuteSqlRawAsync(
                """UPDATE "WorkspaceSettings" SET "Preferences" = CAST({0} AS jsonb) WHERE "WorkspaceId" = {1}""",
                [
                    """{"CardDensity":1,"ColumnLayout":0,"EnableBoardTableView":false,"ExperimentalFeaturesEnabled":false,"WrapColumns":false}""",
                    workspaceId,
                ],
                ct);
        }

        var settings = await owner.GetFromJsonAsync<WorkspaceSettingsDto>(
            $"/api/workspacesettings?workspaceId={workspaceId}", ct);

        // Every AI switch defaults to false, which is what a missing key reads as: AI off, boards and categories in
        // the draft context, recent items out.
        Assert.False(settings!.Preferences.IsAiTextSuggestionsEnabled);
        Assert.False(settings.Preferences.AiContextExcludeBoards);
        Assert.False(settings.Preferences.AiContextExcludeCategories);
        Assert.False(settings.Preferences.AiContextIncludeRecentItems);
    }

    [Fact]
    public async Task TooManyExcludedSuggestions_Returns400_AndIsNotCharged()
    {
        var ownerId = TestUsers.Id($"user_ai_exclude_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);
        var ct = TestContext.Current.CancellationToken;
        List<string?> tooMany = [.. Enumerable.Range(0, AiEndpoints.MaxExcludedSuggestions + 1).Select(i => $"n{i}")];

        var names = await owner.PostAsJsonAsync(
            $"/api/ai/name?workspaceId={workspaceId}",
            new GenerateNamesRequest { Prompt = "x", Exclude = tooMany }, ct);
        var descriptions = await owner.PostAsJsonAsync(
            $"/api/ai/description?workspaceId={workspaceId}",
            new GenerateDescriptionRequest { Prompt = "x", CardTitle = "x", Exclude = tooMany }, ct);

        Assert.Equal(HttpStatusCode.BadRequest, names.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, descriptions.StatusCode);
        Assert.Equal(0, (await GetUsage(owner)).Pool.Used);
    }

    [Fact]
    public async Task ExcludedSuggestionsWithNulls_AreAccepted()
    {
        var ownerId = TestUsers.Id($"user_ai_exclude_null_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);

        var response = await owner.PostAsJsonAsync(
            $"/api/ai/name?workspaceId={workspaceId}",
            new GenerateNamesRequest { Prompt = "x", Exclude = ["Buy milk", null, " "] },
            TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task GetWithPromptInQuery_IsNoLongerServed()
    {
        var ownerId = TestUsers.Id($"user_ai_get_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);

        var response = await owner.GetAsync(
            $"/api/ai/name?workspaceId={workspaceId}&prompt=groceries", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.MethodNotAllowed, response.StatusCode);
        Assert.Equal(0, (await GetUsage(owner)).Pool.Used);
    }

    [Fact]
    public async Task MemberCall_DrawsFromOwnersPool_AndShowsInBothSummaries()
    {
        var ownerId = TestUsers.Id($"user_ai_pool_owner_{Guid.NewGuid():N}");
        var memberId = TestUsers.Id($"user_ai_pool_member_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        using var member = fixture.CreateClientForUser(memberId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);
        await AddCollaboratorAsync(owner, member, workspaceId, memberId);

        Assert.Equal(HttpStatusCode.OK, (await GenerateName(member, workspaceId)).StatusCode);

        var ownerSummary = await GetUsage(owner);
        Assert.Equal(CallTokens, ownerSummary.Pool.Used);
        Assert.Equal(workspaceId, Assert.Single(ownerSummary.Pool.Workspaces).WorkspaceId);
        var used = (await GetWorkspaceUsage(owner, workspaceId)).Members.Where(m => m.TotalTokens > 0);
        Assert.Equal(memberId, Assert.Single(used).UserId);

        var memberSummary = await GetUsage(member);
        Assert.Equal(0, memberSummary.Pool.Used);
        var shared = Assert.Single(memberSummary.SharedPools);
        Assert.Equal(ownerId, shared.OwnerUserId);
        Assert.Equal(CallTokens, shared.TotalTokens);
    }

    [Fact]
    public async Task ExhaustedPool_Returns429_ForOwnerAndMembers()
    {
        var ownerId = TestUsers.Id($"user_ai_full_owner_{Guid.NewGuid():N}");
        var memberId = TestUsers.Id($"user_ai_full_member_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        using var member = fixture.CreateClientForUser(memberId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);
        await AddCollaboratorAsync(owner, member, workspaceId, memberId);

        await SeedCounterAsync(ownerId, ownerId, workspaceId, CurrentPeriod(), KunbordWebApplicationFactory.AiPoolLimit);

        await AssertDeniedAsync(await GenerateName(owner, workspaceId), AiQuotaCheck.PoolExhaustedCode);
        await AssertDeniedAsync(await GenerateName(member, workspaceId), AiQuotaCheck.PoolExhaustedCode);
    }

    [Fact]
    public async Task MemberLimit_DeniesThatMember_OnlyInThatWorkspace()
    {
        var ownerId = TestUsers.Id($"user_ai_cap_owner_{Guid.NewGuid():N}");
        var memberId = TestUsers.Id($"user_ai_cap_member_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        using var member = fixture.CreateClientForUser(memberId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);
        var otherWorkspaceId = await CreateAiWorkspaceAsync(owner);
        await AddCollaboratorAsync(owner, member, workspaceId, memberId);
        await AddCollaboratorAsync(owner, member, otherWorkspaceId, memberId);
        const long limit = 5_000;

        Assert.Equal(HttpStatusCode.OK, (await SetLimit(owner, workspaceId, memberId, limit)).StatusCode);
        // Use in the other workspace doesn't count toward this workspace's limit.
        await SeedCounterAsync(ownerId, memberId, otherWorkspaceId, CurrentPeriod(), limit);
        var before = await GetAllowance(member, workspaceId);
        Assert.True(before.Allowed);
        Assert.Equal(limit, before.Remaining);
        Assert.Equal(limit, before.MonthlyTokenLimit);

        await SeedCounterAsync(ownerId, memberId, workspaceId, CurrentPeriod(), limit);

        await AssertDeniedAsync(await GenerateName(member, workspaceId), AiQuotaCheck.MemberCapReachedCode);
        Assert.Equal(HttpStatusCode.OK, (await GenerateName(member, otherWorkspaceId)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await GenerateName(owner, workspaceId)).StatusCode);
        var after = await GetAllowance(member, workspaceId);
        Assert.False(after.Allowed);
        Assert.Equal(AiQuotaCheck.MemberCapReachedCode, after.Denial);
        Assert.Equal(0, after.Remaining);
        Assert.True((await GetAllowance(member, otherWorkspaceId)).Allowed);

        var ownerView = await GetWorkspaceUsage(owner, workspaceId);
        Assert.Equal(limit, ownerView.Members.Single(m => m.UserId == memberId).MonthlyTokenLimit);
        Assert.Null((await GetWorkspaceUsage(owner, otherWorkspaceId)).Members
            .Single(m => m.UserId == memberId).MonthlyTokenLimit);

        var memberView = await GetWorkspaceUsage(member, workspaceId);
        Assert.Equal(limit, Assert.Single(memberView.Members).MonthlyTokenLimit);

        // Unlimited removes the limit.
        Assert.Equal(HttpStatusCode.OK, (await SetLimit(owner, workspaceId, memberId, null)).StatusCode);
        Assert.True((await GetAllowance(member, workspaceId)).Allowed);
    }

    [Fact]
    public async Task SetLimit_FollowsThePermissionRules()
    {
        var ownerId = TestUsers.Id($"user_ai_rules_owner_{Guid.NewGuid():N}");
        var adminId = TestUsers.Id($"user_ai_rules_admin_{Guid.NewGuid():N}");
        var editorId = TestUsers.Id($"user_ai_rules_editor_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        using var admin = fixture.CreateClientForUser(adminId);
        using var editor = fixture.CreateClientForUser(editorId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);
        await AddCollaboratorAsync(owner, admin, workspaceId, adminId, WorkspacePermission.Admin);
        await AddCollaboratorAsync(owner, editor, workspaceId, editorId);

        Assert.Equal(HttpStatusCode.OK, (await SetLimit(admin, workspaceId, editorId, 10_000)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SetLimit(owner, workspaceId, adminId, 20_000)).StatusCode);

        // Admins can't limit admins, themselves included. (Free allows two collaborators, so one admin here.)
        Assert.Equal(HttpStatusCode.Forbidden, (await SetLimit(admin, workspaceId, adminId, null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await SetLimit(admin, workspaceId, ownerId, 5_000)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await SetLimit(owner, workspaceId, ownerId, 5_000)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await SetLimit(editor, workspaceId, editorId, null)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await SetLimit(owner, workspaceId, editorId, 7_000)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,
            (await SetLimit(owner, workspaceId, TestUsers.Id($"user_ai_rules_none_{Guid.NewGuid():N}"), 5_000)).StatusCode);

        var usage = await GetWorkspaceUsage(owner, workspaceId);
        Assert.Equal(10_000, usage.Members.Single(m => m.UserId == editorId).MonthlyTokenLimit);
        Assert.Equal(20_000, usage.Members.Single(m => m.UserId == adminId).MonthlyTokenLimit);
    }

    [Fact]
    public async Task NobodyLimitsTheOwner_WhoseAccessRowSaysAdmin()
    {
        var ownerId = TestUsers.Id($"user_ai_owner_limit_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);
        var adminId = TestUsers.Id($"user_ai_owner_limit_admin_{Guid.NewGuid():N}");
        using var admin = fixture.CreateClientForUser(adminId);
        await fixture.AddCollaboratorAsync(
            owner, workspaceId, adminId, WorkspacePermission.Admin, TestContext.Current.CancellationToken);

        foreach (var client in (HttpClient[])[owner, admin])
        {
            Assert.Equal(HttpStatusCode.Forbidden, (await SetLimit(client, workspaceId, ownerId, 5_000)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await SetLimit(client, workspaceId, ownerId, null)).StatusCode);
            var row = (await GetWorkspaceUsage(client, workspaceId)).Members.Single(m => m.UserId == ownerId);
            Assert.Equal((false, null), (row.CanSetLimit, row.MonthlyTokenLimit));
        }
        // The owner limits an admin, so it is not the caller who is refused above.
        Assert.Equal(HttpStatusCode.OK, (await SetLimit(owner, workspaceId, adminId, 5_000)).StatusCode);
    }

    [Fact]
    public async Task SetLimit_InAPrivateWorkspace_Returns400()
    {
        var ownerId = TestUsers.Id($"user_ai_private_limit_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        var ct = TestContext.Current.CancellationToken;
        var created = await owner.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = $"AI {Guid.NewGuid():N}"[..24],
        }, ct);
        var workspace = await created.Content.ReadFromJsonAsync<WorkspaceDto>(ct);

        Assert.Equal(HttpStatusCode.BadRequest, (await SetLimit(owner, workspace!.Id, ownerId, 5_000)).StatusCode);
    }

    [Fact]
    public async Task Leaving_RemovesTheLimit_SoRejoiningStartsUnlimited()
    {
        var ownerId = TestUsers.Id($"user_ai_limit_leave_owner_{Guid.NewGuid():N}");
        var memberId = TestUsers.Id($"user_ai_limit_leave_member_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        using var member = fixture.CreateClientForUser(memberId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);
        await AddCollaboratorAsync(owner, member, workspaceId, memberId);
        Assert.Equal(HttpStatusCode.OK, (await SetLimit(owner, workspaceId, memberId, 5_000)).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await member.DeleteAsync(
            $"/api/workspaceaccess/me?workspaceId={workspaceId}", TestContext.Current.CancellationToken)).StatusCode);
        await AddCollaboratorAsync(owner, member, workspaceId, memberId);

        Assert.Null((await GetAllowance(member, workspaceId)).MonthlyTokenLimit);
    }

    [Fact]
    public async Task Allowance_ForANonMember_Returns404()
    {
        using var owner = fixture.CreateClientForUser(TestUsers.Id($"user_ai_allow_owner_{Guid.NewGuid():N}"));
        using var stranger = fixture.CreateClientForUser(TestUsers.Id($"user_ai_allow_other_{Guid.NewGuid():N}"));
        var workspaceId = await CreateAiWorkspaceAsync(owner);

        var response = await stranger.PostAsJsonAsync(
            "/api/ai/allowance",
            new WorkspaceAiUsageRequest { WorkspaceId = workspaceId },
            TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task LastMonthsUsage_DoesNotCountTowardThisMonth()
    {
        var ownerId = TestUsers.Id($"user_ai_month_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);

        await SeedCounterAsync(ownerId, ownerId, workspaceId, CurrentPeriod().AddMonths(-1), KunbordWebApplicationFactory.AiPoolLimit);

        Assert.Equal(HttpStatusCode.OK, (await GenerateName(owner, workspaceId)).StatusCode);
        Assert.Equal(CallTokens, (await GetUsage(owner)).Pool.Used);
    }

    [Fact]
    public async Task DeletingTheWorkspace_KeepsItsUsage()
    {
        var ownerId = TestUsers.Id($"user_ai_delete_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);
        // A user's last workspace cannot be deleted.
        await CreateAiWorkspaceAsync(owner);
        Assert.Equal(HttpStatusCode.OK, (await GenerateName(owner, workspaceId)).StatusCode);

        var delete = await owner.DeleteAsync($"/api/workspace/{workspaceId}", TestContext.Current.CancellationToken);
        Assert.True(delete.IsSuccessStatusCode, $"Delete returned {delete.StatusCode}");

        // The deleted workspace's tokens still count, as one row with no id.
        var summary = await GetUsage(owner);
        Assert.Equal(CallTokens, summary.Pool.Used);
        var row = Assert.Single(summary.Pool.Workspaces);
        Assert.Null(row.WorkspaceId);
        Assert.Equal(CallTokens, row.TotalTokens);
    }

    [Fact]
    public async Task ConcurrentRecords_AllLandInTheCounter()
    {
        var ownerId = TestUsers.Id($"user_ai_concurrent_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);
        var member = new WorkspaceMember(ownerId, workspaceId, ownerId, WorkspacePublicity.Private,
            WorkspacePermission.Owner);
        const int calls = 20;

        await Task.WhenAll(Enumerable.Range(0, calls).Select(async _ =>
        {
            using var scope = fixture.Factory.Services.CreateScope();
            await scope.ServiceProvider.GetRequiredService<IAiQuota>().RecordAsync(
                member, new AiTokenUsage(7, 3), TestContext.Current.CancellationToken);
        }));

        using var verify = fixture.Factory.Services.CreateScope();
        var counter = await verify.ServiceProvider.GetRequiredService<DataContext>().AiUsageCounters
            .AsNoTracking()
            .SingleAsync(c => c.PayerUserId == ownerId, TestContext.Current.CancellationToken);
        Assert.Equal(calls * 7, counter.InputTokens);
        Assert.Equal(calls * 3, counter.OutputTokens);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(0)]
    [InlineData(2)]
    public async Task Purge_KeepsThisMonthAndTheSetNumberBeforeIt_DeletesOlderTotals(int previousMonths)
    {
        var ownerId = TestUsers.Id($"user_ai_purge_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);
        var ct = TestContext.Current.CancellationToken;
        Assert.Equal(HttpStatusCode.OK, (await GenerateName(owner, workspaceId)).StatusCode);

        var thisMonth = CurrentPeriod();
        await SeedCounterAsync(ownerId, ownerId, workspaceId, thisMonth.AddMonths(-1), 10);
        await SeedCounterAsync(ownerId, ownerId, workspaceId, thisMonth.AddMonths(-2), 10);
        await SeedCounterAsync(ownerId, ownerId, workspaceId, thisMonth.AddMonths(-14), 10);

        // Of the three past months above.
        var options = new RetentionOptions { AiUsageMonths = previousMonths };
        Assert.True(await fixture.PurgeAsync((purge, token) => purge.DeleteAiUsageAsync(token), options) >= 3 - previousMonths);

        using var verify = fixture.Factory.Services.CreateScope();
        var periods = await verify.ServiceProvider.GetRequiredService<DataContext>().AiUsageCounters
            .AsNoTracking()
            .Where(c => c.PayerUserId == ownerId)
            .Select(c => c.PeriodStart)
            .OrderByDescending(p => p)
            .ToListAsync(ct);
        Assert.Equal(Enumerable.Range(0, previousMonths + 1).Select(ago => thisMonth.AddMonths(-ago)), periods);
    }

    [Fact]
    public async Task DeletedMembersUsage_StaysInThePool_UnderOneAnonymousRow()
    {
        var ownerId = TestUsers.Id($"user_ai_gone_owner_{Guid.NewGuid():N}");
        var firstId = TestUsers.Id($"user_ai_gone_first_{Guid.NewGuid():N}");
        var secondId = TestUsers.Id($"user_ai_gone_second_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        using var first = fixture.CreateClientForUser(firstId);
        using var second = fixture.CreateClientForUser(secondId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);
        await AddCollaboratorAsync(owner, first, workspaceId, firstId);
        await AddCollaboratorAsync(owner, second, workspaceId, secondId);

        Assert.Equal(HttpStatusCode.OK, (await GenerateName(owner, workspaceId)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await GenerateName(first, workspaceId)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await GenerateName(second, workspaceId)).StatusCode);

        // The second deletion adds to the anonymous row the first one created.
        await DeleteAccountAsync(firstId);
        await DeleteAccountAsync(secondId);
        // Running the deletion again finds nothing left to move.
        await DeleteAccountAsync(secondId);

        Assert.Equal(3 * CallTokens, (await GetUsage(owner)).Pool.Used);
        var summary = await GetWorkspaceUsage(owner, workspaceId);
        Assert.Equal(3 * CallTokens, summary.Used);
        Assert.Equal(CallTokens, summary.Members.Single(m => m.UserId == ownerId).TotalTokens);
        var deleted = summary.Members.Single(m => m.UserId == AiUsageCounter.DeletedAccountsActorId);
        Assert.Equal(2 * CallTokens, deleted.TotalTokens);
        Assert.Equal(2, summary.Members.Count);

        using var scope = fixture.Factory.Services.CreateScope();
        Assert.False(await scope.ServiceProvider.GetRequiredService<DataContext>().AiUsageCounters.AnyAsync(
            c => c.ActorUserId == firstId || c.ActorUserId == secondId, TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task MemberWhoLeft_KeepsTheirTokensInThePool_WithTheirIdWithheld_UntilTheyRejoin()
    {
        var ct = TestContext.Current.CancellationToken;
        var ownerId = TestUsers.Id($"user_ai_left_owner_{Guid.NewGuid():N}");
        var memberId = TestUsers.Id($"user_ai_left_member_{Guid.NewGuid():N}");
        using var owner = fixture.CreateClientForUser(ownerId);
        using var member = fixture.CreateClientForUser(memberId);
        var workspaceId = await CreateAiWorkspaceAsync(owner);
        await AddCollaboratorAsync(owner, member, workspaceId, memberId);

        Assert.Equal(HttpStatusCode.OK, (await GenerateName(owner, workspaceId)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await GenerateName(member, workspaceId)).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent,
            (await member.DeleteAsync($"/api/workspaceaccess/me?workspaceId={workspaceId}", ct)).StatusCode);

        var afterLeaving = await GetWorkspaceUsage(owner, workspaceId);
        Assert.Equal(2 * CallTokens, afterLeaving.Used);
        Assert.Equal(2, afterLeaving.Members.Count);
        Assert.Equal(CallTokens, afterLeaving.Members.Single(m => m.UserId == ownerId).TotalTokens);
        Assert.Equal(CallTokens, afterLeaving.Members.Single(m => m.UserId is null).TotalTokens);
        // The id is only withheld from the summary: the stored row keeps it, so the quota and a rejoin still work.
        Assert.DoesNotContain(afterLeaving.Members, m => m.UserId == memberId);

        await AddCollaboratorAsync(owner, member, workspaceId, memberId);

        var afterRejoining = await GetWorkspaceUsage(owner, workspaceId);
        Assert.Equal(CallTokens, afterRejoining.Members.Single(m => m.UserId == memberId).TotalTokens);
        Assert.DoesNotContain(afterRejoining.Members, m => m.UserId is null);
    }

    private async Task DeleteAccountAsync(Guid userId)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<UserQuery>()
            .DeleteUserAccountAsync(userId, TestContext.Current.CancellationToken);
    }

    private static DateOnly CurrentPeriod() => AiUsagePeriod.StartOf(DateTime.UtcNow);

    private async Task SeedCounterAsync(Guid payerId, Guid actorId, Guid workspaceId, DateOnly period, long tokens)
    {
        using var scope = fixture.Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<DataContext>();
        db.AiUsageCounters.Add(new AiUsageCounter
        {
            PayerUserId = payerId,
            WorkspaceId = workspaceId,
            ActorUserId = actorId,
            PeriodStart = period,
            InputTokens = tokens,
        });
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
    }

    /// <summary>A shared workspace with AI text suggestions turned on, unless <paramref name="aiEnabled"/> is false.</summary>
    private static async Task<Guid> CreateAiWorkspaceAsync(HttpClient owner, bool aiEnabled = true)
    {
        var ct = TestContext.Current.CancellationToken;
        var createResponse = await owner.PostAsJsonAsync("/api/workspace", new CreateWorkspaceRequest
        {
            Name = $"AI {Guid.NewGuid():N}"[..24],
        }, ct);
        createResponse.EnsureSuccessStatusCode();
        var workspace = await createResponse.Content.ReadFromJsonAsync<WorkspaceDto>(ct);
        Assert.NotNull(workspace);

        (await owner.PutAsJsonAsync(
            $"/api/workspace/{workspace.Id}/publicity",
            new ChangeWorkspacePublicityRequest { Publicity = WorkspacePublicity.Shared }, ct)).EnsureSuccessStatusCode();
        if (aiEnabled)
            (await SetAiTextSuggestions(owner, workspace.Id, true)).EnsureSuccessStatusCode();

        return workspace.Id;
    }

    private static Task<HttpResponseMessage> SetAiTextSuggestions(HttpClient client, Guid workspaceId, bool enabled) =>
        client.PatchAsJsonAsync(
            $"/api/workspacesettings/preferences?workspaceId={workspaceId}",
            new PatchPreferencesRequest { IsAiTextSuggestionsEnabled = enabled },
            TestContext.Current.CancellationToken);

    private static async Task AddCollaboratorAsync(
        HttpClient owner,
        HttpClient member,
        Guid workspaceId,
        Guid memberId,
        WorkspacePermission permission = WorkspacePermission.Edit)
    {
        var ct = TestContext.Current.CancellationToken;
        var inviteResponse = await owner.PostAsJsonAsync(
            $"/api/workspaceinvite?workspaceId={workspaceId}", new { }, ct);
        inviteResponse.EnsureSuccessStatusCode();
        var invite = await inviteResponse.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>(ct);
        Assert.NotNull(invite);

        (await member.PostAsJsonAsync(
            "/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, ct))
            .EnsureSuccessStatusCode();
        (await owner.PatchAsJsonAsync(
            $"/api/workspaceaccess?workspaceId={workspaceId}&userId={memberId}",
            new PatchWorkspaceAccessRequest { Permission = permission }, ct)).EnsureSuccessStatusCode();
    }

    private static Task<HttpResponseMessage> GenerateName(HttpClient client, Guid workspaceId) =>
        client.PostAsJsonAsync(
            $"/api/ai/name?workspaceId={workspaceId}",
            new GenerateNamesRequest { Prompt = "groceries" },
            TestContext.Current.CancellationToken);

    private static Task<HttpResponseMessage> GenerateDescription(HttpClient client, Guid workspaceId) =>
        client.PostAsJsonAsync(
            $"/api/ai/description?workspaceId={workspaceId}",
            new GenerateDescriptionRequest { Prompt = "details", CardTitle = "Release" },
            TestContext.Current.CancellationToken);

    private static Task<HttpResponseMessage> GenerateCategories(HttpClient client, Guid workspaceId) =>
        client.PostAsJsonAsync(
            $"/api/ai/categories?workspaceId={workspaceId}",
            new GenerateCategoriesRequest { Prompt = "software project" },
            TestContext.Current.CancellationToken);

    private static Task<HttpResponseMessage> DraftItems(HttpClient client, Guid workspaceId, Guid boardId) =>
        client.PostAsJsonAsync(
            $"/api/ai/items?workspaceId={workspaceId}",
            new GenerateItemsRequest { Prompt = "launch checklist", BoardId = boardId },
            TestContext.Current.CancellationToken);

    /// <summary>The context the fake gateway got for the draft on the board named <paramref name="boardName"/>.</summary>
    private AiWorkspaceContext ItemContext(string boardName) =>
        ((FakeNeonAi)fixture.Factory.Services.GetRequiredService<ICallNeonAi>()).ItemContexts.Values
        .Single(c => c.TargetBoard == boardName);

    /// <summary>A board with a name unique to the test, so its draft context can be found again.</summary>
    private static async Task<BoardDto> CreateBoardAsync(HttpClient client, Guid workspaceId)
    {
        var ct = TestContext.Current.CancellationToken;
        var response = await client.PostAsJsonAsync("/api/board", new CreateBoardRequest
        {
            WorkspaceId = workspaceId,
            Name = $"B{Guid.NewGuid():N}"[..20],
        }, ct);
        response.EnsureSuccessStatusCode();
        var board = await response.Content.ReadFromJsonAsync<BoardDto>(ct);
        Assert.NotNull(board);
        return board;
    }

    private static async Task CreateItemAsync(HttpClient client, Guid workspaceId, Guid boardId, string name) =>
        (await client.PostAsJsonAsync("/api/item", new CreateItemRequest
        {
            Id = Guid.CreateVersion7(),
            Name = name,
            WorkspaceId = workspaceId,
            BoardId = boardId,
        }, TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();

    private static async Task<AiUsageSummaryDto> GetUsage(HttpClient client)
    {
        var summary = await client.GetFromJsonAsync<AiUsageSummaryDto>("/api/ai/usage", TestContext.Current.CancellationToken);
        Assert.NotNull(summary);
        return summary;
    }

    private static Task<HttpResponseMessage> PostWorkspaceUsage(HttpClient client, Guid workspaceId) =>
        client.PostAsJsonAsync(
            "/api/ai/usage/workspace",
            new WorkspaceAiUsageRequest { WorkspaceId = workspaceId },
            TestContext.Current.CancellationToken);

    private static Task<HttpResponseMessage> SetLimit(HttpClient client, Guid workspaceId, Guid userId, long? limit) =>
        client.PutAsJsonAsync(
            "/api/ai/limit",
            new SetAiLimitRequest { WorkspaceId = workspaceId, UserId = userId, MonthlyTokenLimit = limit },
            TestContext.Current.CancellationToken);

    private static async Task<AiAllowanceDto> GetAllowance(HttpClient client, Guid workspaceId)
    {
        var response = await client.PostAsJsonAsync(
            "/api/ai/allowance",
            new WorkspaceAiUsageRequest { WorkspaceId = workspaceId },
            TestContext.Current.CancellationToken);
        response.EnsureSuccessStatusCode();
        var allowance = await response.Content.ReadFromJsonAsync<AiAllowanceDto>(TestContext.Current.CancellationToken);
        Assert.NotNull(allowance);
        return allowance;
    }

    private static async Task<AiWorkspaceUsageDto> GetWorkspaceUsage(HttpClient client, Guid workspaceId)
    {
        var response = await PostWorkspaceUsage(client, workspaceId);
        response.EnsureSuccessStatusCode();
        var usage = await response.Content.ReadFromJsonAsync<AiWorkspaceUsageDto>(TestContext.Current.CancellationToken);
        Assert.NotNull(usage);
        return usage;
    }

    private static async Task AssertDeniedAsync(HttpResponseMessage response, string code)
    {
        Assert.Equal(HttpStatusCode.TooManyRequests, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        Assert.Equal(code, body.RootElement.GetProperty("code").GetString());
    }
}
