using Npgsql;

namespace backend.Util;

public static class PostgresConcurrency
{
    /// <summary>
    /// True for PostgreSQL serialization failures (40001) and deadlocks (40P01).
    /// </summary>
    public static bool IsSerializationFailure(Exception ex)
    {
        for (var current = ex; current != null; current = current.InnerException)
        {
            if (current is PostgresException pg && pg.SqlState is "40001" or "40P01")
                return true;
        }

        return false;
    }

    /// <summary>
    /// True for any PostgreSQL unique constraint violation (23505).
    /// </summary>
    public static bool IsUniqueViolation(Exception ex)
    {
        for (var current = ex; current != null; current = current.InnerException)
        {
            if (current is PostgresException { SqlState: "23505" })
                return true;
        }

        return false;
    }

    /// <summary>
    /// True for PostgreSQL unique constraint violations (23505) on the given column.
    /// </summary>
    public static bool IsUniqueViolationOnColumn(Exception ex, string columnName)
    {
        for (var current = ex; current != null; current = current.InnerException)
        {
            if (current is not PostgresException { SqlState: "23505" } pg)
                continue;

            if (string.Equals(pg.ColumnName, columnName, StringComparison.OrdinalIgnoreCase))
                return true;

            if (pg.ConstraintName != null
                && pg.ConstraintName.Contains(columnName, StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }

        return false;
    }
}
