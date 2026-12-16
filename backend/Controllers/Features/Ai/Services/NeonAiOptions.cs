namespace backend.Features;

/// <summary>
/// Neon AI Gateway settings under the <c>NeonAi</c> section. The base URL and bearer token are read from
/// <c>NEON_AI_GATEWAY_BASE_URL</c> and <c>NEON_AI_GATEWAY_TOKEN</c> in HttpClientSetup, like the other API keys.
/// </summary>
public sealed class NeonAiOptions
{
    public const string SectionName = "NeonAi";

    /// <summary>Gateway model ID. Required: there is no default, so set it per environment.</summary>
    public string Model { get; set; } = string.Empty;

    public double Temperature { get; set; } = 0.4;

    /// <summary>
    /// Sent as <c>reasoning_effort</c>. "none" turns thinking off: suggestions are short JSON answers, and the
    /// max_tokens caps in CallNeonAi leave no room for a reasoning model to think first. Empty leaves the field
    /// out, for a model that rejects it.
    /// </summary>
    public string ReasoningEffort { get; set; } = "none";

    public int NameSuggestionCount { get; set; } = 3;

    /// <summary>One by default: descriptions are slow to compare side by side, so the UI offers "try another" instead.</summary>
    public int DescriptionSuggestionCount { get; set; } = 1;

    public int CategorySuggestionCount { get; set; } = 5;

    public int ItemDraftCount { get; set; } = 5;

    /// <summary>
    /// Timeout for one attempt at the gateway; a timed-out attempt is not retried. Clamped to stay under
    /// <see cref="backend.Startup.HttpClientSetup.AiTotalTimeout"/>, which bounds all attempts together.
    /// </summary>
    public int TimeoutSeconds { get; set; } = 25;
}
