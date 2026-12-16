using System.Text.Json;
using backend.Features;
using backend.Models;
using Xunit;

namespace backend.Tests.Workspace;

public class WorkspaceLogAssigneeErasureTests
{
    private static readonly Guid Deleted = Guid.Parse("00000000-0000-0000-0000-00000000000d");
    private static readonly Guid Other = Guid.Parse("00000000-0000-0000-0000-00000000000e");

    private static string Payload(Guid? from, Guid? to) => JsonSerializer.Serialize(
        new ItemUpdatedLogPayload("Item", new ItemChangesLogPayload(AssigneeUserId: [from, to])),
        JsonSerializerOptions.Web);

    private static Guid?[] Assignees(string json) =>
        JsonSerializer.Deserialize<ItemUpdatedLogPayload>(json, JsonSerializerOptions.Web)!.Changes.AssigneeUserId!;

    [Fact]
    public void ReplacesTheDeletedUserOnEitherSide()
    {
        var erased = WorkspaceActivityLog.WithoutAssignee(Payload(Deleted, Other), Deleted);
        Assert.NotNull(erased);
        Assert.Equal([WorkspaceActivityLog.DeletedAccountUserId, Other], Assignees(erased));

        erased = WorkspaceActivityLog.WithoutAssignee(Payload(null, Deleted), Deleted);
        Assert.NotNull(erased);
        Assert.Equal([null, WorkspaceActivityLog.DeletedAccountUserId], Assignees(erased));
    }

    [Fact]
    public void KeepsTheRestOfThePayload()
    {
        var erased = WorkspaceActivityLog.WithoutAssignee(Payload(null, Deleted), Deleted);
        Assert.NotNull(erased);
        Assert.Equal("Item", JsonSerializer.Deserialize<ItemUpdatedLogPayload>(erased, JsonSerializerOptions.Web)!.Name);
    }

    [Fact]
    public void ReturnsNullWhenTheUserIsNotThere()
    {
        Assert.Null(WorkspaceActivityLog.WithoutAssignee(Payload(null, Other), Deleted));
        Assert.Null(WorkspaceActivityLog.WithoutAssignee(
            JsonSerializer.Serialize(new NameLogPayload("Item", "Board"), JsonSerializerOptions.Web), Deleted));
        Assert.Null(WorkspaceActivityLog.WithoutAssignee(
            JsonSerializer.Serialize(
                new ItemUpdatedLogPayload("Item", new ItemChangesLogPayload(Name: ["Old", "New"])),
                JsonSerializerOptions.Web),
            Deleted));
    }
}
