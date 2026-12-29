namespace backend.Data;

/// <summary>
/// SQL for the rule that a workspace's owner is one of its members: (OwnerId, Id) refers to the owner's row in
/// WorkspaceAccesses. So that row can't be removed while they own the workspace, and only a member can become the owner.
/// See <see cref="DatabaseObjects"/>.
/// </summary>
/// <remarks>
/// Not in the EF model, because the two tables refer to each other: with both keys there, SaveChanges refuses to add a
/// workspace together with its owner's row ("circular dependency").
/// </remarks>
public static class WorkspaceOwnerConstraint
{
    public const string Name = "FK_Workspaces_WorkspaceAccesses_OwnerId_Id";

    /// <summary>
    /// Checked at commit, since a workspace is inserted before its owner's row and deleted together with it. A migration
    /// that has written to either table can therefore not alter them afterwards in the same transaction: Postgres refuses
    /// while a check is pending.
    /// NOT VALID, like the key to the account, while a workspace belongs to an account that no longer exists: that one has
    /// no owner's row, and every other write is checked all the same. Idempotent.
    /// </summary>
    public const string UpSql = $"""
        ALTER TABLE "Workspaces" DROP CONSTRAINT IF EXISTS "{Name}";
        ALTER TABLE "Workspaces"
            ADD CONSTRAINT "{Name}" FOREIGN KEY ("OwnerId", "Id")
            REFERENCES "WorkspaceAccesses" ("UserId", "WorkspaceId")
            DEFERRABLE INITIALLY DEFERRED
            NOT VALID;

        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT FROM "Workspaces" w
            WHERE NOT EXISTS (
              SELECT FROM "WorkspaceAccesses" a WHERE a."UserId" = w."OwnerId" AND a."WorkspaceId" = w."Id")
          ) THEN
            ALTER TABLE "Workspaces" VALIDATE CONSTRAINT "{Name}";
          END IF;
        END
        $$;
        """;
}
