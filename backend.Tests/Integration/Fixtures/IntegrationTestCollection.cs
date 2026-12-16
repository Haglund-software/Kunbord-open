using Xunit;

namespace backend.Tests.Integration.Fixtures;

[CollectionDefinition(Name)]
public class IntegrationTestCollection : ICollectionFixture<PostgresIntegrationFixture>
{
    public const string Name = "Integration";
}
