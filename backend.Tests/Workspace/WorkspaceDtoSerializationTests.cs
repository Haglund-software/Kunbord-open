using System.Text.Json;
using backend.Models;
using Xunit;
using backend.Features;

namespace backend.Tests.Workspace;

public class WorkspaceDtoSerializationTests
{
    private static readonly JsonSerializerOptions ApiJsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
    };

    [Fact]
    public void WorkspaceDto_SerializesPublicityAndAccessAsStrings()
    {
        var dto = new WorkspaceDto
        {
            Id = Guid.NewGuid(),
            Name = "Test",
            Publicity = WorkspacePublicity.Shared,
            Access = WorkspacePermission.Admin,
        };

        var json = JsonSerializer.Serialize(dto, ApiJsonOptions);

        Assert.Contains("\"publicity\":\"shared\"", json);
        Assert.Contains("\"access\":\"admin\"", json);
        Assert.DoesNotContain("ownerId", json, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void PatchWorkspaceRequest_DeserializesStringPublicity()
    {
        const string json = """{"name":"My workspace","publicity":"shared"}""";

        var request = JsonSerializer.Deserialize<PatchWorkspaceRequest>(json, ApiJsonOptions);

        Assert.NotNull(request);
        Assert.Equal("My workspace", request.Name);
        Assert.Equal(WorkspacePublicity.Shared, request.Publicity);
    }
}
