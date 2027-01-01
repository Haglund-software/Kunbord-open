using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations;

/// <inheritdoc />
public partial class _20261231160138_AddEmailsOnIndex : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateIndex(
            name: "IX_WorkspaceAccesses_EmailsOn",
            table: "WorkspaceAccesses",
            column: "UserId",
            filter: "\"EmailInterval\" <> 0");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "IX_WorkspaceAccesses_EmailsOn",
            table: "WorkspaceAccesses");
    }
}
