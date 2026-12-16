namespace backend.Data;

/// <summary>
/// SQL for <c>public.purge_notifications()</c>, which deletes dismissed notifications after
/// <see cref="HiddenRetentionDays"/> and every notification after <see cref="RetentionDays"/>, read or not.
/// Installed like <see cref="WorkspaceLogPurge"/>: by a migration, and by the integration-test bootstrap.
/// </summary>
public static class NotificationPurge
{
    /// <summary>Days a dismissed notification is kept after <c>HiddenAt</c>. Nothing reads hidden rows.</summary>
    public const int HiddenRetentionDays = 7;

    /// <summary>Days any notification is kept after <c>CreatedAt</c>. The bell shows only the newest 50 anyway.</summary>
    public const int RetentionDays = 90;

    /// <summary>
    /// Same shape as <see cref="WorkspaceLogPurge.UpSql"/>. The OR can use IX_Notifications_HiddenAt and
    /// IX_Notifications_CreatedAt; IX_Notifications_OwnerId_CreatedAt leads with OwnerId, so it cannot serve a
    /// purge across all owners. The periods are baked into the function: changing one needs a new migration
    /// that runs this again. Idempotent.
    /// </summary>
    public static readonly string UpSql = $"""
        CREATE OR REPLACE FUNCTION public.purge_notifications(p_batch int DEFAULT 5000)
        RETURNS bigint
        LANGUAGE plpgsql
        SECURITY DEFINER
        SET search_path = public, pg_temp
        AS $$
        DECLARE v_total bigint := 0; v_n bigint;
        BEGIN
          LOOP
            DELETE FROM "Notifications" n
            WHERE n.ctid IN (
              SELECT n2.ctid FROM "Notifications" n2
              WHERE n2."HiddenAt" < now() - make_interval(days => {HiddenRetentionDays})
                 OR n2."CreatedAt" < now() - make_interval(days => {RetentionDays})
              LIMIT p_batch);
            GET DIAGNOSTICS v_n = ROW_COUNT;
            v_total := v_total + v_n;
            EXIT WHEN v_n < p_batch;
          END LOOP;
          RETURN v_total;
        END $$;

        REVOKE ALL ON FUNCTION public.purge_notifications(int) FROM PUBLIC;

        -- Grant only if the role already exists, so this also runs on local and fresh databases.
        DO $$
        BEGIN
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '{WorkspaceLogPurge.JobsRole}') THEN
            GRANT EXECUTE ON FUNCTION public.purge_notifications(int) TO {WorkspaceLogPurge.JobsRole};
          END IF;
        END $$;
        """;

    public const string DownSql = "DROP FUNCTION IF EXISTS public.purge_notifications(int);";
}
