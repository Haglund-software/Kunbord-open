namespace backend.Data;

/// <summary>
/// Everything the schema needs that the EF model cannot express, in the order to apply it. Every entry is
/// idempotent. InitialCreate runs them all, and so does the integration-test bootstrap (EnsureCreated). A database that
/// already ran InitialCreate only gets a new or changed entry from a new migration that runs that entry's SQL.
/// </summary>
public static class DatabaseObjects
{
    public static readonly IReadOnlyList<string> UpSql =
    [
        ItemChainConstraint.UpSql,
        BoardChainConstraint.UpSql,
        BoardMoveFunction.UpSql,
        ItemMoveFunction.UpSql,
        WorkspaceLogPurge.UpSql,
        NotificationPurge.UpSql,
        WorkspaceInvitePurge.UpSql,
        AiUsageCounterPurge.UpSql,
    ];
}
