using System.Diagnostics;
using backend.Features;
using backend.Startup;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using OpenTelemetry.Logs;
using OpenTelemetry.Metrics;
using OpenTelemetry.Trace;
using Xunit;

namespace backend.Tests.Startup;

public class LoggingSetupTests
{
    private static IConfiguration Config(params (string Key, string? Value)[] values) =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(values.ToDictionary(v => v.Key, v => v.Value))
            .Build();

    [Theory]
    [InlineData("beta", "beta")]
    [InlineData("", "Production")]
    [InlineData("  ", "Production")]
    [InlineData(null, "Production")]
    public void ResolveEnvironment_PrefersRailwayThenAspNet(string? railway, string expected)
    {
        Assert.Equal(expected,
            LoggingSetup.ResolveEnvironment(Config(("RAILWAY_ENVIRONMENT_NAME", railway)), "Production"));
    }

    [Theory]
    [InlineData(null, false)]
    [InlineData("", false)]
    [InlineData("  ", false)]
    [InlineData("http://openobserve.railway.internal:5080/api/default", true)]
    public void Telemetry_IsOnlyEnabled_WhenAnEndpointIsSet(string? endpoint, bool expected)
    {
        Assert.Equal(expected, LoggingSetup.IsTelemetryEnabled(Config((LoggingSetup.OtlpEndpointSetting, endpoint))));
    }

    [Fact]
    public void WithAnEndpoint_TheAppBuilds_WithTracingAndLogging()
    {
        var builder = WebApplication.CreateBuilder();
        builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
        {
            [LoggingSetup.OtlpEndpointSetting] = "http://127.0.0.1:1",
        });

        builder.AddKunbordLogging();
        using var app = builder.Build();

        Assert.NotNull(app.Services.GetService<TracerProvider>());
        Assert.NotNull(app.Services.GetService<LoggerProvider>());
        Assert.NotNull(app.Services.GetService<MeterProvider>());

        // The Warning filter only works if it names the provider type that is actually registered.
        Assert.Contains(app.Services.GetServices<ILoggerProvider>(), p => p is OpenTelemetryLoggerProvider);
        var rules = app.Services.GetRequiredService<IOptions<LoggerFilterOptions>>().Value.Rules;
        Assert.Contains(rules, rule => rule.ProviderName == typeof(OpenTelemetryLoggerProvider).FullName
            && rule.CategoryName is null
            && rule.LogLevel == LogLevel.Warning);
    }

    [Fact]
    public void WithoutAnEndpoint_NoTelemetryIsRegistered()
    {
        var builder = WebApplication.CreateBuilder();

        builder.AddKunbordLogging();
        using var app = builder.Build();

        Assert.Null(app.Services.GetService<TracerProvider>());
    }

    [Fact]
    public void SpanScrubber_RemovesAddressesAgentsQueriesAndHeaders_AndKeepsTheRouteOnly()
    {
        using var activity = new Activity("POST /api/Ai/categories").Start();
        activity.SetTag("http.route", "api/Ai/categories");
        activity.SetTag("url.path", "/api/Ai/categories");
        activity.SetTag("url.query", "?workspaceId=01a1d452-5816-70d4-a361-d6a462614dc4");
        activity.SetTag("client.address", "178.232.214.90");
        activity.SetTag("network.peer.address", "10.147.22.80");
        activity.SetTag("user_agent.original", "Mozilla/5.0");
        activity.SetTag("http.request.header.x-real-ip", "178.232.214.90");
        activity.SetTag("http.response.status_code", 200);

        new TelemetrySpanScrubber().OnEnd(activity);

        Assert.Equal("api/Ai/categories", activity.GetTagItem("url.path"));
        Assert.Null(activity.GetTagItem("url.query"));
        Assert.Null(activity.GetTagItem("client.address"));
        Assert.Null(activity.GetTagItem("network.peer.address"));
        Assert.Null(activity.GetTagItem("user_agent.original"));
        Assert.Null(activity.GetTagItem("http.request.header.x-real-ip"));
        Assert.Equal(200, activity.GetTagItem("http.response.status_code"));
    }

    [Fact]
    public void SpanScrubber_DropsThePath_WhenNoRouteMatched()
    {
        using var activity = new Activity("GET").Start();
        activity.SetTag("url.path", "/api/workspace/01a1d452-5816-70d4-a361-d6a462614dc4/unknown");

        new TelemetrySpanScrubber().OnEnd(activity);

        Assert.Null(activity.GetTagItem("url.path"));
    }

    [Fact]
    public void SpanScrubber_KeepsOnlyTheHost_OfOutgoingCalls()
    {
        using var activity = new Activity("GET").Start();
        activity.SetTag("url.full", "https://api.example.com/v1/users/3f2c9a71-5b4e-4d1a-9c8e-2a7d6b0e4f13?x=1");

        new TelemetrySpanScrubber().OnEnd(activity);

        Assert.Equal("https://api.example.com", activity.GetTagItem("url.full"));
    }

    [Theory]
    [InlineData("UserId", true)]
    [InlineData("WorkspaceId", true)]
    [InlineData("OwnerId", true)]
    [InlineData("SubscriptionId", true)]
    [InlineData("CacheOperationId", true)]
    [InlineData("Path", true)]
    [InlineData("Query", true)]
    [InlineData("CacheKey", true)]
    [InlineData("Feature", false)]
    [InlineData("Reason", false)]
    [InlineData("StatusCode", false)]
    [InlineData("{OriginalFormat}", false)]
    public void LogScrubber_DropsIdsPathsQueriesAndCacheKeys(string field, bool removed)
    {
        Assert.Equal(removed, TelemetryLogScrubber.IsRemoved(field));
    }
}
