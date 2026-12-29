using System.Data.Common;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace backend.Tests.Integration.Fixtures;

/// <summary>
/// Drops a request that has the <see cref="HeaderName"/> header right after the database has saved its change, as if someone
/// closed the tab at that moment. The endpoint goes on, with a cancelled token.
/// </summary>
public sealed class DisconnectAfterCommit(IHttpContextAccessor accessor) : DbTransactionInterceptor, ISaveChangesInterceptor
{
    public const string HeaderName = "X-Test-Disconnect-After-Commit";

    public override Task TransactionCommittedAsync(
        DbTransaction transaction, TransactionEndEventData eventData, CancellationToken cancellationToken = default)
    {
        Disconnect();
        return Task.CompletedTask;
    }

    /// <summary>For a single statement, which EF saves without a transaction.</summary>
    public ValueTask<int> SavedChangesAsync(
        SaveChangesCompletedEventData eventData, int result, CancellationToken cancellationToken = default)
    {
        if (eventData.Context?.Database.CurrentTransaction is null)
            Disconnect();
        return ValueTask.FromResult(result);
    }

    private void Disconnect()
    {
        if (accessor.HttpContext is HttpContext context && context.Request.Headers.ContainsKey(HeaderName))
            context.Abort();
    }
}
