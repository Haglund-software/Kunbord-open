using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations;

/// <inheritdoc />
public partial class _20261231121042_AddNotificationEmailRetry : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<short>(
            name: "FailedEmails",
            table: "WorkspaceAccesses",
            type: "smallint",
            nullable: false,
            defaultValue: (short)0);

        migrationBuilder.AddColumn<DateTime>(
            name: "RetryEmailAt",
            table: "WorkspaceAccesses",
            type: "timestamp with time zone",
            nullable: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "FailedEmails",
            table: "WorkspaceAccesses");

        migrationBuilder.DropColumn(
            name: "RetryEmailAt",
            table: "WorkspaceAccesses");
    }
}
