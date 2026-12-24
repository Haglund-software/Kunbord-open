using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations;

/// <inheritdoc />
public partial class _20261224220121_EncryptEmails : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "EmailIndex",
            table: "AspNetUsers");

        migrationBuilder.AlterColumn<string>(
            name: "Email",
            table: "AspNetUsers",
            type: "text",
            maxLength: -1,
            nullable: true,
            oldClrType: typeof(string),
            oldType: "character varying(256)",
            oldMaxLength: 256,
            oldNullable: true);

        migrationBuilder.CreateIndex(
            name: "EmailIndex",
            table: "AspNetUsers",
            column: "NormalizedEmail",
            unique: true);

        // By hand, for NOT VALID: the accounts in the table still have readable emails, which MigrateCommand encrypts
        // right after the migrations. Every write is checked from here on.
        migrationBuilder.Sql(
            """
            ALTER TABLE "AspNetUsers" ADD CONSTRAINT "CK_AspNetUsers_Email_Encrypted"
            CHECK (strpos("Email", '@') = 0 AND strpos("NormalizedEmail", '@') = 0 AND strpos("UserName", '@') = 0 AND strpos("NormalizedUserName", '@') = 0)
            NOT VALID;
            """);
    }

    /// <summary>
    /// Only the schema: SQL can't decrypt, so an older version finds no account by its email afterwards. Restore a
    /// backup to go back.
    /// </summary>
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "EmailIndex",
            table: "AspNetUsers");

        migrationBuilder.DropCheckConstraint(
            name: "CK_AspNetUsers_Email_Encrypted",
            table: "AspNetUsers");

        migrationBuilder.AlterColumn<string>(
            name: "Email",
            table: "AspNetUsers",
            type: "character varying(256)",
            maxLength: 256,
            nullable: true,
            oldClrType: typeof(string),
            oldType: "text",
            oldMaxLength: -1,
            oldNullable: true);

        migrationBuilder.CreateIndex(
            name: "EmailIndex",
            table: "AspNetUsers",
            column: "NormalizedEmail");
    }
}
