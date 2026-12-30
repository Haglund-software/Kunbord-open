using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations;

/// <summary>
/// Everyone in a workspace now has exactly one row in WorkspaceAccesses, the owner too, and only Workspaces.OwnerId says who
/// owns it. Before, the owner's row also said Owner, could disagree with OwnerId, and was missing in private workspaces.
/// Existing rows are repaired first. Workspaces whose owner's account is gone are kept as they are (see AddUserReferences).
/// </summary>
public partial class _20261227172214_AddOwnerMemberships : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // Permissions: 0 is Read, 3 is Admin and 4 is Owner, which is no longer stored.
        migrationBuilder.Sql(
            """
            -- The join skips the owners whose account is gone, who can't have a row. An owner's row can say anything, so
            -- an existing one is corrected too.
            INSERT INTO "WorkspaceAccesses" ("UserId", "WorkspaceId", "Permission", "JoinedAt", "EmailInterval")
            SELECT w."OwnerId", w."Id", 3, w."CreatedAt", 0
            FROM "Workspaces" w
            JOIN "AspNetUsers" u ON u."Id" = w."OwnerId"
            ON CONFLICT ("UserId", "WorkspaceId") DO UPDATE SET "Permission" = 3;

            -- Whoever else is marked as the owner could do what an admin can, because the app compared OwnerId as well.
            UPDATE "WorkspaceAccesses" SET "Permission" = 3 WHERE "Permission" = 4;

            -- Read is the only level a link gives.
            UPDATE "WorkspaceInvites" SET "DefaultPermission" = 0 WHERE "DefaultPermission" = 4;

            -- Up to 0.2.0, someone could join at the moment a workspace was made private and keep a row there. It showed them
            -- the workspace in their list, and would let them in if it was shared again. A workspace whose owner is gone keeps
            -- its members: nobody else is left to use it. 0 is Private.
            DELETE FROM "WorkspaceAccesses" a
            USING "Workspaces" w
            JOIN "AspNetUsers" u ON u."Id" = w."OwnerId"
            WHERE w."Id" = a."WorkspaceId" AND w."Publicity" = 0 AND a."UserId" <> w."OwnerId";

            -- After the changes above: the owners keep their settings, and those without a row lose them.
            DELETE FROM "UserWorkspaceSettings" s
            WHERE NOT EXISTS (
              SELECT FROM "WorkspaceAccesses" a WHERE a."UserId" = s."UserId" AND a."WorkspaceId" = s."WorkspaceId");
            """);

        migrationBuilder.DropForeignKey(
            name: "FK_UserWorkspaceSettings_AspNetUsers_UserId",
            table: "UserWorkspaceSettings");

        migrationBuilder.DropForeignKey(
            name: "FK_UserWorkspaceSettings_Workspaces_WorkspaceId",
            table: "UserWorkspaceSettings");

        migrationBuilder.DropCheckConstraint(
            name: "CK_WorkspaceInvites_DefaultPermission",
            table: "WorkspaceInvites");

        migrationBuilder.DropIndex(
            name: "IX_WorkspaceAccesses_WorkspaceId",
            table: "WorkspaceAccesses");

        migrationBuilder.DropCheckConstraint(
            name: "CK_WorkspaceAccesses_Permission",
            table: "WorkspaceAccesses");

        migrationBuilder.DropIndex(
            name: "IX_UserWorkspaceSettings_WorkspaceId",
            table: "UserWorkspaceSettings");

        migrationBuilder.AddCheckConstraint(
            name: "CK_WorkspaceInvites_DefaultPermission",
            table: "WorkspaceInvites",
            sql: "\"DefaultPermission\" IN (0, 1, 2, 3)");

        migrationBuilder.AddCheckConstraint(
            name: "CK_WorkspaceAccesses_Permission",
            table: "WorkspaceAccesses",
            sql: "\"Permission\" IN (0, 1, 2, 3)");

        migrationBuilder.AddForeignKey(
            name: "FK_UserWorkspaceSettings_WorkspaceAccesses_UserId_WorkspaceId",
            table: "UserWorkspaceSettings",
            columns: new[] { "UserId", "WorkspaceId" },
            principalTable: "WorkspaceAccesses",
            principalColumns: new[] { "UserId", "WorkspaceId" },
            onDelete: ReferentialAction.Cascade);

        // A copy of WorkspaceOwnerConstraint. Last, because Postgres refuses to alter a table while a deferred check on it
        // is pending. NOT VALID only when a workspace has no owner's row, which is when the owner's account is gone.
        migrationBuilder.Sql(
            """
            ALTER TABLE "Workspaces"
                ADD CONSTRAINT "FK_Workspaces_WorkspaceAccesses_OwnerId_Id" FOREIGN KEY ("OwnerId", "Id")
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
                ALTER TABLE "Workspaces" VALIDATE CONSTRAINT "FK_Workspaces_WorkspaceAccesses_OwnerId_Id";
              END IF;
            END
            $$;
            """);
    }

    /// <summary>
    /// The schema, and Owner in the owners' rows. The owners of private workspaces keep the rows they got, which the older
    /// version accepts, and the other repaired rows stay repaired.
    /// </summary>
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey(
            name: "FK_Workspaces_WorkspaceAccesses_OwnerId_Id",
            table: "Workspaces");

        migrationBuilder.DropForeignKey(
            name: "FK_UserWorkspaceSettings_WorkspaceAccesses_UserId_WorkspaceId",
            table: "UserWorkspaceSettings");

        migrationBuilder.DropCheckConstraint(
            name: "CK_WorkspaceInvites_DefaultPermission",
            table: "WorkspaceInvites");

        migrationBuilder.DropCheckConstraint(
            name: "CK_WorkspaceAccesses_Permission",
            table: "WorkspaceAccesses");

        migrationBuilder.AddCheckConstraint(
            name: "CK_WorkspaceInvites_DefaultPermission",
            table: "WorkspaceInvites",
            sql: "\"DefaultPermission\" IN (0, 1, 2, 3, 4)");

        migrationBuilder.AddCheckConstraint(
            name: "CK_WorkspaceAccesses_Permission",
            table: "WorkspaceAccesses",
            sql: "\"Permission\" IN (0, 1, 2, 3, 4)");

        migrationBuilder.Sql(
            """
            UPDATE "WorkspaceAccesses" a SET "Permission" = 4
            FROM "Workspaces" w
            WHERE w."Id" = a."WorkspaceId" AND w."OwnerId" = a."UserId";
            """);

        migrationBuilder.CreateIndex(
            name: "IX_WorkspaceAccesses_WorkspaceId",
            table: "WorkspaceAccesses",
            column: "WorkspaceId",
            unique: true,
            filter: "\"Permission\" = 4");

        migrationBuilder.CreateIndex(
            name: "IX_UserWorkspaceSettings_WorkspaceId",
            table: "UserWorkspaceSettings",
            column: "WorkspaceId");

        migrationBuilder.AddForeignKey(
            name: "FK_UserWorkspaceSettings_AspNetUsers_UserId",
            table: "UserWorkspaceSettings",
            column: "UserId",
            principalTable: "AspNetUsers",
            principalColumn: "Id",
            onDelete: ReferentialAction.Cascade);

        migrationBuilder.AddForeignKey(
            name: "FK_UserWorkspaceSettings_Workspaces_WorkspaceId",
            table: "UserWorkspaceSettings",
            column: "WorkspaceId",
            principalTable: "Workspaces",
            principalColumn: "Id",
            onDelete: ReferentialAction.Cascade);
    }
}
