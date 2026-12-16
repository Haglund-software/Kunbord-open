namespace backend.Constants;

/// <summary>
/// The monthly AI token limits an owner or admin can give a member in a workspace. Anything else is refused, and no
/// limit at all is Unlimited. Mirrored by <c>AI_LIMIT_PRESETS</c> in the frontend.
/// </summary>
public static class AiLimitPresets
{
    public static readonly IReadOnlyList<long> Values = [5_000, 10_000, 20_000, 50_000, 100_000];

    public static bool IsValid(long? limit) => limit is null || Values.Contains(limit.Value);
}
