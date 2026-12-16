namespace backend.Models;

public class WorkspaceArchive
{
    public Guid Id { get; set; }

    public Guid WorkspaceId { get; set; }

    public Workspace Workspace { get; set; } = null!;

    public ICollection<ArchivedItem>? Items { get; set; }
}
