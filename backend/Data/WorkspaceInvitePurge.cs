namespace backend.Data;

/// <summary>
/// SQL for <c>public.purge_workspace_invites()</c>, which deletes invite links <see cref="RetentionDays"/> after
/// their expiration, used or not. Installed like <see cref="WorkspaceLogPurge"/>: by a migration, and by the
/// integration-test bootstrap.
/// </summary>
public static class WorkspaceInvitePurge
{
    /// <summary>
    /// Days an invite is kept after <c>Expiration</c>, so the invites tab still shows recent used and expired
    /// links. A link can only be redeemed before it expires, so this also covers redeemed links.
    /// </summary>
    public const int RetentionDays = 7;

    /// <summary>
    /// Same shape as <see cref="WorkspaceLogPurge.UpSql"/>; uses IX_WorkspaceInvites_Expiration. The period is
    /// baked into the function: changing it needs a new migration that runs this again. Idempotent.
    /// </summary>
    public static readonly string UpSql = $"""
        CREATE OR REPLACE FUNCTION public.purge_workspace_invites(p_batch int DEFAULT 5000)
        RETURNS bigint
        LANGUAGE plpgsql
        SECURITY DEFINER
        SET search_path = public, pg_temp
        AS $$
        DECLARE v_total bigint := 0; v_n bigint;
        BEGIN
          LOOP
            DELETE FROM "WorkspaceInvites" i
            WHERE i.ctid IN (
              SELECT i2.ctid FROM "WorkspaceInvites" i2
              WHERE i2."Expiration" < now() - make_interval(days => {RetentionDays})
              LIMIT p_batch);
            GET DIAGNOSTICS v_n = ROW_COUNT;
            v_total := v_total + v_n;
            EXIT WHEN v_n < p_batch;
          END LOOP;
          RETURN v_total;
        END $$;

        REVOKE ALL ON FUNCTION public.purge_workspace_invites(int) FROM PUBLIC;

        -- Grant only if the role already exists, so this also runs on local and fresh databases.
        DO $$
        BEGIN
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '{WorkspaceLogPurge.JobsRole}') THEN
            GRANT EXECUTE ON FUNCTION public.purge_workspace_invites(int) TO {WorkspaceLogPurge.JobsRole};
          END IF;
        END $$;
        """;

    public const string DownSql = "DROP FUNCTION IF EXISTS public.purge_workspace_invites(int);";
}
