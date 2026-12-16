using System;
using backend.Data;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace backend.Migrations;

/// <summary>
/// Hand-edited from the scaffold: EF only scaffolds the model, so the functions and constraints it can't express are run
/// at the end.
/// </summary>
public partial class _20261216111531_InitialCreate : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "AspNetRoles",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                Name = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                NormalizedName = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                ConcurrencyStamp = table.Column<string>(type: "text", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_AspNetRoles", x => x.Id);
            });

        migrationBuilder.CreateTable(
            name: "Colors",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                Name = table.Column<string>(type: "character varying(50)", maxLength: 50, nullable: false),
                HexCode = table.Column<string>(type: "character varying(25)", maxLength: 25, nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Colors", x => x.Id);
            });

        migrationBuilder.CreateTable(
            name: "DataProtectionKeys",
            columns: table => new
            {
                Id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                FriendlyName = table.Column<string>(type: "text", nullable: true),
                Xml = table.Column<string>(type: "text", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_DataProtectionKeys", x => x.Id);
            });

        migrationBuilder.CreateTable(
            name: "Notifications",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                OwnerId = table.Column<Guid>(type: "uuid", nullable: false),
                ActorUserId = table.Column<Guid>(type: "uuid", nullable: true),
                Kind = table.Column<short>(type: "smallint", nullable: false),
                Category = table.Column<short>(type: "smallint", nullable: false),
                EntityId = table.Column<Guid>(type: "uuid", nullable: true),
                CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()"),
                ReadAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                HiddenAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                Data = table.Column<string>(type: "jsonb", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Notifications", x => x.Id);
            });

        migrationBuilder.CreateTable(
            name: "Workspaces",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                OwnerId = table.Column<Guid>(type: "uuid", nullable: false),
                Name = table.Column<string>(type: "text", nullable: false),
                Publicity = table.Column<int>(type: "integer", nullable: false, defaultValue: 0),
                DataKey = table.Column<byte[]>(type: "bytea", nullable: false),
                CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()"),
                UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()")
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Workspaces", x => x.Id);
                table.CheckConstraint("CK_Workspaces_DataKey_WrappedLength", "octet_length(\"DataKey\") = 61");
            });

        migrationBuilder.CreateTable(
            name: "AspNetRoleClaims",
            columns: table => new
            {
                Id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                RoleId = table.Column<Guid>(type: "uuid", nullable: false),
                ClaimType = table.Column<string>(type: "text", nullable: true),
                ClaimValue = table.Column<string>(type: "text", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_AspNetRoleClaims", x => x.Id);
                table.ForeignKey(
                    name: "FK_AspNetRoleClaims_AspNetRoles_RoleId",
                    column: x => x.RoleId,
                    principalTable: "AspNetRoles",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "AspNetUsers",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()"),
                DataKey = table.Column<byte[]>(type: "bytea", nullable: false),
                DisplayName = table.Column<string>(type: "text", nullable: false),
                DisplayNameHash = table.Column<byte[]>(type: "bytea", nullable: false),
                AvatarColorId = table.Column<Guid>(type: "uuid", nullable: true),
                UserName = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                NormalizedUserName = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                Email = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                NormalizedEmail = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                EmailConfirmed = table.Column<bool>(type: "boolean", nullable: false),
                PasswordHash = table.Column<string>(type: "text", nullable: true),
                SecurityStamp = table.Column<string>(type: "text", nullable: true),
                ConcurrencyStamp = table.Column<string>(type: "text", nullable: true),
                PhoneNumber = table.Column<string>(type: "text", nullable: true),
                PhoneNumberConfirmed = table.Column<bool>(type: "boolean", nullable: false),
                TwoFactorEnabled = table.Column<bool>(type: "boolean", nullable: false),
                LockoutEnd = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                LockoutEnabled = table.Column<bool>(type: "boolean", nullable: false),
                AccessFailedCount = table.Column<int>(type: "integer", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_AspNetUsers", x => x.Id);
                table.CheckConstraint("CK_AspNetUsers_DataKey_WrappedLength", "octet_length(\"DataKey\") = 61");
                table.CheckConstraint("CK_AspNetUsers_DisplayNameHash_Length", "octet_length(\"DisplayNameHash\") = 32");
                table.CheckConstraint("CK_AspNetUsers_DisplayName_NotEmpty", "\"DisplayName\" <> ''");
                table.ForeignKey(
                    name: "FK_AspNetUsers_Colors_AvatarColorId",
                    column: x => x.AvatarColorId,
                    principalTable: "Colors",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.SetNull);
            });

        migrationBuilder.CreateTable(
            name: "Boards",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                Name = table.Column<string>(type: "text", nullable: false),
                Description = table.Column<string>(type: "text", nullable: true),
                PreviousBoard = table.Column<Guid>(type: "uuid", nullable: true),
                ColorId = table.Column<Guid>(type: "uuid", nullable: true),
                WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()"),
                UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()")
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Boards", x => x.Id);
                table.ForeignKey(
                    name: "FK_Boards_Colors_ColorId",
                    column: x => x.ColorId,
                    principalTable: "Colors",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.SetNull);
                table.ForeignKey(
                    name: "FK_Boards_Workspaces_WorkspaceId",
                    column: x => x.WorkspaceId,
                    principalTable: "Workspaces",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "Categories",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                Name = table.Column<string>(type: "text", nullable: false),
                WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                ColorTagId = table.Column<Guid>(type: "uuid", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Categories", x => x.Id);
                table.ForeignKey(
                    name: "FK_Categories_Colors_ColorTagId",
                    column: x => x.ColorTagId,
                    principalTable: "Colors",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.SetNull);
                table.ForeignKey(
                    name: "FK_Categories_Workspaces_WorkspaceId",
                    column: x => x.WorkspaceId,
                    principalTable: "Workspaces",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "WorkspaceAccesses",
            columns: table => new
            {
                UserId = table.Column<Guid>(type: "uuid", nullable: false),
                WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                Permission = table.Column<int>(type: "integer", nullable: false),
                JoinedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()")
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_WorkspaceAccesses", x => new { x.UserId, x.WorkspaceId });
                table.ForeignKey(
                    name: "FK_WorkspaceAccesses_Workspaces_WorkspaceId",
                    column: x => x.WorkspaceId,
                    principalTable: "Workspaces",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "WorkspaceArchives",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_WorkspaceArchives", x => x.Id);
                table.ForeignKey(
                    name: "FK_WorkspaceArchives_Workspaces_WorkspaceId",
                    column: x => x.WorkspaceId,
                    principalTable: "Workspaces",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "WorkspaceInvites",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                OwnerId = table.Column<Guid>(type: "uuid", nullable: false),
                WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                DefaultPermission = table.Column<int>(type: "integer", nullable: false),
                Hash = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                Expiration = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                RedeemedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_WorkspaceInvites", x => x.Id);
                table.ForeignKey(
                    name: "FK_WorkspaceInvites_Workspaces_WorkspaceId",
                    column: x => x.WorkspaceId,
                    principalTable: "Workspaces",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "WorkspaceLogs",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                ActorUserId = table.Column<Guid>(type: "uuid", nullable: true),
                SubjectUserId = table.Column<Guid>(type: "uuid", nullable: true),
                Action = table.Column<short>(type: "smallint", nullable: false),
                EntityType = table.Column<short>(type: "smallint", nullable: false),
                EntityId = table.Column<Guid>(type: "uuid", nullable: true),
                Payload = table.Column<string>(type: "text", nullable: false),
                CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()")
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_WorkspaceLogs", x => x.Id);
                table.ForeignKey(
                    name: "FK_WorkspaceLogs_Workspaces_WorkspaceId",
                    column: x => x.WorkspaceId,
                    principalTable: "Workspaces",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "WorkspaceSettings",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                CompletedOnboarding = table.Column<bool>(type: "boolean", nullable: false),
                LogRetentionDays = table.Column<short>(type: "smallint", nullable: false, defaultValue: (short)0),
                CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()"),
                UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()"),
                Preferences = table.Column<string>(type: "jsonb", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_WorkspaceSettings", x => x.Id);
                table.CheckConstraint("CK_WorkspaceSettings_LogRetentionDays", "\"LogRetentionDays\" IN (0, 3, 7, 14, 30)");
                table.ForeignKey(
                    name: "FK_WorkspaceSettings_Workspaces_WorkspaceId",
                    column: x => x.WorkspaceId,
                    principalTable: "Workspaces",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "AiUsageCounters",
            columns: table => new
            {
                PayerUserId = table.Column<Guid>(type: "uuid", nullable: false),
                WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                ActorUserId = table.Column<Guid>(type: "uuid", nullable: false),
                PeriodStart = table.Column<DateOnly>(type: "date", nullable: false),
                InputTokens = table.Column<long>(type: "bigint", nullable: false),
                OutputTokens = table.Column<long>(type: "bigint", nullable: false),
                UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()")
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_AiUsageCounters", x => new { x.PayerUserId, x.PeriodStart, x.WorkspaceId, x.ActorUserId });
                table.ForeignKey(
                    name: "FK_AiUsageCounters_AspNetUsers_PayerUserId",
                    column: x => x.PayerUserId,
                    principalTable: "AspNetUsers",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "AspNetUserClaims",
            columns: table => new
            {
                Id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                UserId = table.Column<Guid>(type: "uuid", nullable: false),
                ClaimType = table.Column<string>(type: "text", nullable: true),
                ClaimValue = table.Column<string>(type: "text", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_AspNetUserClaims", x => x.Id);
                table.ForeignKey(
                    name: "FK_AspNetUserClaims_AspNetUsers_UserId",
                    column: x => x.UserId,
                    principalTable: "AspNetUsers",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "AspNetUserLogins",
            columns: table => new
            {
                LoginProvider = table.Column<string>(type: "text", nullable: false),
                ProviderKey = table.Column<string>(type: "text", nullable: false),
                ProviderDisplayName = table.Column<string>(type: "text", nullable: true),
                UserId = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_AspNetUserLogins", x => new { x.LoginProvider, x.ProviderKey });
                table.ForeignKey(
                    name: "FK_AspNetUserLogins_AspNetUsers_UserId",
                    column: x => x.UserId,
                    principalTable: "AspNetUsers",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "AspNetUserRoles",
            columns: table => new
            {
                UserId = table.Column<Guid>(type: "uuid", nullable: false),
                RoleId = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_AspNetUserRoles", x => new { x.UserId, x.RoleId });
                table.ForeignKey(
                    name: "FK_AspNetUserRoles_AspNetRoles_RoleId",
                    column: x => x.RoleId,
                    principalTable: "AspNetRoles",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_AspNetUserRoles_AspNetUsers_UserId",
                    column: x => x.UserId,
                    principalTable: "AspNetUsers",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "AspNetUserTokens",
            columns: table => new
            {
                UserId = table.Column<Guid>(type: "uuid", nullable: false),
                LoginProvider = table.Column<string>(type: "text", nullable: false),
                Name = table.Column<string>(type: "text", nullable: false),
                Value = table.Column<string>(type: "text", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_AspNetUserTokens", x => new { x.UserId, x.LoginProvider, x.Name });
                table.ForeignKey(
                    name: "FK_AspNetUserTokens_AspNetUsers_UserId",
                    column: x => x.UserId,
                    principalTable: "AspNetUsers",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "UserPreferences",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                OwnerId = table.Column<Guid>(type: "uuid", nullable: false),
                Locale = table.Column<int>(type: "integer", nullable: false, defaultValue: 0),
                Theme = table.Column<int>(type: "integer", nullable: false, defaultValue: 0),
                AnimationsEnabled = table.Column<bool>(type: "boolean", nullable: false, defaultValue: true),
                ShowItemCount = table.Column<bool>(type: "boolean", nullable: false, defaultValue: true),
                ShowBoardDescriptions = table.Column<bool>(type: "boolean", nullable: false, defaultValue: true),
                StripedBoards = table.Column<bool>(type: "boolean", nullable: false, defaultValue: true),
                EnableBoardTableView = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_UserPreferences", x => x.Id);
                table.ForeignKey(
                    name: "FK_UserPreferences_AspNetUsers_OwnerId",
                    column: x => x.OwnerId,
                    principalTable: "AspNetUsers",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "Items",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                Name = table.Column<string>(type: "text", nullable: false),
                Description = table.Column<string>(type: "text", nullable: false),
                Priority = table.Column<int>(type: "integer", nullable: false),
                Variant = table.Column<int>(type: "integer", nullable: false),
                EditCount = table.Column<int>(type: "integer", nullable: false),
                MovedCount = table.Column<int>(type: "integer", nullable: false),
                DifferentBoardCount = table.Column<int>(type: "integer", nullable: false),
                BoardId = table.Column<Guid>(type: "uuid", nullable: false),
                CategoryId = table.Column<Guid>(type: "uuid", nullable: true),
                PreviousItem = table.Column<Guid>(type: "uuid", nullable: true),
                AssigneeUserId = table.Column<Guid>(type: "uuid", nullable: true),
                Props = table.Column<string>(type: "jsonb", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Items", x => x.Id);
                table.ForeignKey(
                    name: "FK_Items_Boards_BoardId",
                    column: x => x.BoardId,
                    principalTable: "Boards",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_Items_Categories_CategoryId",
                    column: x => x.CategoryId,
                    principalTable: "Categories",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.SetNull);
            });

        migrationBuilder.CreateTable(
            name: "AiTokenAllocations",
            columns: table => new
            {
                WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                MemberUserId = table.Column<Guid>(type: "uuid", nullable: false),
                MonthlyTokenLimit = table.Column<long>(type: "bigint", nullable: false),
                UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()")
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_AiTokenAllocations", x => new { x.WorkspaceId, x.MemberUserId });
                table.ForeignKey(
                    name: "FK_AiTokenAllocations_WorkspaceAccesses_MemberUserId_Workspace~",
                    columns: x => new { x.MemberUserId, x.WorkspaceId },
                    principalTable: "WorkspaceAccesses",
                    principalColumns: new[] { "UserId", "WorkspaceId" },
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "ArchivedItems",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                ArchiveId = table.Column<Guid>(type: "uuid", nullable: false),
                Name = table.Column<string>(type: "text", nullable: false),
                Description = table.Column<string>(type: "text", nullable: false),
                Priority = table.Column<int>(type: "integer", nullable: false),
                Variant = table.Column<int>(type: "integer", nullable: false),
                EditCount = table.Column<int>(type: "integer", nullable: false),
                MovedCount = table.Column<int>(type: "integer", nullable: false),
                DifferentBoardCount = table.Column<int>(type: "integer", nullable: false),
                CategoryId = table.Column<Guid>(type: "uuid", nullable: true),
                AssigneeUserId = table.Column<Guid>(type: "uuid", nullable: true),
                SourceBoardName = table.Column<string>(type: "text", nullable: true),
                ArchivedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                ArchivedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                Props = table.Column<string>(type: "jsonb", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_ArchivedItems", x => x.Id);
                table.ForeignKey(
                    name: "FK_ArchivedItems_Categories_CategoryId",
                    column: x => x.CategoryId,
                    principalTable: "Categories",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.SetNull);
                table.ForeignKey(
                    name: "FK_ArchivedItems_WorkspaceArchives_ArchiveId",
                    column: x => x.ArchiveId,
                    principalTable: "WorkspaceArchives",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.InsertData(
            table: "AspNetRoles",
            columns: new[] { "Id", "ConcurrencyStamp", "Name", "NormalizedName" },
            values: new object[,]
            {
                { new Guid("6edd3e6f-109c-4c49-a392-aa2caefa7684"), "36f0ce92-f601-469c-a25b-aeacb9fb3412", "Member", "MEMBER" },
                { new Guid("e64438a6-b1c8-44c8-a9ab-26b66e7e1cdf"), "c89c8aab-a0f7-44dc-be5d-a2a1d1431146", "Owner", "OWNER" }
            });

        migrationBuilder.InsertData(
            table: "Colors",
            columns: new[] { "Id", "HexCode", "Name" },
            values: new object[,]
            {
                { new Guid("019e44cb-41bd-77a3-a94e-71255391c5bc"), "#3498db", "Blue" },
                { new Guid("019e44cb-dd5d-75fa-b653-c436769dc8f8"), "#2ecc71", "Green" },
                { new Guid("019e44cb-fbba-7354-a97c-ec496bb72b93"), "#CC2E8A", "Magenta" },
                { new Guid("019e44cc-17e2-7064-bbe0-3e8234486ed2"), "#e74c3c", "Red" },
                { new Guid("019e44cc-2e17-7f2f-892b-0c7e2db061a7"), "#16a085", "Sea" },
                { new Guid("019e44cc-4d44-7930-bfbb-5a85a289d1bf"), "#7F2BCF", "Purple" },
                { new Guid("019e44cc-6a16-7d1b-af89-bfca04093b47"), "#CCBF2E", "Olive" },
                { new Guid("019e44cf-98c1-786e-bec3-891b90db4a60"), "#7f8c8d", "Gray" },
                { new Guid("019e44cf-c442-766a-b413-10d4853983d0"), "#e67e22", "Orange" },
                { new Guid("019e44d0-3a51-7c8e-9b2f-6d14a7c3e5f2"), "#14b8a6", "Teal" }
            });

        migrationBuilder.CreateIndex(
            name: "IX_AiTokenAllocations_MemberUserId_WorkspaceId",
            table: "AiTokenAllocations",
            columns: new[] { "MemberUserId", "WorkspaceId" });

        migrationBuilder.CreateIndex(
            name: "IX_AiUsageCounters_ActorUserId_PeriodStart",
            table: "AiUsageCounters",
            columns: new[] { "ActorUserId", "PeriodStart" });

        migrationBuilder.CreateIndex(
            name: "IX_ArchivedItems_ArchiveId_ArchivedAt",
            table: "ArchivedItems",
            columns: new[] { "ArchiveId", "ArchivedAt" });

        migrationBuilder.CreateIndex(
            name: "IX_ArchivedItems_CategoryId",
            table: "ArchivedItems",
            column: "CategoryId");

        migrationBuilder.CreateIndex(
            name: "IX_AspNetRoleClaims_RoleId",
            table: "AspNetRoleClaims",
            column: "RoleId");

        migrationBuilder.CreateIndex(
            name: "RoleNameIndex",
            table: "AspNetRoles",
            column: "NormalizedName",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_AspNetUserClaims_UserId",
            table: "AspNetUserClaims",
            column: "UserId");

        migrationBuilder.CreateIndex(
            name: "IX_AspNetUserLogins_UserId",
            table: "AspNetUserLogins",
            column: "UserId");

        migrationBuilder.CreateIndex(
            name: "IX_AspNetUserRoles_SingleOwner",
            table: "AspNetUserRoles",
            column: "RoleId",
            unique: true,
            filter: "\"RoleId\" = 'e64438a6-b1c8-44c8-a9ab-26b66e7e1cdf'");

        migrationBuilder.CreateIndex(
            name: "EmailIndex",
            table: "AspNetUsers",
            column: "NormalizedEmail");

        migrationBuilder.CreateIndex(
            name: "IX_AspNetUsers_AvatarColorId",
            table: "AspNetUsers",
            column: "AvatarColorId");

        migrationBuilder.CreateIndex(
            name: "IX_AspNetUsers_DisplayNameHash",
            table: "AspNetUsers",
            column: "DisplayNameHash",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "UserNameIndex",
            table: "AspNetUsers",
            column: "NormalizedUserName",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_Boards_ColorId",
            table: "Boards",
            column: "ColorId");

        migrationBuilder.CreateIndex(
            name: "UK_Boards_WorkspaceId_PreviousBoard",
            table: "Boards",
            columns: new[] { "WorkspaceId", "PreviousBoard" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_Categories_ColorTagId",
            table: "Categories",
            column: "ColorTagId");

        migrationBuilder.CreateIndex(
            name: "IX_Categories_WorkspaceId",
            table: "Categories",
            column: "WorkspaceId");

        migrationBuilder.CreateIndex(
            name: "IX_Items_CategoryId",
            table: "Items",
            column: "CategoryId");

        migrationBuilder.CreateIndex(
            name: "UK_Items_BoardId_PreviousItem",
            table: "Items",
            columns: new[] { "BoardId", "PreviousItem" },
            unique: true)
            .Annotation("Npgsql:NullsDistinct", false);

        migrationBuilder.CreateIndex(
            name: "IX_Notifications_CreatedAt",
            table: "Notifications",
            column: "CreatedAt");

        migrationBuilder.CreateIndex(
            name: "IX_Notifications_HiddenAt",
            table: "Notifications",
            column: "HiddenAt",
            filter: "\"HiddenAt\" IS NOT NULL");

        migrationBuilder.CreateIndex(
            name: "IX_Notifications_OwnerId_CreatedAt",
            table: "Notifications",
            columns: new[] { "OwnerId", "CreatedAt", "Id" },
            descending: new[] { false, true, true });

        migrationBuilder.CreateIndex(
            name: "IX_UserPreferences_OwnerId",
            table: "UserPreferences",
            column: "OwnerId",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_WorkspaceAccesses_WorkspaceId",
            table: "WorkspaceAccesses",
            column: "WorkspaceId",
            unique: true,
            filter: "\"Permission\" = 4");

        migrationBuilder.CreateIndex(
            name: "IX_WorkspaceAccesses_WorkspaceId_UserId",
            table: "WorkspaceAccesses",
            columns: new[] { "WorkspaceId", "UserId" });

        migrationBuilder.CreateIndex(
            name: "IX_WorkspaceArchives_WorkspaceId",
            table: "WorkspaceArchives",
            column: "WorkspaceId",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_WorkspaceInvites_Expiration",
            table: "WorkspaceInvites",
            column: "Expiration");

        migrationBuilder.CreateIndex(
            name: "IX_WorkspaceInvites_WorkspaceId",
            table: "WorkspaceInvites",
            column: "WorkspaceId");

        migrationBuilder.CreateIndex(
            name: "IX_WorkspaceLogs_WorkspaceId_CreatedAt",
            table: "WorkspaceLogs",
            columns: new[] { "WorkspaceId", "CreatedAt", "Id" },
            descending: new[] { false, true, true });

        migrationBuilder.CreateIndex(
            name: "IX_WorkspaceSettings_WorkspaceId",
            table: "WorkspaceSettings",
            column: "WorkspaceId",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_Workspaces_OwnerId",
            table: "Workspaces",
            column: "OwnerId");

        foreach (var sql in DatabaseObjects.UpSql)
            migrationBuilder.Sql(sql);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "AiTokenAllocations");

        migrationBuilder.DropTable(
            name: "AiUsageCounters");

        migrationBuilder.DropTable(
            name: "ArchivedItems");

        migrationBuilder.DropTable(
            name: "AspNetRoleClaims");

        migrationBuilder.DropTable(
            name: "AspNetUserClaims");

        migrationBuilder.DropTable(
            name: "AspNetUserLogins");

        migrationBuilder.DropTable(
            name: "AspNetUserRoles");

        migrationBuilder.DropTable(
            name: "AspNetUserTokens");

        migrationBuilder.DropTable(
            name: "DataProtectionKeys");

        migrationBuilder.DropTable(
            name: "Items");

        migrationBuilder.DropTable(
            name: "Notifications");

        migrationBuilder.DropTable(
            name: "UserPreferences");

        migrationBuilder.DropTable(
            name: "WorkspaceInvites");

        migrationBuilder.DropTable(
            name: "WorkspaceLogs");

        migrationBuilder.DropTable(
            name: "WorkspaceSettings");

        migrationBuilder.DropTable(
            name: "WorkspaceAccesses");

        migrationBuilder.DropTable(
            name: "WorkspaceArchives");

        migrationBuilder.DropTable(
            name: "AspNetRoles");

        migrationBuilder.DropTable(
            name: "Boards");

        migrationBuilder.DropTable(
            name: "Categories");

        migrationBuilder.DropTable(
            name: "AspNetUsers");

        migrationBuilder.DropTable(
            name: "Workspaces");

        migrationBuilder.DropTable(
            name: "Colors");
    }
}
