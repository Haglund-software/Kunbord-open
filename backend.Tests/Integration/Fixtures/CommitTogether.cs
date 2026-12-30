using System.Collections.Concurrent;
using System.Data.Common;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace backend.Tests.Integration.Fixtures;

/// <summary>
/// Makes two requests with the same <see cref="HeaderName"/> value wait for each other right before they commit, so
/// neither has seen the other's change. When their Serializable transactions conflict, one of them then fails in the commit
/// itself, not in a statement before it. A retry doesn't wait again.
/// </summary>
public sealed class CommitTogether(IHttpContextAccessor accessor) : DbTransactionInterceptor
{
    public const string HeaderName = "X-Test-Commit-Together";

    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(10);

    private static readonly ConcurrentDictionary<string, Meeting> Meetings = new();

    public override async ValueTask<InterceptionResult> TransactionCommittingAsync(
        DbTransaction transaction,
        TransactionEventData eventData,
        InterceptionResult result,
        CancellationToken cancellationToken = default)
    {
        var name = accessor.HttpContext?.Request.Headers[HeaderName].ToString();
        if (!string.IsNullOrEmpty(name))
            await Meetings.GetOrAdd(name, _ => new Meeting()).ArriveAsync();
        return result;
    }

    private sealed class Meeting
    {
        private readonly TaskCompletionSource _bothAreHere = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _arrived;

        /// <summary>Fails when the other request never gets here, such as when it waits for a lock this one holds.</summary>
        public Task ArriveAsync()
        {
            if (Interlocked.Increment(ref _arrived) == 2)
                _bothAreHere.SetResult();
            return _bothAreHere.Task.WaitAsync(Timeout);
        }
    }
}
