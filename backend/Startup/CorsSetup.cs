using System.Net;
using System.Net.Sockets;
using Microsoft.AspNetCore.Cors.Infrastructure;

namespace backend.Startup;

public static class CorsSetup
{
    public const string PolicyName = "KunbordCors";

    /// <summary>
    /// Development allows any localhost, loopback or private-network origin (the Vite dev server can
    /// move port and host). Other environments only allow the comma-separated <c>ALLOWED_ORIGINS</c>,
    /// e.g. <c>ALLOWED_ORIGINS=https://myapp.up.railway.app</c>, and refuse to start without it.
    /// </summary>
    public static WebApplicationBuilder AddKunbordCors(this WebApplicationBuilder builder)
    {
        Action<CorsPolicyBuilder> allowOrigins;
        if (builder.Environment.IsDevelopment())
        {
            allowOrigins = policy => policy.SetIsOriginAllowed(IsDevelopmentOrigin);
        }
        else
        {
            var allowedOrigins = ReadAllowedOrigins(builder.Configuration);
            if (allowedOrigins.Length == 0)
                throw new InvalidOperationException("ALLOWED_ORIGINS must be set outside development");

            allowOrigins = policy => policy.WithOrigins(allowedOrigins);
        }

        // SignalR negotiate is a credentialed preflight POST; a missed origin shows up in
        // Firefox as a CORS error with status (null).
        builder.Services.AddCors(options => options.AddPolicy(PolicyName, policy =>
        {
            allowOrigins(policy);
            policy.AllowAnyMethod()
                .AllowAnyHeader()
                .AllowCredentials();
        }));

        return builder;
    }

    public static WebApplication LogCorsOrigins(this WebApplication app)
    {
        if (!app.Environment.IsDevelopment())
            app.Logger.LogInformation("CORS allowed origins: {AllowedOrigins}", ReadAllowedOrigins(app.Configuration));

        return app;
    }

    private static string[] ReadAllowedOrigins(IConfiguration configuration) =>
        (configuration["ALLOWED_ORIGINS"] ?? "")
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    internal static bool IsDevelopmentOrigin(string origin)
    {
        if (string.IsNullOrWhiteSpace(origin)
            || !Uri.TryCreate(origin, UriKind.Absolute, out var uri))
            return false;

        if (uri.Scheme is not ("http" or "https"))
            return false;

        if (uri.Host is "localhost")
            return true;

        if (!IPAddress.TryParse(uri.Host.Trim('[', ']'), out var ip))
            return false;

        if (IPAddress.IsLoopback(ip))
            return true;

        if (ip.AddressFamily != AddressFamily.InterNetwork)
            return false;

        var octets = ip.GetAddressBytes();
        return octets[0] == 10
            || (octets[0] == 172 && octets[1] is >= 16 and <= 31)
            || (octets[0] == 192 && octets[1] == 168);
    }
}
