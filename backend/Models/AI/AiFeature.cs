namespace backend.Models;

/// <summary>What an AI call was for. Only logged on failure; usage is counted per person and month, not per call.</summary>
public enum AiFeature
{
    ItemName,
    ItemDescription,
    Category,
    ItemDraft,
}
