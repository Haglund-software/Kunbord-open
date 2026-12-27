using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations;

/// <summary>
/// The Admin role, what each account may do on the whole instance, and the switch that turns AI off for everyone.
/// Accounts that exist already keep what they could do: AI and creating workspaces. A new account starts without AI.
/// </summary>
public partial class _20261227145029_AddGlobalPermissions : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name: "CanCreateWorkspaces",
            table: "AspNetUsers",
            type: "boolean",
            nullable: false,
            defaultValue: true);

        migrationBuilder.AddColumn<bool>(
            name: "CanUseAi",
            table: "AspNetUsers",
            type: "boolean",
            nullable: false,
            defaultValue: true);

        // The default above fills the accounts that exist, and this one is for new accounts. Not an UPDATE: that checks
        // every constraint, and accounts from before EncryptEmails still have readable emails until MigrateCommand
        // encrypts them, after the migrations.
        migrationBuilder.AlterColumn<bool>(
            name: "CanUseAi",
            table: "AspNetUsers",
            type: "boolean",
            nullable: false,
            defaultValue: false,
            oldClrType: typeof(bool),
            oldType: "boolean",
            oldDefaultValue: true);

        migrationBuilder.CreateTable(
            name: "InstanceSettings",
            columns: table => new
            {
                Id = table.Column<short>(type: "smallint", nullable: false),
                AiEnabled = table.Column<bool>(type: "boolean", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_InstanceSettings", x => x.Id);
                table.CheckConstraint("CK_InstanceSettings_SingleRow", "\"Id\" = 1");
            });

        migrationBuilder.InsertData(
            table: "AspNetRoles",
            columns: new[] { "Id", "ConcurrencyStamp", "Name", "NormalizedName" },
            values: new object[] { new Guid("c6f1b8e2-5d0a-4e57-9b7c-2f4a83d1e960"), "8d2b7f4e-1c93-4a6b-8e05-7b9f3c61da28", "Admin", "ADMIN" });

        migrationBuilder.InsertData(
            table: "InstanceSettings",
            columns: new[] { "Id", "AiEnabled" },
            values: new object[] { (short)1, true });
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "InstanceSettings");

        // Deleting the role would delete the Admins' role rows with it.
        migrationBuilder.Sql(
            """
            UPDATE "AspNetUserRoles" SET "RoleId" = '6edd3e6f-109c-4c49-a392-aa2caefa7684'
            WHERE "RoleId" = 'c6f1b8e2-5d0a-4e57-9b7c-2f4a83d1e960';
            """);

        migrationBuilder.DeleteData(
            table: "AspNetRoles",
            keyColumn: "Id",
            keyValue: new Guid("c6f1b8e2-5d0a-4e57-9b7c-2f4a83d1e960"));

        migrationBuilder.DropColumn(
            name: "CanCreateWorkspaces",
            table: "AspNetUsers");

        migrationBuilder.DropColumn(
            name: "CanUseAi",
            table: "AspNetUsers");
    }
}
