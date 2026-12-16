using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using backend.Startup;
using backend.Tests.Integration.Fixtures;
using Xunit;

namespace backend.Tests.Integration.Endpoints;

/// <summary>Requests that change something must carry <see cref="CsrfSetup.HeaderName"/>.</summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class CsrfCheckTests(PostgresIntegrationFixture fixture)
{
    [Fact]
    public async Task SignedInWrite_WithoutTheHeader_IsRefused()
    {
        using var client = fixture.CreateClientForUser($"user_csrf_{Guid.NewGuid():N}");
        client.DefaultRequestHeaders.Remove(CsrfSetup.HeaderName);

        var response = await client.PostAsJsonAsync("/api/workspace", new { name = "Forged" }, TestContext.Current.CancellationToken);

        await AssertRefusedAsync(response);
    }

    [Fact]
    public async Task AnonymousWrite_WithoutTheHeader_IsRefusedBeforeSignInIsChecked()
    {
        // Covers sign-in and sign-up, which another site could otherwise post to.
        using var client = fixture.Factory.CreateClient();
        client.DefaultRequestHeaders.Remove(CsrfSetup.HeaderName);

        var response = await client.PostAsJsonAsync("/api/workspace", new { name = "Forged" }, TestContext.Current.CancellationToken);

        await AssertRefusedAsync(response);
    }

    [Fact]
    public async Task Reads_WithoutTheHeader_StillWork()
    {
        using var client = fixture.CreateClientForUser($"user_csrf_read_{Guid.NewGuid():N}");
        client.DefaultRequestHeaders.Remove(CsrfSetup.HeaderName);

        var response = await client.GetAsync("/api/user/me", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Theory]
    [InlineData("GET", false)]
    [InlineData("HEAD", false)]
    [InlineData("OPTIONS", false)]
    [InlineData("POST", true)]
    [InlineData("PUT", true)]
    [InlineData("PATCH", true)]
    [InlineData("DELETE", true)]
    public void OnlyMethodsThatChangeState_NeedTheHeader(string method, bool needsHeader) =>
        Assert.Equal(needsHeader, CsrfSetup.ChangesState(method));

    private static async Task AssertRefusedAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(TestContext.Current.CancellationToken);
        Assert.Equal(CsrfSetup.MissingHeaderCode, body.GetProperty("code").GetString());
    }
}
