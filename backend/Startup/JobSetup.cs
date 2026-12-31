using backend.Features;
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

        // Data retention
        services.AddOptions<RetentionOptions>()
            .Configure<IConfiguration>((retention, configuration) => retention.Read(configuration))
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

        // Notification emails. The service is registered in ServiceSetup. Without a way to send email there is no job:
        // every run would wake a suspended database for nothing.
        if (AuthSetup.EmailProviderFor(builder.Configuration, builder.Environment) != EmailProvider.None)
            services.NewTimedJob<NotificationEmailJob>(
                "notification-emails", JobInterval.FifteenMinutes, (job, ct) => job.SendDueAsync(ct));

        services.AddHostedService<TimedJobService>();
        return builder;
    }
}
