using System.Globalization;
using System.Net;
using System.Net.Sockets;
using backend.Services;
using Microsoft.Extensions.Options;
using backend.SignalR;
using backend.Util;
using backend.Features;
using Microsoft.AspNetCore.RateLimiting;
using System.Threading.RateLimiting;

namespace backend.Startup;

public static class ServiceSetup
{
    /// <summary>
    /// Application services. Clients for external APIs are singletons created on first use, so a
    /// missing key only fails the feature that needs it, not startup.
    /// </summary>
    public static WebApplicationBuilder AddKunbordServices(this WebApplicationBuilder builder)
    {
        var services = builder.Services;

        services.AddSingleton<ICryptoService, CryptoService>();

        // Features (backend.Features). Each feature registers its query class and its own services.
        // Users
        services.AddScoped<UserQuery>();
        services.AddScoped<UserAccountDeletion>();

        // Instance
        services.AddScoped<IInstanceAuthorizer, InstanceAuthorizer>();

        // Workspaces
        services.AddScoped<WorkspaceQuery>();
        services.AddScoped<IWorkspaceAuthorizer, WorkspaceAuthorizer>();
        services.AddScoped<IWorkspacePublicityService, WorkspacePublicityService>();
        services.AddScoped<IWorkspaceActivityLog, WorkspaceActivityLog>();

        // Boards, categories and archive
        services.AddScoped<BoardQuery>();
        services.AddScoped<CategoryQuery>();
        services.AddScoped<ArchiveQuery>();
        services.AddScoped<ItemArchiver>();

        // Catalogue reads
        services.AddScoped<ColorQuery>();

        // Notifications
        services.AddScoped<INotificationService, NotificationService>();
        services.AddSingleton<NotificationEmails>();
        services.AddSingleton<NotificationEmailRestart>();
        services.AddScoped<NotificationEmailJob>();

        // AI suggestions (Neon AI Gateway). The gateway client and its resilience live in HttpClientSetup.
        services.AddKunbordHttpClients();
        services.AddOptions<AiQuotaOptions>()
            .BindConfiguration(AiQuotaOptions.SectionName)
            .ValidateDataAnnotations()
            .ValidateOnStart();
        services.AddScoped<IAiQuota, AiQuotaService>();

        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            // Bounds how far concurrent calls can overshoot the monthly quota (it is checked before each call and
            // charged after), and stops one user from flooding the gateway.
            AddPerUserLimit(options, AiEndpoints.RateLimitPolicy, AiEndpoints.RequestsPerMinute);
            // Sign-in, sign-up and email sending, per IP address: slows password guessing and email flooding.
            AddPerIpLimit(options, AuthEndpoints.SignInRateLimitPolicy, auth => auth.SignInRequestsPerMinute, TimeSpan.FromMinutes(1));
            AddPerIpLimit(options, AuthEndpoints.EmailRateLimitPolicy, auth => auth.EmailRequestsPerHour, TimeSpan.FromHours(1));
            options.OnRejected = (context, ct) =>
            {
                if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
                    context.HttpContext.Response.Headers.RetryAfter =
                        ((int)Math.Ceiling(retryAfter.TotalSeconds)).ToString(CultureInfo.InvariantCulture);

                var policy = context.HttpContext.GetEndpoint()?.Metadata.GetMetadata<EnableRateLimitingAttribute>()?.PolicyName;
                return new ValueTask(context.HttpContext.Response.WriteAsJsonAsync(
                    policy == AiEndpoints.RateLimitPolicy
                        ? new { error = "Too many AI requests. Try again in a minute.", code = AiEndpoints.RateLimitedCode }
                        : new { error = "Too many requests. Try again later.", code = "rate_limited" },
                    ct));
            };
        });

        services.AddSingleton<UserAuthFilter>();
        services.AddSingleton<IWorkspaceConnectionRegistry, WorkspaceConnectionRegistry>();
        services.AddScoped<IWorkspaceRealtimeNotifier, WorkspaceRealtimeNotifier>();

        services.AddSingleton<StartupReadiness>();
        services.AddHostedService<StartupWarmupService>();

        return builder;
    }

    private static void AddPerUserLimit(RateLimiterOptions options, string policy, int requestsPerMinute) =>
        options.AddPolicy(policy, httpContext =>
            RateLimitPartition.GetFixedWindowLimiter(
                CurrentUser.TryGet(httpContext)?.ToString() ?? "anonymous",
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = requestsPerMinute,
                    Window = TimeSpan.FromMinutes(1),
                    QueueLimit = 0,
                }));

    /// <summary>
    /// One window per client network (<see cref="ClientNetworkKey"/>), after the forwarded headers are applied. The
    /// limit comes from <see cref="AuthOptions"/>, so an instance can tune it.
    /// </summary>
    private static void AddPerIpLimit(
        RateLimiterOptions options, string policy, Func<AuthOptions, int> permits, TimeSpan window) =>
        options.AddPolicy(policy, httpContext =>
        {
            var auth = httpContext.RequestServices.GetRequiredService<IOptions<AuthOptions>>().Value;
            return RateLimitPartition.GetFixedWindowLimiter(
                ClientNetworkKey(httpContext.Connection.RemoteIpAddress),
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = permits(auth),
                    Window = window,
                    QueueLimit = 0,
                });
        });

    /// <summary>
    /// What one client is limited by: its IPv4 address, or its IPv6 /64 network. An IPv6 client usually holds a whole
    /// /64, and could otherwise take a new address for every attempt.
    /// </summary>
    internal static string ClientNetworkKey(IPAddress? address)
    {
        if (address is null)
            return "unknown";
        if (address.IsIPv4MappedToIPv6)
            return address.MapToIPv4().ToString();
        if (address.AddressFamily != AddressFamily.InterNetworkV6)
            return address.ToString();

        var bytes = address.GetAddressBytes();
        Array.Clear(bytes, 8, 8);
        return $"{new IPAddress(bytes)}/64";
    }
}
