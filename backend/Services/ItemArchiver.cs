using backend.Data;
using backend.Models;
using Microsoft.EntityFrameworkCore;

namespace backend.Services;

/// <summary>
/// Moves items from their boards into the workspace archive. Every item that leaves the boards goes through here, so
/// only an archived item can be deleted for good (or all of them, with their workspace).
/// </summary>
public sealed class ItemArchiver(DataContext context)
{
    /// <summary>
    /// Archives tracked items, each with the encrypted name of its board. Call it inside a Serializable transaction and
    /// save the context afterwards. The caller relinks the items that stay on a board behind an archived one.
    /// </summary>
    public async Task<List<ArchivedItem>> ArchiveAsync(
        Guid workspaceId,
        Guid archivedByUserId,
        IReadOnlyCollection<(Item Item, string BoardName)> items,
        CancellationToken ct)
    {
        if (items.Count == 0) return [];

        var archive = await GetOrCreateArchiveAsync(workspaceId, ct);
        var archivedAt = DateTime.UtcNow;
        var archived = items.Select(row => new ArchivedItem
        {
            Id = row.Item.Id,
            ArchiveId = archive.Id,
            Name = row.Item.Name,
            Description = row.Item.Description,
            Priority = row.Item.Priority,
            Variant = row.Item.Variant,
            Props = row.Item.Props,
            EditCount = row.Item.EditCount,
            MovedCount = row.Item.MovedCount,
            DifferentBoardCount = row.Item.DifferentBoardCount,
            CategoryId = row.Item.CategoryId,
            AssigneeUserId = row.Item.AssigneeUserId,
            SourceBoardName = row.BoardName,
            ArchivedByUserId = archivedByUserId,
            ArchivedAt = archivedAt,
        }).ToList();

        context.ArchivedItems.AddRange(archived);
        context.Items.RemoveRange(items.Select(row => row.Item));
        return archived;
    }

    /// <summary>
    /// Returns the workspace's archive row, creating it on first use. Callers run inside a Serializable
    /// transaction: of two simultaneous first uses, one is aborted and its retry finds the row.
    /// </summary>
    public async Task<WorkspaceArchive> GetOrCreateArchiveAsync(Guid workspaceId, CancellationToken ct)
    {
        var archive = await context.WorkspaceArchives
            .FirstOrDefaultAsync(a => a.WorkspaceId == workspaceId, ct);
        if (archive != null)
            return archive;

        archive = new WorkspaceArchive { Id = Guid.CreateVersion7(), WorkspaceId = workspaceId };
        await context.WorkspaceArchives.AddAsync(archive, ct);
        return archive;
    }
}
