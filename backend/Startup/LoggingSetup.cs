using System.Diagnostics;
using backend.Features;
using Npgsql;
using OpenTelemetry;
using OpenTelemetry.Logs;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;

namespace backend.Startup;

/// <summary>
/// Console logging, plus OpenTelemetry traces, logs and metrics sent to the self-hosted OpenObserve on Railway's private
/// network. Log levels live in the <c>Logging:LogLevel</c> configuration section, so they can differ per environment
/// or be raised on Railway with an environment variable such as <c>Logging__LogLevel__Npgsql=Debug</c> without a code
/// change; that only affects the console, since OpenTelemetry gets warnings and errors.
/// </summary>
public static class LoggingSetup
{
    /// <summary>The setting that turns OpenTelemetry on. The exporter reads it and the other OTEL_* variables itself.</summary>
    internal const string OtlpEndpointSetting = "OTEL_EXPORTER_OTLP_ENDPOINT";

    /// <summary>ASP.NET Core's request metrics (<c>http.server.request.duration</c>): every request counted and timed per
    /// route template and status code, unsampled. They never hold the real path, an address or a header.</summary>
    internal const string AspNetCoreHostingMeter = "Microsoft.AspNetCore.Hosting";

    private const string ServiceName = "kunbord-api";

    /// <summary>Share of requests traced (see <see cref="TelemetrySampler"/>). Warnings and errors are always sent as
    /// logs, traced or not.</summary>
    private const double TraceSampleRatio = 0.1;

    public static WebApplicationBuilder AddKunbordLogging(this WebApplicationBuilder builder)
    {
        builder.Logging.AddSimpleConsole(o =>
        {
            o.SingleLine = true;
            o.TimestampFormat = "[HH:mm:ss] ";
        });

        // Off unless an endpoint is set, so local runs and tests send nothing.
        if (IsTelemetryEnabled(builder.Configuration))
            builder.AddKunbordTelemetry();

        return builder;
    }

    internal static bool IsTelemetryEnabled(IConfiguration configuration) =>
        !string.IsNullOrWhiteSpace(configuration[OtlpEndpointSetting]);

    /// <summary>
    /// Traces, logs and metrics, scrubbed before they leave the process: no IP addresses, user agents, query strings,
    /// request paths or ids (see <see cref="TelemetrySpanScrubber"/> and <see cref="TelemetryLogScrubber"/>). Metrics
    /// are counts and timings by route and status code only. The full log lines
    /// still reach Railway's console logs.
    /// </summary>
    private static void AddKunbordTelemetry(this WebApplicationBuilder builder)
    {
        var environment = ResolveEnvironment(builder.Configuration, builder.Environment.EnvironmentName);

        builder.Services.AddOpenTelemetry()
            .ConfigureResource(resource => resource
                .AddService(ServiceName)
                .AddAttributes([new KeyValuePair<string, object>("deployment.environment.name", environment)]))
            .WithMetrics(metrics => metrics
                .AddMeter(AspNetCoreHostingMeter))
            .WithTracing(tracing => tracing
                .SetSampler(TelemetrySampler.Create(TraceSampleRatio))
                // Health probes are noise, and a SignalR WebSocket would be one span lasting as long as the tab
                // stays open, skewing the route's timings.
                .AddAspNetCoreInstrumentation(o => o.Filter = context =>
                    !context.Request.Path.StartsWithSegments("/api/health")
                    && !context.Request.Path.StartsWithSegments("/hubs"))
                .AddHttpClientInstrumentation()
                .AddNpgsql()
                // Before the exporter, which UseOtlpExporter adds after this.
                .AddProcessor(new TelemetrySpanScrubber()))
            .WithLogging(
                logging => logging.AddProcessor(new TelemetryLogScrubber()),
                // The template and its fields, not the formatted text, so the scrubber can drop fields by name.
                // Scopes would add the request path and connection id.
                options =>
                {
                    options.IncludeFormattedMessage = false;
                    options.IncludeScopes = false;
                })
            .UseOtlpExporter();

        // Warnings and errors only, whatever Logging:LogLevel lets through to the console. A rule for this provider
        // wins over the general ones.
        builder.Logging.AddFilter<OpenTelemetryLoggerProvider>(null, LogLevel.Warning);
    }

    /// <summary>
    /// Development only: one line per request, <c>GET /api/board?workspaceId=… 200 4.6 ms</c>, instead of the
    /// framework's start and finish pair. Production relies on OpenTelemetry traces. Register it before the exception
    /// handler so failed requests are logged with their final 500.
    /// </summary>
    public static WebApplication UseKunbordRequestLogging(this WebApplication app)
    {
        if (!app.Environment.IsDevelopment())
            return app;

        var logger = app.Services.GetRequiredService<ILoggerFactory>().CreateLogger("Request");
        app.Use(async (context, next) =>
        {
            var start = Stopwatch.GetTimestamp();
            try
            {
                await next(context);
            }
            finally
            {
                logger.LogInformation("{Method} {Path}{Query} {StatusCode} {ElapsedMs:0.0} ms",
                    context.Request.Method, context.Request.Path, context.Request.QueryString,
                    context.Response.StatusCode, Stopwatch.GetElapsedTime(start).TotalMilliseconds);
            }
        });

        return app;
    }

    /// <summary>
    /// The Railway environment (RAILWAY_ENVIRONMENT_NAME, e.g. "beta"), else the ASP.NET environment, which is
    /// Production on every Railway deploy and so cannot tell them apart. A blank value is skipped.
    /// </summary>
    internal static string ResolveEnvironment(IConfiguration configuration, string aspNetEnvironment)
    {
        var railway = configuration["RAILWAY_ENVIRONMENT_NAME"];
        return string.IsNullOrWhiteSpace(railway) ? aspNetEnvironment : railway;
    }
}
