using System.Collections.Concurrent;
using backend.Features;
using backend.Models;

namespace backend.Tests.Integration.Fixtures;

/// <summary>Stands in for the Neon AI Gateway: fixed suggestions, each call costing <see cref="Usage"/>.</summary>
internal sealed class FakeNeonAi : ICallNeonAi
{
    public static readonly AiTokenUsage Usage = new(100, 50);

    public const string CategoryName = "Fake category";

    public const string ItemName = "Fake item";

    /// <summary>A category no workspace has, so the endpoint must drop it.</summary>
    public const string UnknownCategory = "No such category";

    /// <summary>The context of each item draft, by workspace name (unique per test), for tests to inspect.</summary>
    public ConcurrentDictionary<string, AiWorkspaceContext> ItemContexts { get; } = new();

    public Task<AiSuggestions<string>> GenerateNamesAsync(
        string prompt,
        WorkspaceLocale locale,
        IReadOnlyList<string> exclude,
        CancellationToken ct = default) =>
        Task.FromResult(new AiSuggestions<string>(["Fake name"], Usage));

    public Task<AiSuggestions<string>> GenerateDescriptionsAsync(
        string prompt,
        string cardTitle,
        WorkspaceLocale locale,
        IReadOnlyList<string> exclude,
        CancellationToken ct = default) =>
        Task.FromResult(new AiSuggestions<string>(["Fake description"], Usage));

    public Task<AiSuggestions<AiCategorySuggestion>> GenerateCategoriesAsync(
        string prompt,
        IReadOnlyList<ColorDto> palette,
        WorkspaceLocale locale,
        IReadOnlyList<string> exclude,
        CancellationToken ct = default) =>
        Task.FromResult(new AiSuggestions<AiCategorySuggestion>(
            [new AiCategorySuggestion(CategoryName, palette.FirstOrDefault()?.Id)],
            Usage));

    /// <summary>One draft in the context's first category (if any), one in a category that does not exist.</summary>
    public Task<AiSuggestions<AiItemDraft>> GenerateItemsAsync(
        string prompt,
        AiWorkspaceContext context,
        WorkspaceLocale locale,
        IReadOnlyList<string> exclude,
        CancellationToken ct = default)
    {
        ItemContexts[context.WorkspaceName] = context;
        return Task.FromResult(new AiSuggestions<AiItemDraft>(
            [
                new AiItemDraft(ItemName, "Fake details", context.Categories.FirstOrDefault()),
                new AiItemDraft(ItemName + " 2", string.Empty, UnknownCategory),
            ],
            Usage));
    }
}
