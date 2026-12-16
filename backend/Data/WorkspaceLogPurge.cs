namespace backend.Data;

/// <summary>
/// SQL for <c>public.purge_workspace_logs()</c>, which deletes log rows older than each workspace's retention.
/// Shared by the migration and by the integration-test bootstrap, which builds its schema with
/// EnsureCreated and so never runs migrations.
/// </summary>
public static class WorkspaceLogPurge
{
    /// <summary>The database role jobs/ connects as. Created manually; it may execute this function only.</summary>
    public const string JobsRole = "kunbord_jobs";

    /// <summary>
    /// SECURITY DEFINER runs the function with the owner's (migration user's) rights; the fixed search_path
    /// stops anyone from swapping in their own objects with the same names. Retention 0 gives a cutoff of
    /// now(), which deletes everything for that workspace ("logging off"). The batched loop limits how long
    /// each DELETE holds locks and how much WAL it writes at once. Idempotent.
    /// </summary>
    public static readonly string UpSql = $"""
        CREATE OR REPLACE FUNCTION public.purge_workspace_logs(p_batch int DEFAULT 5000)
        RETURNS bigint
        LANGUAGE plpgsql
        SECURITY DEFINER
        SET search_path = public, pg_temp
        AS $$
        DECLARE v_total bigint := 0; v_n bigint;
        BEGIN
          LOOP
            DELETE FROM "WorkspaceLogs" l
            WHERE l.ctid IN (
              SELECT l2.ctid FROM "WorkspaceLogs" l2
              JOIN "WorkspaceSettings" s ON s."WorkspaceId" = l2."WorkspaceId"
              WHERE l2."CreatedAt" < now() - make_interval(days => s."LogRetentionDays")
              LIMIT p_batch);
            GET DIAGNOSTICS v_n = ROW_COUNT;
            v_total := v_total + v_n;
            EXIT WHEN v_n < p_batch;
          END LOOP;
          RETURN v_total;
        END $$;

        REVOKE ALL ON FUNCTION public.purge_workspace_logs(int) FROM PUBLIC;

        -- Grant only if the role already exists, so this also runs on local and fresh databases.
        DO $$
        BEGIN
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '{JobsRole}') THEN
            GRANT EXECUTE ON FUNCTION public.purge_workspace_logs(int) TO {JobsRole};
          END IF;
        END $$;
        """;

    public const string DownSql = "DROP FUNCTION IF EXISTS public.purge_workspace_logs(int);";
}
