using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace backend.Migrations;

/// <inheritdoc />
public partial class _20270101144209_AddWorkspaceIcons : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<Guid>(
            name: "ColorId",
            table: "Workspaces",
            type: "uuid",
            nullable: true);

        migrationBuilder.AddColumn<int>(
            name: "Icon",
            table: "Workspaces",
            type: "integer",
            nullable: true);

        migrationBuilder.InsertData(
            table: "Colors",
            columns: new[] { "Id", "HexCode", "Name" },
            values: new object[,]
            {
                { new Guid("01a2d1b2-57a7-7f22-9722-557e036b4ddd"), "#facc15", "Yellow" },
                { new Guid("01a2d1b2-57a7-7f22-9722-557fcc9e48bb"), "#f472b6", "Pink" },
                { new Guid("01a2d1b2-57a7-7f22-9722-5580ab31ac43"), "#22d3ee", "Cyan" },
                { new Guid("01a2d1b2-57a7-7f22-9722-55812a21deda"), "#2563eb", "Cobalt" },
                { new Guid("01a2d1b2-57a7-7f22-9722-558220b7cd46"), "#a3e635", "Lime" },
                { new Guid("01a2d1b2-57a7-7f22-9722-5583428de82a"), "#8d5a3b", "Brown" },
                { new Guid("01a2d1b2-57a7-7f22-9722-55840b546fe5"), "#be123c", "Crimson" },
                { new Guid("01a2d1b2-57a7-7f22-9722-55854241e998"), "#1e7a3c", "Forest" }
            });

        migrationBuilder.CreateIndex(
            name: "IX_Workspaces_ColorId",
            table: "Workspaces",
            column: "ColorId");

        migrationBuilder.AddCheckConstraint(
            name: "CK_Workspaces_Icon",
            table: "Workspaces",
            sql: "\"Icon\" IN (2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17)");

        migrationBuilder.AddForeignKey(
            name: "FK_Workspaces_Colors_ColorId",
            table: "Workspaces",
            column: "ColorId",
            principalTable: "Colors",
            principalColumn: "Id",
            onDelete: ReferentialAction.SetNull);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey(
            name: "FK_Workspaces_Colors_ColorId",
            table: "Workspaces");

        migrationBuilder.DropIndex(
            name: "IX_Workspaces_ColorId",
            table: "Workspaces");

        migrationBuilder.DropCheckConstraint(
            name: "CK_Workspaces_Icon",
            table: "Workspaces");

        migrationBuilder.DeleteData(
            table: "Colors",
            keyColumn: "Id",
            keyValue: new Guid("01a2d1b2-57a7-7f22-9722-557e036b4ddd"));

        migrationBuilder.DeleteData(
            table: "Colors",
            keyColumn: "Id",
            keyValue: new Guid("01a2d1b2-57a7-7f22-9722-557fcc9e48bb"));

        migrationBuilder.DeleteData(
            table: "Colors",
            keyColumn: "Id",
            keyValue: new Guid("01a2d1b2-57a7-7f22-9722-5580ab31ac43"));

        migrationBuilder.DeleteData(
            table: "Colors",
            keyColumn: "Id",
            keyValue: new Guid("01a2d1b2-57a7-7f22-9722-55812a21deda"));

        migrationBuilder.DeleteData(
            table: "Colors",
            keyColumn: "Id",
            keyValue: new Guid("01a2d1b2-57a7-7f22-9722-558220b7cd46"));

        migrationBuilder.DeleteData(
            table: "Colors",
            keyColumn: "Id",
            keyValue: new Guid("01a2d1b2-57a7-7f22-9722-5583428de82a"));

        migrationBuilder.DeleteData(
            table: "Colors",
            keyColumn: "Id",
            keyValue: new Guid("01a2d1b2-57a7-7f22-9722-55840b546fe5"));

        migrationBuilder.DeleteData(
            table: "Colors",
            keyColumn: "Id",
            keyValue: new Guid("01a2d1b2-57a7-7f22-9722-55854241e998"));

        migrationBuilder.DropColumn(
            name: "ColorId",
            table: "Workspaces");

        migrationBuilder.DropColumn(
            name: "Icon",
            table: "Workspaces");
    }
}
