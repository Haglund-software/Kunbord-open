using System.Net;
using System.Text;
using System.Text.Json;
using backend.Features;
using backend.Models;
using backend.Startup;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace backend.Tests.Startup;

/// <summary>
/// The AI client as <see cref="HttpClientSetup"/> registers it, resilience handler included, with only the network
/// replaced by a stub.
/// </summary>
public class HttpClientSetupTests
{
    [Fact]
    public async Task ServiceUnavailable_IsRetried()
    {
        var handler = new StubHandler((attempt, _) => Task.FromResult(
            attempt == 1 ? new HttpResponseMessage(HttpStatusCode.ServiceUnavailable) : Completion()));
        using var provider = Build(handler);

        var result = await provider.GetRequiredService<ICallNeonAi>()
            .GenerateNamesAsync("x", WorkspaceLocale.En, [], TestContext.Current.CancellationToken);

        Assert.Equal(new[] { "A" }, result.Items);
        Assert.Equal(2, handler.Attempts);
    }

    [Theory]
    [InlineData(HttpStatusCode.InternalServerError)]
    [InlineData(HttpStatusCode.GatewayTimeout)]
    [InlineData(HttpStatusCode.BadRequest)]
    public async Task FailureWhereTheModelMayHaveRun_IsNotRetried(HttpStatusCode status)
    {
        var handler = new StubHandler((_, _) => Task.FromResult(new HttpResponseMessage(status)));
        using var provider = Build(handler);

        await Assert.ThrowsAsync<NeonAiException>(() => provider.GetRequiredService<ICallNeonAi>()
            .GenerateNamesAsync("x", WorkspaceLocale.En, [], TestContext.Current.CancellationToken));

        Assert.Equal(1, handler.Attempts);
    }

    [Fact]
    public async Task AttemptTimeout_FailsAsNeonAiException_WithoutRetry()
    {
        var handler = new StubHandler(async (_, ct) =>
        {
            await Task.Delay(TimeSpan.FromSeconds(10), ct);
            return Completion();
        });
        using var provider = Build(handler, timeoutSeconds: 1);

        var ex = await Assert.ThrowsAsync<NeonAiException>(() => provider.GetRequiredService<ICallNeonAi>()
            .GenerateNamesAsync("x", WorkspaceLocale.En, [], TestContext.Current.CancellationToken));

        // The pipeline's own timeout exception arrives as an HttpRequestException, so callers need no Polly types.
        Assert.IsType<HttpRequestException>(ex.InnerException);
        Assert.Equal(1, handler.Attempts);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(28)]
    [InlineData(120)]
    public async Task OutOfRangeTimeoutSetting_StillBuildsAWorkingClient(int timeoutSeconds)
    {
        var handler = new StubHandler((_, _) => Task.FromResult(Completion()));
        using var provider = Build(handler, timeoutSeconds);

        var result = await provider.GetRequiredService<ICallNeonAi>()
            .GenerateNamesAsync("x", WorkspaceLocale.En, [], TestContext.Current.CancellationToken);

        Assert.Equal(new[] { "A" }, result.Items);
    }

    [Theory]
    [InlineData("https://gateway.test", "https://gateway.test/v1/chat/completions")]
    [InlineData("https://gateway.test/v1", "https://gateway.test/v1/chat/completions")]
    [InlineData("https://gateway.test/v1/", "https://gateway.test/v1/chat/completions")]
    [InlineData("https://gateway.test/ai/V1", "https://gateway.test/ai/v1/chat/completions")]
    [InlineData("https://gateway.test/ai/", "https://gateway.test/ai/v1/chat/completions")]
    public async Task BaseUrl_WithOrWithoutV1_PostsToOneChatCompletionsPath(string baseUrl, string expected)
    {
        var handler = new StubHandler((_, _) => Task.FromResult(Completion()));
        using var provider = Build(handler, baseUrl: baseUrl);

        await provider.GetRequiredService<ICallNeonAi>()
            .GenerateNamesAsync("x", WorkspaceLocale.En, [], TestContext.Current.CancellationToken);

        Assert.Equal(expected, Assert.Single(handler.Uris).ToString());
    }

    [Fact]
    public async Task ModelSetAsNeonAiModelEnvVar_IsUsed()
    {
        var handler = new StubHandler((_, _) => Task.FromResult(Completion()));
        using var provider = Build(handler, model: null, neonAiModelEnv: "env-model");

        await provider.GetRequiredService<ICallNeonAi>()
            .GenerateNamesAsync("x", WorkspaceLocale.En, [], TestContext.Current.CancellationToken);

        using var body = JsonDocument.Parse(Assert.Single(handler.Bodies));
        Assert.Equal("env-model", body.RootElement.GetProperty("model").GetString());
    }

    [Fact]
    public async Task NeonAiModelSetting_WinsOverTheEnvVar()
    {
        var handler = new StubHandler((_, _) => Task.FromResult(Completion()));
        using var provider = Build(handler, model: "config-model", neonAiModelEnv: "env-model");

        await provider.GetRequiredService<ICallNeonAi>()
            .GenerateNamesAsync("x", WorkspaceLocale.En, [], TestContext.Current.CancellationToken);

        using var body = JsonDocument.Parse(Assert.Single(handler.Bodies));
        Assert.Equal("config-model", body.RootElement.GetProperty("model").GetString());
    }

    private static ServiceProvider Build(
        StubHandler handler,
        int timeoutSeconds = 25,
        string baseUrl = "https://gateway.test",
        string? model = "test-model",
        string? neonAiModelEnv = null)
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddSingleton<IConfiguration>(new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["NEON_AI_GATEWAY_BASE_URL"] = baseUrl,
                ["NEON_AI_GATEWAY_TOKEN"] = "test-token",
                ["NeonAi:Model"] = model,
                ["NEON_AI_MODEL"] = neonAiModelEnv,
                ["NeonAi:TimeoutSeconds"] = timeoutSeconds.ToString(),
            })
            .Build());
        services.AddKunbordHttpClients();
        // Applies before the client's own setup, which sets no primary handler, so the stub stays the network.
        services.ConfigureHttpClientDefaults(builder => builder.ConfigurePrimaryHttpMessageHandler(() => handler));
        return services.BuildServiceProvider();
    }

    private static HttpResponseMessage Completion() =>
        new(HttpStatusCode.OK)
        {
            Content = new StringContent(
                JsonSerializer.Serialize(new { choices = new[] { new { message = new { content = """{"names":["A"]}""" } } } }),
                Encoding.UTF8,
                "application/json"),
        };

    private sealed class StubHandler(Func<int, CancellationToken, Task<HttpResponseMessage>> respond)
        : HttpMessageHandler
    {
        private int _attempts;

        public int Attempts => _attempts;

        public List<Uri?> Uris { get; } = [];

        public List<string> Bodies { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            lock (Uris)
                Uris.Add(request.RequestUri);
            var body = request.Content is null ? string.Empty : await request.Content.ReadAsStringAsync(cancellationToken);
            lock (Bodies)
                Bodies.Add(body);
            return await respond(Interlocked.Increment(ref _attempts), cancellationToken);
        }
    }
}
