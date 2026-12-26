using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations;

/// <summary>
/// The backend deletes expired data itself now (<see cref="backend.Jobs.RetentionPurge"/>), so the functions that the
/// old jobs/ app called go. The grants to its role go with them.
/// </summary>
public partial class _20261226201716_DropPurgeFunctions : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // IF EXISTS: a new database never had them, because InitialCreate runs today's DatabaseObjects.
        migrationBuilder.Sql(
            """
            DROP FUNCTION IF EXISTS public.purge_workspace_logs(int);
            DROP FUNCTION IF EXISTS public.purge_notifications(int);
            DROP FUNCTION IF EXISTS public.purge_workspace_invites(int);
            DROP FUNCTION IF EXISTS public.purge_ai_usage_counters(int);
            """);
    }

    /// <summary>Nothing to undo: no version of the backend calls the functions, only jobs/ did.</summary>
    protected override void Down(MigrationBuilder migrationBuilder)
    {
    }
}
