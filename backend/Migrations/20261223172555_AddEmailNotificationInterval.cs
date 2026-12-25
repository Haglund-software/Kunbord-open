using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations;

/// <inheritdoc />
public partial class _20261223172555_AddEmailNotificationInterval : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<short>(
            name: "EmailInterval",
            table: "WorkspaceAccesses",
            type: "smallint",
            nullable: false,
            defaultValue: (short)0);

        migrationBuilder.AddColumn<DateTime>(
            name: "LastNotificationEmailAt",
            table: "WorkspaceAccesses",
            type: "timestamp with time zone",
            nullable: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "EmailInterval",
            table: "WorkspaceAccesses");

        migrationBuilder.DropColumn(
            name: "LastNotificationEmailAt",
            table: "WorkspaceAccesses");
    }
}
