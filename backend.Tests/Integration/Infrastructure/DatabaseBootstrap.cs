using backend.Data;
using Microsoft.EntityFrameworkCore;

namespace backend.Tests.Integration.Infrastructure;

public static class DatabaseBootstrap
{
    public static async Task InitializeAsync(string connectionString, CancellationToken ct = default)
    {
        var options = new DbContextOptionsBuilder<DataContext>()
            .UseNpgsql(connectionString, o => o.SetPostgresVersion(17, 7))
            .Options;

        await using var context = new DataContext(options);

        // Also seeds the default colors (HasData).
        await context.Database.EnsureCreatedAsync(ct);

        // EnsureCreated skips migrations; apply what the model cannot express, as production has it.
        foreach (var sql in DatabaseObjects.UpSql)
            await context.Database.ExecuteSqlRawAsync(sql, ct);
    }
}
