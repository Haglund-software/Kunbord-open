using backend.Models;
using backend.Services;

namespace backend.Features;

public static class WorkspaceFactory
{
    /// <summary>
    /// A new workspace with what every workspace has: its own data key, settings, and an access row for its owner, without
    /// which the database refuses it (<see cref="backend.Data.WorkspaceOwnerConstraint"/>). Adding it to
    /// <c>DataContext.Workspaces</c> adds all of them.
    /// </summary>
    public static Workspace Create(
        ICryptoService crypto,
        Guid ownerId,
        string name,
        WorkspacePublicity publicity = WorkspacePublicity.Private,
        WorkspaceIcon? icon = null,
        Guid? colorId = null)
    {
        var id = Guid.CreateVersion7();
        var now = DateTime.UtcNow;
        var dataKey = crypto.CreateDataKey();
        return new Workspace
        {
            Id = id,
            OwnerId = ownerId,
            Name = crypto.Encrypt(name, dataKey),
            Publicity = publicity,
            Icon = icon,
            ColorId = colorId,
            DataKey = dataKey,
            CreatedAt = now,
            UpdatedAt = now,
            WorkspaceAccess =
            [
                new WorkspaceAccess
                {
                    UserId = ownerId,
                    WorkspaceId = id,
                    // Owner is never stored (WorkspaceAccess.Permission).
                    Permission = WorkspacePermission.Admin,
                    JoinedAt = now,
                },
            ],
            Settings = new WorkspaceSettings
            {
                Id = Guid.CreateVersion7(),
                WorkspaceId = id,
                CreatedAt = now,
                UpdatedAt = now,
            },
        };
    }
}
