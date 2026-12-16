using Microsoft.AspNetCore.HttpOverrides;

namespace backend.Startup;

public static class ForwardedHeadersSetup
{
    /// <summary>
    /// Trusts X-Forwarded-For/-Proto from the proxy in front of the API (Caddy on Railway's private
    /// network). Must run first so later middleware sees the real client IP and scheme.
    /// Known proxies are cleared because the private-network address is not fixed; this is only safe
    /// because the backend is never exposed publicly (Compose publishes its port on 127.0.0.1 only).
    /// </summary>
    public static WebApplication UseRailwayForwardedHeaders(this WebApplication app)
    {
        var options = new ForwardedHeadersOptions
        {
            ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto
        };
        options.KnownProxies.Clear();
        options.KnownIPNetworks.Clear();

        app.UseForwardedHeaders(options);
        return app;
    }
}
