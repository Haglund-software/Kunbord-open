using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations;

/// <summary>
/// What boards show was one choice per user for every workspace, in UserPreferences. It is now one per user and
/// workspace, so everyone's choice is copied to each workspace they own or are a member of.
/// </summary>
public partial class _20261227102252_AddUserWorkspaceSettings : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "UserWorkspaceSettings",
            columns: table => new
            {
                UserId = table.Column<Guid>(type: "uuid", nullable: false),
                WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                ShowItemCount = table.Column<bool>(type: "boolean", nullable: false),
                ShowBoardDescriptions = table.Column<bool>(type: "boolean", nullable: false),
                StripedBoards = table.Column<bool>(type: "boolean", nullable: false),
                ShowBoardTableSwitch = table.Column<bool>(type: "boolean", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_UserWorkspaceSettings", x => new { x.UserId, x.WorkspaceId });
                table.ForeignKey(
                    name: "FK_UserWorkspaceSettings_AspNetUsers_UserId",
                    column: x => x.UserId,
                    principalTable: "AspNetUsers",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_UserWorkspaceSettings_Workspaces_WorkspaceId",
                    column: x => x.WorkspaceId,
                    principalTable: "Workspaces",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name: "IX_UserWorkspaceSettings_WorkspaceId",
            table: "UserWorkspaceSettings",
            column: "WorkspaceId");

        // Only where someone changed something: no row means the defaults, which are the same as before. The owner of a
        // private workspace can lack an access row, so owners come from Workspaces.
        migrationBuilder.Sql(
            """
            INSERT INTO "UserWorkspaceSettings"
              ("UserId", "WorkspaceId", "ShowItemCount", "ShowBoardDescriptions", "StripedBoards", "ShowBoardTableSwitch")
            SELECT p."OwnerId", m."WorkspaceId",
                   p."ShowItemCount", p."ShowBoardDescriptions", p."StripedBoards", p."EnableBoardTableView"
            FROM "UserPreferences" p
            JOIN (
              SELECT "OwnerId" AS "UserId", "Id" AS "WorkspaceId" FROM "Workspaces"
              UNION
              SELECT "UserId", "WorkspaceId" FROM "WorkspaceAccesses"
            ) m ON m."UserId" = p."OwnerId"
            WHERE NOT p."ShowItemCount" OR NOT p."ShowBoardDescriptions" OR NOT p."StripedBoards"
               OR p."EnableBoardTableView";
            """);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "UserWorkspaceSettings");
    }
}
