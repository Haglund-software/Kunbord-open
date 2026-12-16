namespace backend.Data;

/// <summary>
/// SQL for <c>public.purge_ai_usage_counters()</c>, which deletes monthly AI usage totals older than the previous
/// month. Only the current month is read (the quota check and the AI usage tab); the previous month is kept for
/// questions right after the reset. Installed like <see cref="WorkspaceLogPurge"/>: by a migration, and by the
/// integration-test bootstrap.
/// </summary>
public static class AiUsageCounterPurge
{
    /// <summary>Months kept before the current one.</summary>
    public const int PreviousMonthsKept = 1;

    /// <summary>
    /// Same shape as <see cref="NotificationPurge.UpSql"/>. No index serves <c>PeriodStart</c> alone, but the table
    /// holds one row per payer and person for at most two months, so the scan is small. Months are UTC, like
    /// <c>AiUsagePeriod</c>. Idempotent.
    /// </summary>
    public static readonly string UpSql = $"""
        CREATE OR REPLACE FUNCTION public.purge_ai_usage_counters(p_batch int DEFAULT 5000)
        RETURNS bigint
        LANGUAGE plpgsql
        SECURITY DEFINER
        SET search_path = public, pg_temp
        AS $$
        DECLARE
          v_total bigint := 0;
          v_n bigint;
          v_oldest_kept date := (date_trunc('month', now() AT TIME ZONE 'UTC')
                                 - make_interval(months => {PreviousMonthsKept}))::date;
        BEGIN
          LOOP
            DELETE FROM "AiUsageCounters" c
            WHERE c.ctid IN (
              SELECT c2.ctid FROM "AiUsageCounters" c2
              WHERE c2."PeriodStart" < v_oldest_kept
              LIMIT p_batch);
            GET DIAGNOSTICS v_n = ROW_COUNT;
            v_total := v_total + v_n;
            EXIT WHEN v_n < p_batch;
          END LOOP;
          RETURN v_total;
        END $$;

        REVOKE ALL ON FUNCTION public.purge_ai_usage_counters(int) FROM PUBLIC;

        -- Grant only if the role already exists, so this also runs on local and fresh databases.
        DO $$
        BEGIN
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '{WorkspaceLogPurge.JobsRole}') THEN
            GRANT EXECUTE ON FUNCTION public.purge_ai_usage_counters(int) TO {WorkspaceLogPurge.JobsRole};
          END IF;
        END $$;
        """;

    public const string DownSql = "DROP FUNCTION IF EXISTS public.purge_ai_usage_counters(int);";
}
