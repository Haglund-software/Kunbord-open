namespace backend.Models;

// The numbers are stored in the database: never reuse or reorder them.

public enum WorkspaceLogEntityType : short
{
    Item = 0,
    Board = 1,
    Category = 2,
    Member = 3,
    Invite = 4,
    Workspace = 5,
}

public enum WorkspaceLogAction : short
{
    // Items
    ItemCreated = 0,
    ItemUpdated = 1,
    ItemMoved = 2,
    ItemsMoved = 3,
    ItemsCategoryChanged = 4,
    ItemsPriorityChanged = 5,

    // Archive
    ItemArchived = 20,
    ArchivedItemCreated = 21,
    ArchivedItemsDeleted = 22,
    ArchivedItemsRestored = 23,
    ItemsArchived = 24,

    // Boards
    BoardCreated = 40,
    BoardsCreatedFromTemplate = 41,
    BoardUpdated = 42,
    BoardMoved = 43,
    BoardCleared = 44,
    BoardDeleted = 45,

    // Categories
    CategoryCreated = 60,
    CategoryUpdated = 61,
    CategoryDeleted = 62,

    // Collaboration
    MemberAdded = 80,
    MemberPermissionChanged = 81,
    MemberRemoved = 82,
    MemberJoined = 83,
    InviteCreated = 84,
    InviteDeleted = 85,
    MemberLeft = 86,

    // Workspace
    WorkspaceUpdated = 100,
    LogRetentionChanged = 101,
}
