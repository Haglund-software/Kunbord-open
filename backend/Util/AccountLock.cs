using backend.Data;
using Microsoft.EntityFrameworkCore;

namespace backend.Util;

public static class AccountLock
{
    /// <summary>
    /// Which of these accounts still exist. They stay until the current transaction ends: the lock is the one a foreign key
    /// takes, and deleting an account (<see cref="backend.Features.UserQuery.DeleteUserAccountAsync"/>) waits for it.
    /// </summary>
    public static Task<HashSet<Guid>> LockAccountsAsync(
        this DataContext context,
        Guid[] userIds,
        CancellationToken ct) =>
        context.Database
            .SqlQuery<Guid>(
                $"SELECT \"Id\" AS \"Value\" FROM \"AspNetUsers\" WHERE \"Id\" = ANY({userIds}) FOR KEY SHARE")
            .ToHashSetAsync(ct);
}
