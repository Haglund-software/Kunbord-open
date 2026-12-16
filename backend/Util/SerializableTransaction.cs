using System.Data;
using backend.Data;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace backend.Util;

/// <summary>What a transactional unit of work produced: a value to commit, or an HTTP failure to roll back.</summary>
public sealed class TxOutcome<T>
{
    private TxOutcome(T? value, ActionResult? failure)
    {
        Value = value;
        Failure = failure;
    }

    public T? Value { get; }
    public ActionResult? Failure { get; }

    public static TxOutcome<T> Ok(T value) => new(value, null);
    public static TxOutcome<T> Fail(ActionResult failure) => new(default, failure);
}

/// <summary>
/// Runs a unit of work in a Serializable transaction and retries it when PostgreSQL aborts it
/// (serialization failure 40001, deadlock 40P01, or a unique violation 23505 caused by a race).
/// PostgreSQL requires applications that use Serializable to retry, and a retry also turns most
/// races into the correct answer, e.g. the second of two first-time archives finds the archive row.
/// </summary>
public static class SerializableTransaction
{
    public const int MaxAttempts = 3;

    /// <summary>
    /// <paramref name="work"/> runs inside the transaction and is re-run from scratch on a retry, so
    /// it must re-read everything it needs and have no side effects beyond the database. Work that
    /// must only happen once (cache invalidation, notifications) belongs after this call.
    /// Returns <c>null</c> when every attempt was aborted; the caller maps that to a 409.
    /// </summary>
    public static async Task<TxOutcome<T>?> RunAsync<T>(
        DataContext context,
        ILogger logger,
        string operation,
        Func<Task<TxOutcome<T>>> work,
        CancellationToken ct)
    {
        for (var attempt = 1; ; attempt++)
        {
            // The context is pooled and reused across attempts; drop anything a failed attempt tracked.
            context.ChangeTracker.Clear();

            try
            {
                await using var transaction = await context.Database.BeginTransactionAsync(
                    IsolationLevel.Serializable, ct);

                var outcome = await work();
                if (outcome.Failure is not null)
                    return outcome; // disposing the transaction rolls it back

                // Never cancel a commit: the client going away must not leave its outcome unknown.
                await transaction.CommitAsync(CancellationToken.None);
                return outcome;
            }
            catch (Exception ex) when (IsRetryable(ex))
            {
                logger.LogWarning(
                    ex,
                    "{Operation} aborted by PostgreSQL (attempt {Attempt}/{MaxAttempts})",
                    operation,
                    attempt,
                    MaxAttempts);

                if (attempt >= MaxAttempts)
                    return null;

                // Jitter so two transactions that just collided do not collide again in lockstep.
                await Task.Delay(Random.Shared.Next(15, 40) * attempt, ct);
            }
        }
    }

    private static bool IsRetryable(Exception ex) =>
        PostgresConcurrency.IsSerializationFailure(ex) || PostgresConcurrency.IsUniqueViolation(ex);
}
