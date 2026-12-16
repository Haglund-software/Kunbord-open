using Microsoft.AspNetCore.Http.HttpResults;

namespace backend.Startup;

public static class HealthSetup
{
    /// <summary>
    /// Liveness at <c>/api/health</c> and readiness at <c>/api/health/ready</c>. Kept under
    /// <c>/api/health</c>: Docker, the hosting platform's health check and the request log filter all match that
    /// prefix. Anonymous, like any health probe.
    /// </summary>
    public static WebApplication MapKunbordHealth(this WebApplication app)
    {
        var health = app.MapGroup("/api/health").WithTags("Health").AllowAnonymous();

        // Liveness: the process is up. No side effects, so skip the rest of the pipeline.
        health.MapGet("/", () => TypedResults.Ok())
            .WithName("Liveness")
            .ShortCircuit();

        // Readiness: startup warm-up has reached the database. Use as the Railway healthcheck path
        // so a new replica only receives traffic once its first request will be fast.
        health.MapGet("/ready", Results<Ok, StatusCodeHttpResult> (StartupReadiness readiness) =>
            {
                if (readiness.IsReady)
                    return TypedResults.Ok();
                return TypedResults.StatusCode(StatusCodes.Status503ServiceUnavailable);
            })
            .WithName("Readiness");

        return app;
    }
}
