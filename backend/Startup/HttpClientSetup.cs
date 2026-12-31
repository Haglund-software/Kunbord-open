using System.Net;
using System.Net.Http.Headers;
using backend.Features;
using Microsoft.Extensions.Http.Resilience;
using Microsoft.Extensions.Options;

namespace backend.Startup;

/// <summary>
/// Outgoing HTTP clients, created by IHttpClientFactory: the Neon AI Gateway client here. Resend's is in
/// <see cref="EmailSetup"/>, with the email settings.
/// </summary>
public static class HttpClientSetup
{
    /// <summary>
    /// Everything one AI call may take, retries included. Under the 30 second request timeout (Program.cs), so a slow
    /// gateway fails as a 502 instead of the whole request timing out.
    /// </summary>
    public static readonly TimeSpan AiTotalTimeout = TimeSpan.FromSeconds(28);

    /// <summary>
    /// The gateway base address the client's relative path <c>v1/chat/completions</c> is appended to, or null when
    /// <paramref name="baseUrl"/> is unset or not an absolute URL. OpenAI-compatible base URLs are often given with
    /// the <c>/v1</c> already on the end; that is dropped, or every call would go to <c>/v1/v1/…</c> and 404. The
    /// trailing slash makes the relative path append to any base path.
    /// </summary>
    public static Uri? GatewayBaseAddress(string? baseUrl)
    {
        if (string.IsNullOrWhiteSpace(baseUrl))
            return null;

        var trimmed = baseUrl.Trim().TrimEnd('/');
        if (trimmed.EndsWith("/v1", StringComparison.OrdinalIgnoreCase))
            trimmed = trimmed[..^"/v1".Length];

        return Uri.TryCreate(trimmed + "/", UriKind.Absolute, out var baseUri) ? baseUri : null;
    }

    /// <summary>
    /// The standard resilience handler, tuned for paid, non-idempotent completions. No hedging: it would send a
    /// second identical completion whenever the first takes over 2 seconds, which most do, and the gateway bills
    /// both while the quota only sees the winner.
    /// </summary>
    public static IServiceCollection AddKunbordHttpClients(this IServiceCollection services)
    {
        services.AddOptions<NeonAiOptions>()
            .BindConfiguration(NeonAiOptions.SectionName)
            // NEON_AI_MODEL is the documented env var (.env.example); docker-compose maps it to NeonAi__Model, but a
            // host such as Railway passes it through as is. Without this, a model set that way reads as unset and
            // every AI call fails with a 502.
            .PostConfigure<IConfiguration>((options, configuration) =>
            {
                if (string.IsNullOrWhiteSpace(options.Model))
                    options.Model = configuration["NEON_AI_MODEL"]?.Trim() ?? string.Empty;
            });

        // The base URL and token come from env vars, like the other API keys.
        services.AddHttpClient<ICallNeonAi, CallNeonAi>((sp, client) =>
            {
                var configuration = sp.GetRequiredService<IConfiguration>();

                var baseUri = GatewayBaseAddress(configuration["NEON_AI_GATEWAY_BASE_URL"]);
                if (baseUri is not null)
                    client.BaseAddress = baseUri;

                var token = configuration["NEON_AI_GATEWAY_TOKEN"];
                if (!string.IsNullOrWhiteSpace(token))
                    client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);

                // The resilience handler's timeouts govern; this one would cut across its retries.
                client.Timeout = Timeout.InfiniteTimeSpan;
            })
            // Added first, so it wraps the resilience handler.
            .AddHttpMessageHandler(() => new ResilienceErrorHandler())
            .AddStandardResilienceHandler()
            .Configure((options, sp) =>
            {
                var settings = sp.GetRequiredService<IOptions<NeonAiOptions>>().Value;
                // The library rejects an attempt timeout that is not below the total, which would fail every call.
                var attemptSeconds = Math.Clamp(settings.TimeoutSeconds, 1, (int)AiTotalTimeout.TotalSeconds - 1);

                options.TotalRequestTimeout.Timeout = AiTotalTimeout;
                options.AttemptTimeout.Timeout = TimeSpan.FromSeconds(attemptSeconds);
                // The library requires at least twice the attempt timeout.
                options.CircuitBreaker.SamplingDuration = TimeSpan.FromSeconds(attemptSeconds * 2 + 10);

                // Retry only failures where the model most likely never ran (connection errors, 429, 502, 503), so a
                // retry is rarely billed twice. Timeouts, 500 and 504 are not retried: the completion may have been
                // generated (and billed) anyway.
                options.Retry.MaxRetryAttempts = 2;
                options.Retry.ShouldHandle = args => ValueTask.FromResult(
                    args.Outcome.Exception is HttpRequestException
                    || args.Outcome.Result?.StatusCode is HttpStatusCode.TooManyRequests
                        or HttpStatusCode.BadGateway
                        or HttpStatusCode.ServiceUnavailable);
            });

        return services;
    }

    /// <summary>
    /// Turns the resilience handler's own failures (a timed-out attempt or call, an open circuit, its rate limiter)
    /// into <see cref="HttpRequestException"/>, which callers already handle. They are Polly exceptions, and Polly is
    /// only Microsoft.Extensions.Http.Resilience's dependency, never ours: no code outside this class needs to know it.
    /// Cancellation passes through, so a caller can still tell its own cancel apart.
    /// </summary>
    private sealed class ResilienceErrorHandler : DelegatingHandler
    {
        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            try
            {
                return await base.SendAsync(request, cancellationToken);
            }
            catch (Exception ex) when (ex is not HttpRequestException and not OperationCanceledException)
            {
                throw new HttpRequestException(ex.Message, ex);
            }
        }
    }
}
