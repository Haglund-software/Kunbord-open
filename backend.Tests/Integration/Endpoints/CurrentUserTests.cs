using System.Net;
using System.Net.Http.Json;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using Xunit;
using backend.Features;

namespace backend.Tests.Integration.Endpoints;

[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class CurrentUserTests(PostgresIntegrationFixture fixture)
{
    [Fact]
    public async Task Me_ReturnsTheUserId_AndNotTheSignInName()
    {
        var userName = $"user_me_{Guid.NewGuid():N}";
        using var client = fixture.CreateClientForUser(userName);

        var response = await client.GetAsync("/api/user/me", TestContext.Current.CancellationToken);
        response.EnsureSuccessStatusCode();
        var body = await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken);

        Assert.DoesNotContain(userName, body);
        var me = await response.Content.ReadFromJsonAsync<CurrentUserDto>(TestContext.Current.CancellationToken);
        Assert.NotNull(me);
        Assert.Equal(TestUsers.Id(userName), me.Id);
    }

    [Fact]
    public async Task Me_WithoutSession_IsUnauthorized()
    {
        using var client = fixture.Factory.CreateClient();
        var response = await client.GetAsync("/api/user/me", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }
}
