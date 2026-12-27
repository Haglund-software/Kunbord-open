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

    /// <summary>Returns once the database makes <paramref name="work"/> wait for this transaction. Fails if it never does.</summary>
    public async Task WaitUntilItBlocksAsync(Task work)
    {
        var ct = TestContext.Current.CancellationToken;
        await using var dataSource = NpgsqlDataSource.Create(connectionString);
        await using var command = dataSource.CreateCommand(
            "SELECT EXISTS (SELECT FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid)))");
        command.Parameters.Add(new NpgsqlParameter { Value = connection.ProcessID });

        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(Timeout);
        while (!(bool)(await command.ExecuteScalarAsync(timeout.Token))!)
        {
            Assert.False(work.IsCompleted, "It finished without waiting for the held transaction.");
            await Task.Delay(10, timeout.Token);
        }
    }

    public Task CommitAsync() => transaction.CommitAsync(TestContext.Current.CancellationToken);

    public async ValueTask DisposeAsync()
    {
        await transaction.DisposeAsync();
        await connection.DisposeAsync();
    }
}
