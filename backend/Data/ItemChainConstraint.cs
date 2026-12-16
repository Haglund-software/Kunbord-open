namespace backend.Data;

/// <summary>
/// SQL for the uniqueness rule on an item's (BoardId, PreviousItem). Shared by the migration and by the
/// integration-test bootstrap, which builds its schema with EnsureCreated and so never runs migrations.
/// </summary>
public static class ItemChainConstraint
{
    public const string Name = "UK_Items_BoardId_PreviousItem";

    private const string LegacyIndexName = "IX_Items_BoardId_PreviousItem";

    /// <summary>
    /// Replaces the plain unique index (which lets any number of heads share a NULL PreviousItem) with a
    /// DEFERRABLE INITIALLY DEFERRED NULLS NOT DISTINCT constraint: one head per board, checked at commit.
    /// Fails, and rolls the migration back, if a board already has two heads.
    /// Idempotent, and also converts the index that EnsureCreated builds from the model.
    /// </summary>
    public static readonly string UpSql = $"""
        ALTER TABLE "Items" DROP CONSTRAINT IF EXISTS "{Name}";
        DROP INDEX IF EXISTS "{LegacyIndexName}";
        DROP INDEX IF EXISTS "{Name}";
        ALTER TABLE "Items"
            ADD CONSTRAINT "{Name}" UNIQUE NULLS NOT DISTINCT ("BoardId", "PreviousItem")
            DEFERRABLE INITIALLY DEFERRED;
        """;

    /// <summary>Restores the plain, immediate unique index that existed before.</summary>
    public static readonly string DownSql = $"""
        ALTER TABLE "Items" DROP CONSTRAINT IF EXISTS "{Name}";
        CREATE UNIQUE INDEX IF NOT EXISTS "{LegacyIndexName}" ON "Items" ("BoardId", "PreviousItem");
        """;
}
