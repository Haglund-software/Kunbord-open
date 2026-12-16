using backend.Authorization;
using backend.Models;

namespace backend.Features;

public interface IWorkspaceAuthorizer
{
    /// <summary>
    /// Reads the caller's membership straight from the database (never from cache) and applies
    /// <paramref name="capability"/>.
    /// </summary>
    Task<WorkspaceAuthorization> AuthorizeAsync(
        Guid? userId,
        Guid workspaceId,
        WorkspaceCapability capability,
        CancellationToken ct);
}
