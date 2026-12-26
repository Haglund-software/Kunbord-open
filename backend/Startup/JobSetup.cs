using backend.Jobs;

namespace backend.Startup;

public static class JobSetup
{
    /// <summary>Every timed job, and the background service that runs them.</summary>
    public static WebApplicationBuilder AddKunbordJobs(this WebApplicationBuilder builder)
    {
        // Add a job here with NewTimedJob or NewTransactionJob; Docs/backend.md has an example of each. There are none
        // yet: the retention purges still run from jobs/ (jobs/README.md).

        builder.Services.AddHostedService<TimedJobService>();
        return builder;
    }
}
