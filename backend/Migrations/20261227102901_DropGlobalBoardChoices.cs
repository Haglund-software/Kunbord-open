using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations;

/// <summary>
/// What boards show is chosen per workspace now. AddUserWorkspaceSettings copied everyone's choices there, and always runs
/// before this.
/// </summary>
public partial class _20261227102901_DropGlobalBoardChoices : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "EnableBoardTableView",
            table: "UserPreferences");

        migrationBuilder.DropColumn(
            name: "ShowBoardDescriptions",
            table: "UserPreferences");

        migrationBuilder.DropColumn(
            name: "ShowItemCount",
            table: "UserPreferences");

        migrationBuilder.DropColumn(
            name: "StripedBoards",
            table: "UserPreferences");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name: "EnableBoardTableView",
            table: "UserPreferences",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.AddColumn<bool>(
            name: "ShowBoardDescriptions",
            table: "UserPreferences",
            type: "boolean",
            nullable: false,
            defaultValue: true);

        migrationBuilder.AddColumn<bool>(
            name: "ShowItemCount",
            table: "UserPreferences",
            type: "boolean",
            nullable: false,
            defaultValue: true);

        migrationBuilder.AddColumn<bool>(
            name: "StripedBoards",
            table: "UserPreferences",
            type: "boolean",
            nullable: false,
            defaultValue: true);
    }
}
