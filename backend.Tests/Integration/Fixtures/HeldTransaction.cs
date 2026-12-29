using Npgsql;
using Xunit;

namespace backend.Tests.Integration.Fixtures;

/// <summary>
/// An open transaction that holds its locks until the test commits it, so a test decides who wins a race. Rolled back when
/// disposed without a commit.
/// </summary>
public sealed class HeldTransaction(string connectionString, NpgsqlConnection connection, NpgsqlTransaction transaction)
    : IAsyncDisposable
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(10);

    /// <summary>
    /// Returns once the database makes <paramref name="work"/> wait for this transaction. Fails if it never does. With
    /// <paramref name="sessions"/> 2, someone else already waits for it, and the work may wait for them instead.
    /// </summary>
    public async Task WaitUntilItBlocksAsync(Task work, int sessions = 1)
    {
        var ct = TestContext.Current.CancellationToken;
        await using var dataSource = NpgsqlDataSource.Create(connectionString);
        await using var command = dataSource.CreateCommand(
            """
            WITH RECURSIVE waiting AS (
              SELECT $1::int AS pid
              UNION
              SELECT a.pid FROM pg_stat_activity a JOIN waiting w ON w.pid = ANY(pg_blocking_pids(a.pid)))
            SELECT count(*) > $2 FROM waiting
            """);
        command.Parameters.Add(new NpgsqlParameter { Value = connection.ProcessID });
        command.Parameters.Add(new NpgsqlParameter { Value = sessions });

        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(Timeout);
        while (!(bool)(await command.ExecuteScalarAsync(timeout.Token))!)
        {
            Assert.False(work.IsCompleted, "It finished without waiting for the held transaction.");
            await Task.Delay(10, timeout.Token);
        }
    }

    /// <summary>Runs one more statement in the transaction.</summary>
    public async Task ExecuteAsync(string sql, params object[] parameters)
    {
        await using var command = new NpgsqlCommand(sql, connection, transaction);
        foreach (var parameter in parameters)
            command.Parameters.Add(new NpgsqlParameter { Value = parameter });
        await command.ExecuteNonQueryAsync(TestContext.Current.CancellationToken);
    }

    public Task CommitAsync() => transaction.CommitAsync(TestContext.Current.CancellationToken);

    public async ValueTask DisposeAsync()
    {
        await transaction.DisposeAsync();
        await connection.DisposeAsync();
    }
}
