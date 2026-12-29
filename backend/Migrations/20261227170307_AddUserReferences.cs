using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations;

/// <summary>
/// Foreign keys from everything that names an account to the account, checks on the enums with a fixed set of values, and
/// one instance role per account. Only the app's own code kept these right before, so rows that break them are repaired
/// first. Nothing here updates AspNetUsers: that checks every constraint, and accounts from before EncryptEmails still
/// have readable emails until MigrateCommand encrypts them, after the migrations.
/// </summary>
public partial class _20261227170307_AddUserReferences : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // Accounts that no longer exist: what belonged to them goes, and everything else forgets them, as when an account
        // is deleted.
        migrationBuilder.Sql(
            """
            DELETE FROM "WorkspaceAccesses" a
            WHERE NOT EXISTS (SELECT FROM "AspNetUsers" u WHERE u."Id" = a."UserId");

            DELETE FROM "WorkspaceInvites" i
            WHERE NOT EXISTS (SELECT FROM "AspNetUsers" u WHERE u."Id" = i."OwnerId");

            DELETE FROM "Notifications" n
            WHERE NOT EXISTS (SELECT FROM "AspNetUsers" u WHERE u."Id" = n."OwnerId");

            UPDATE "Notifications" n SET "ActorUserId" = NULL
            WHERE n."ActorUserId" IS NOT NULL
              AND NOT EXISTS (SELECT FROM "AspNetUsers" u WHERE u."Id" = n."ActorUserId");

            UPDATE "Items" i SET "AssigneeUserId" = NULL
            WHERE i."AssigneeUserId" IS NOT NULL
              AND NOT EXISTS (SELECT FROM "AspNetUsers" u WHERE u."Id" = i."AssigneeUserId");

            UPDATE "ArchivedItems" i SET "AssigneeUserId" = NULL
            WHERE i."AssigneeUserId" IS NOT NULL
              AND NOT EXISTS (SELECT FROM "AspNetUsers" u WHERE u."Id" = i."AssigneeUserId");

            UPDATE "ArchivedItems" i SET "ArchivedByUserId" = NULL
            WHERE i."ArchivedByUserId" IS NOT NULL
              AND NOT EXISTS (SELECT FROM "AspNetUsers" u WHERE u."Id" = i."ArchivedByUserId");

            UPDATE "WorkspaceLogs" l SET "ActorUserId" = NULL
            WHERE l."ActorUserId" IS NOT NULL
              AND NOT EXISTS (SELECT FROM "AspNetUsers" u WHERE u."Id" = l."ActorUserId");

            UPDATE "WorkspaceLogs" l SET "SubjectUserId" = NULL
            WHERE l."SubjectUserId" IS NOT NULL
              AND NOT EXISTS (SELECT FROM "AspNetUsers" u WHERE u."Id" = l."SubjectUserId");
            """);

        // Numbers the enums don't have. A permission becomes the lowest one, Read, and the rest their default.
        migrationBuilder.Sql(
            """
            UPDATE "Items" SET "Priority" = 0 WHERE "Priority" NOT IN (0, 1, 2, 3, 4, 5);
            UPDATE "ArchivedItems" SET "Priority" = 0 WHERE "Priority" NOT IN (0, 1, 2, 3, 4, 5);
            UPDATE "Workspaces" SET "Publicity" = 0 WHERE "Publicity" NOT IN (0, 1);
            UPDATE "WorkspaceAccesses" SET "Permission" = 0 WHERE "Permission" NOT IN (0, 1, 2, 3, 4);
            UPDATE "WorkspaceInvites" SET "DefaultPermission" = 0 WHERE "DefaultPermission" NOT IN (0, 1, 2, 3, 4);
            UPDATE "UserPreferences" SET "Locale" = 0 WHERE "Locale" NOT IN (0, 1);
            UPDATE "UserPreferences" SET "Theme" = 0 WHERE "Theme" NOT IN (0, 1, 2);
            -- The time of the last email is null while emails are off.
            UPDATE "WorkspaceAccesses" SET "EmailInterval" = 0, "LastNotificationEmailAt" = NULL
            WHERE "EmailInterval" NOT IN (0, 1, 6, 24, 72, 168, 720);
            """);

        // An account with several roles keeps the highest: Owner, then Admin, then Member.
        migrationBuilder.Sql(
            """
            DELETE FROM "AspNetUserRoles" r
            USING (
              SELECT "UserId", "RoleId", row_number() OVER (PARTITION BY "UserId" ORDER BY
                       CASE "RoleId"
                         WHEN 'e64438a6-b1c8-44c8-a9ab-26b66e7e1cdf' THEN 1
                         WHEN 'c6f1b8e2-5d0a-4e57-9b7c-2f4a83d1e960' THEN 2
                         ELSE 3
                       END, "RoleId") AS "Rank"
              FROM "AspNetUserRoles"
            ) ranked
            WHERE ranked."Rank" > 1 AND ranked."UserId" = r."UserId" AND ranked."RoleId" = r."RoleId";
            """);

        migrationBuilder.AddCheckConstraint(
            name: "CK_Workspaces_Publicity",
            table: "Workspaces",
            sql: "\"Publicity\" IN (0, 1)");

        migrationBuilder.CreateIndex(
            name: "IX_WorkspaceLogs_ActorUserId",
            table: "WorkspaceLogs",
            column: "ActorUserId",
            filter: "\"ActorUserId\" IS NOT NULL");

        migrationBuilder.CreateIndex(
            name: "IX_WorkspaceLogs_SubjectUserId",
            table: "WorkspaceLogs",
            column: "SubjectUserId",
            filter: "\"SubjectUserId\" IS NOT NULL");

        migrationBuilder.CreateIndex(
            name: "IX_WorkspaceInvites_OwnerId",
            table: "WorkspaceInvites",
            column: "OwnerId");

        migrationBuilder.AddCheckConstraint(
            name: "CK_WorkspaceInvites_DefaultPermission",
            table: "WorkspaceInvites",
            sql: "\"DefaultPermission\" IN (0, 1, 2, 3, 4)");

        migrationBuilder.AddCheckConstraint(
            name: "CK_WorkspaceAccesses_EmailInterval",
            table: "WorkspaceAccesses",
            sql: "\"EmailInterval\" IN (0, 1, 6, 24, 72, 168, 720)");

        migrationBuilder.AddCheckConstraint(
            name: "CK_WorkspaceAccesses_Permission",
            table: "WorkspaceAccesses",
            sql: "\"Permission\" IN (0, 1, 2, 3, 4)");

        migrationBuilder.AddCheckConstraint(
            name: "CK_UserPreferences_Locale",
            table: "UserPreferences",
            sql: "\"Locale\" IN (0, 1)");

        migrationBuilder.AddCheckConstraint(
            name: "CK_UserPreferences_Theme",
            table: "UserPreferences",
            sql: "\"Theme\" IN (0, 1, 2)");

        migrationBuilder.CreateIndex(
            name: "IX_Notifications_ActorUserId",
            table: "Notifications",
            column: "ActorUserId",
            filter: "\"ActorUserId\" IS NOT NULL");

        migrationBuilder.CreateIndex(
            name: "IX_Items_AssigneeUserId",
            table: "Items",
            column: "AssigneeUserId",
            filter: "\"AssigneeUserId\" IS NOT NULL");

        migrationBuilder.AddCheckConstraint(
            name: "CK_Items_Priority",
            table: "Items",
            sql: "\"Priority\" IN (0, 1, 2, 3, 4, 5)");

        migrationBuilder.CreateIndex(
            name: "IX_AspNetUserRoles_UserId",
            table: "AspNetUserRoles",
            column: "UserId",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_ArchivedItems_ArchivedByUserId",
            table: "ArchivedItems",
            column: "ArchivedByUserId",
            filter: "\"ArchivedByUserId\" IS NOT NULL");

        migrationBuilder.CreateIndex(
            name: "IX_ArchivedItems_AssigneeUserId",
            table: "ArchivedItems",
            column: "AssigneeUserId",
            filter: "\"AssigneeUserId\" IS NOT NULL");

        migrationBuilder.AddCheckConstraint(
            name: "CK_ArchivedItems_Priority",
            table: "ArchivedItems",
            sql: "\"Priority\" IN (0, 1, 2, 3, 4, 5)");

        migrationBuilder.AddForeignKey(
            name: "FK_ArchivedItems_AspNetUsers_ArchivedByUserId",
            table: "ArchivedItems",
            column: "ArchivedByUserId",
            principalTable: "AspNetUsers",
            principalColumn: "Id",
            onDelete: ReferentialAction.SetNull);

        migrationBuilder.AddForeignKey(
            name: "FK_ArchivedItems_AspNetUsers_AssigneeUserId",
            table: "ArchivedItems",
            column: "AssigneeUserId",
            principalTable: "AspNetUsers",
            principalColumn: "Id",
            onDelete: ReferentialAction.SetNull);

        migrationBuilder.AddForeignKey(
            name: "FK_Items_AspNetUsers_AssigneeUserId",
            table: "Items",
            column: "AssigneeUserId",
            principalTable: "AspNetUsers",
            principalColumn: "Id",
            onDelete: ReferentialAction.SetNull);

        migrationBuilder.AddForeignKey(
            name: "FK_Notifications_AspNetUsers_ActorUserId",
            table: "Notifications",
            column: "ActorUserId",
            principalTable: "AspNetUsers",
            principalColumn: "Id",
            onDelete: ReferentialAction.SetNull);

        migrationBuilder.AddForeignKey(
            name: "FK_Notifications_AspNetUsers_OwnerId",
            table: "Notifications",
            column: "OwnerId",
            principalTable: "AspNetUsers",
            principalColumn: "Id",
            onDelete: ReferentialAction.Cascade);

        migrationBuilder.AddForeignKey(
            name: "FK_WorkspaceAccesses_AspNetUsers_UserId",
            table: "WorkspaceAccesses",
            column: "UserId",
            principalTable: "AspNetUsers",
            principalColumn: "Id",
            onDelete: ReferentialAction.Cascade);

        migrationBuilder.AddForeignKey(
            name: "FK_WorkspaceInvites_AspNetUsers_OwnerId",
            table: "WorkspaceInvites",
            column: "OwnerId",
            principalTable: "AspNetUsers",
            principalColumn: "Id",
            onDelete: ReferentialAction.Cascade);

        migrationBuilder.AddForeignKey(
            name: "FK_WorkspaceLogs_AspNetUsers_ActorUserId",
            table: "WorkspaceLogs",
            column: "ActorUserId",
            principalTable: "AspNetUsers",
            principalColumn: "Id",
            onDelete: ReferentialAction.SetNull);

        migrationBuilder.AddForeignKey(
            name: "FK_WorkspaceLogs_AspNetUsers_SubjectUserId",
            table: "WorkspaceLogs",
            column: "SubjectUserId",
            principalTable: "AspNetUsers",
            principalColumn: "Id",
            onDelete: ReferentialAction.SetNull);

        // By hand, for NOT VALID: a workspace whose owner is gone still holds people's work, so it is neither deleted nor
        // allowed to stop the migration. Every write is checked from here on, and with no such workspace, which is the
        // normal case, the key is as valid as the others.
        migrationBuilder.Sql(
            """
            ALTER TABLE "Workspaces" ADD CONSTRAINT "FK_Workspaces_AspNetUsers_OwnerId"
            FOREIGN KEY ("OwnerId") REFERENCES "AspNetUsers" ("Id") ON DELETE RESTRICT
            NOT VALID;

            DO $$
            DECLARE
              ownerless bigint;
            BEGIN
              SELECT count(*) INTO ownerless FROM "Workspaces" w
              WHERE NOT EXISTS (SELECT FROM "AspNetUsers" u WHERE u."Id" = w."OwnerId");

              IF ownerless = 0 THEN
                ALTER TABLE "Workspaces" VALIDATE CONSTRAINT "FK_Workspaces_AspNetUsers_OwnerId";
              ELSE
                RAISE WARNING '% workspace(s) belong to an account that no longer exists. They are kept as they are.', ownerless;
              END IF;
            END
            $$;
            """);
    }

    /// <summary>Only the schema: the repaired rows stay repaired.</summary>
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey(
            name: "FK_ArchivedItems_AspNetUsers_ArchivedByUserId",
            table: "ArchivedItems");

        migrationBuilder.DropForeignKey(
            name: "FK_ArchivedItems_AspNetUsers_AssigneeUserId",
            table: "ArchivedItems");

        migrationBuilder.DropForeignKey(
            name: "FK_Items_AspNetUsers_AssigneeUserId",
            table: "Items");

        migrationBuilder.DropForeignKey(
            name: "FK_Notifications_AspNetUsers_ActorUserId",
            table: "Notifications");

        migrationBuilder.DropForeignKey(
            name: "FK_Notifications_AspNetUsers_OwnerId",
            table: "Notifications");

        migrationBuilder.DropForeignKey(
            name: "FK_WorkspaceAccesses_AspNetUsers_UserId",
            table: "WorkspaceAccesses");

        migrationBuilder.DropForeignKey(
            name: "FK_WorkspaceInvites_AspNetUsers_OwnerId",
            table: "WorkspaceInvites");

        migrationBuilder.DropForeignKey(
            name: "FK_WorkspaceLogs_AspNetUsers_ActorUserId",
            table: "WorkspaceLogs");

        migrationBuilder.DropForeignKey(
            name: "FK_WorkspaceLogs_AspNetUsers_SubjectUserId",
            table: "WorkspaceLogs");

        migrationBuilder.DropForeignKey(
            name: "FK_Workspaces_AspNetUsers_OwnerId",
            table: "Workspaces");

        migrationBuilder.DropCheckConstraint(
            name: "CK_Workspaces_Publicity",
            table: "Workspaces");

        migrationBuilder.DropIndex(
            name: "IX_WorkspaceLogs_ActorUserId",
            table: "WorkspaceLogs");

        migrationBuilder.DropIndex(
            name: "IX_WorkspaceLogs_SubjectUserId",
            table: "WorkspaceLogs");

        migrationBuilder.DropIndex(
            name: "IX_WorkspaceInvites_OwnerId",
            table: "WorkspaceInvites");

        migrationBuilder.DropCheckConstraint(
            name: "CK_WorkspaceInvites_DefaultPermission",
            table: "WorkspaceInvites");

        migrationBuilder.DropCheckConstraint(
            name: "CK_WorkspaceAccesses_EmailInterval",
            table: "WorkspaceAccesses");

        migrationBuilder.DropCheckConstraint(
            name: "CK_WorkspaceAccesses_Permission",
            table: "WorkspaceAccesses");

        migrationBuilder.DropCheckConstraint(
            name: "CK_UserPreferences_Locale",
            table: "UserPreferences");

        migrationBuilder.DropCheckConstraint(
            name: "CK_UserPreferences_Theme",
            table: "UserPreferences");

        migrationBuilder.DropIndex(
            name: "IX_Notifications_ActorUserId",
            table: "Notifications");

        migrationBuilder.DropIndex(
            name: "IX_Items_AssigneeUserId",
            table: "Items");

        migrationBuilder.DropCheckConstraint(
            name: "CK_Items_Priority",
            table: "Items");

        migrationBuilder.DropIndex(
            name: "IX_AspNetUserRoles_UserId",
            table: "AspNetUserRoles");

        migrationBuilder.DropIndex(
            name: "IX_ArchivedItems_ArchivedByUserId",
            table: "ArchivedItems");

        migrationBuilder.DropIndex(
            name: "IX_ArchivedItems_AssigneeUserId",
            table: "ArchivedItems");

        migrationBuilder.DropCheckConstraint(
            name: "CK_ArchivedItems_Priority",
            table: "ArchivedItems");
    }
}
