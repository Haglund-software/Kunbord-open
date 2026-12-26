using backend.Jobs;

namespace backend.Startup;

public static class JobSetup
{
    /// <summary>
    /// Every timed job, and the background service that runs them. Add a job here with NewTimedJob or NewTransactionJob;
    /// Docs/backend.md has an example of each.
    /// </summary>
    public static WebApplicationBuilder AddKunbordJobs(this WebApplicationBuilder builder)
    {
        var services = builder.Services;

        // Data retention. The settings are top-level names (RETENTION_*), so they bind from the root, not a section.
        services.AddOptions<RetentionOptions>()
            .BindConfiguration(string.Empty)
            .ValidateDataAnnotations()
            .ValidateOnStart();
        services.AddScoped<RetentionPurge>();
        services.NewTimedJob<RetentionPurge>(
            "purge-logs", JobInterval.OneDay, (purge, ct) => purge.DeleteLogsAsync(ct));
        services.NewTimedJob<RetentionPurge>(
            "purge-notifications", JobInterval.OneDay, (purge, ct) => purge.DeleteNotificationsAsync(ct));
        services.NewTimedJob<RetentionPurge>(
            "purge-invites", JobInterval.OneDay, (purge, ct) => purge.DeleteInvitesAsync(ct));
        services.NewTimedJob<RetentionPurge>(
            "purge-ai-usage", JobInterval.OneDay, (purge, ct) => purge.DeleteAiUsageAsync(ct));

        services.AddHostedService<TimedJobService>();
        return builder;
    }
}
