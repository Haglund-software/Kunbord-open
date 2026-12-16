namespace backend.Data;

/// <summary>
/// SQL for the uniqueness rule on a board's (WorkspaceId, PreviousBoard). Shared by the migration and by the
/// integration-test bootstrap, which builds its schema with EnsureCreated and so never runs migrations.
/// </summary>
public static class BoardChainConstraint
{
    public const string Name = "UK_Boards_WorkspaceId_PreviousBoard";

    private const string LegacyIndexName = "IX_Boards_WorkspaceId_PreviousBoard";

    /// <summary>
    /// Replaces the plain unique index with the same rule as a DEFERRABLE INITIALLY DEFERRED constraint, checked
    /// at commit, so a reorder can pass through a duplicate PreviousBoard. NULLs stay distinct (see the Board
    /// config in <see cref="DataContext"/>). Fails, and rolls the migration back, if a workspace already has two
    /// boards with the same PreviousBoard.
    /// Idempotent, and also converts the index that EnsureCreated builds from the model and the constraint that
    /// the old hand-run make_board_deferrable.sql created.
    /// </summary>
    public static readonly string UpSql = $"""
        ALTER TABLE "Boards" DROP CONSTRAINT IF EXISTS "{Name}";
        DROP INDEX IF EXISTS "{LegacyIndexName}";
        DROP INDEX IF EXISTS "{Name}";
        ALTER TABLE "Boards"
            ADD CONSTRAINT "{Name}" UNIQUE ("WorkspaceId", "PreviousBoard")
            DEFERRABLE INITIALLY DEFERRED;
        """;

    /// <summary>Restores the plain, immediate unique index that existed before.</summary>
    public static readonly string DownSql = $"""
        ALTER TABLE "Boards" DROP CONSTRAINT IF EXISTS "{Name}";
        CREATE UNIQUE INDEX IF NOT EXISTS "{LegacyIndexName}" ON "Boards" ("WorkspaceId", "PreviousBoard");
        """;
}
