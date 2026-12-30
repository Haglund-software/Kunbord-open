namespace backend.Data;

/// <summary>
/// Everything the schema needs that the EF model cannot express, as it is today, in the order to apply it. Every entry is
/// idempotent. The integration-test bootstrap (EnsureCreated) runs this list. A real database gets a new or changed entry
/// only from a new migration, which holds its own copy of the SQL so that it stays the same when the entry changes again
/// (InitialCreate's copies are in <c>Migrations/InitialCreateSql.cs</c>). MigrateCommandTests fails when the two differ.
/// </summary>
public static class DatabaseObjects
{
    public static readonly IReadOnlyList<string> UpSql =
    [
        ItemChainConstraint.UpSql,
        BoardChainConstraint.UpSql,
        BoardMoveFunction.UpSql,
        ItemMoveFunction.UpSql,
        WorkspaceOwnerConstraint.UpSql,
    ];
}
