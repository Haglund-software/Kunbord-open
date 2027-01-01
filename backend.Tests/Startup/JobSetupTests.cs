using backend.Jobs;
using backend.Startup;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;
using Xunit;

namespace backend.Tests.Startup;

/// <summary>
/// The timed jobs <see cref="JobSetup"/> registers, with and without a way to send email, and the retention periods it reads
/// from the settings.
/// </summary>
public class JobSetupTests
{
    [Fact]
    public void EveryRetentionPurge_RunsDaily()
    {
        using var app = Build();
        var jobs = app.Services.GetServices<TimedJob>().ToList();

        Assert.Equal(["purge-ai-usage", "purge-invites", "purge-logs", "purge-notifications"], jobs.Select(j => j.Name).Order());
        Assert.All(jobs, job => Assert.Equal(JobInterval.OneDay, job.Interval));
    }

    [Theory]
    [InlineData("Smtp:Host", "smtp.example.com")]
    [InlineData("RESEND_API_KEY", "re_key")]
    public void NotificationEmails_RunEveryFifteenMinutes_WhenThereIsAWayToSendThem(string setting, string value)
    {
        using var app = Build(new() { [setting] = value });

        Assert.Equal(JobInterval.FifteenMinutes, EmailJob(app)?.Interval);
    }

    /// <summary>Development without a provider writes the emails to the log. Compose passes a blank setting on.</summary>
    [Fact]
    public void WithoutAProvider_NotificationEmailsOnlyRunInDevelopment()
    {
        var blank = new Dictionary<string, string?> { ["Smtp:Host"] = "", ["RESEND_API_KEY"] = "" };
        using var production = Build(blank);
        using var development = Build(blank, Environments.Development);

        Assert.Null(EmailJob(production));
        Assert.NotNull(EmailJob(development));
    }

    [Fact]
    public void RetentionPeriods_HaveDefaults()
    {
        using var app = Build();
        var retention = Retention(app);

        Assert.Equal(90, retention.NotificationDays);
        Assert.Equal(7, retention.DismissedNotificationDays);
        Assert.Equal(7, retention.InviteDays);
        Assert.Equal(1, retention.AiUsageMonths);
    }

    [Fact]
    public void RetentionPeriods_ComeFromTheSettings()
    {
        using var app = Build(new()
        {
            ["RETENTION_NOTIFICATION_DAYS"] = "30",
            ["RETENTION_DISMISSED_NOTIFICATION_DAYS"] = "0",
            ["RETENTION_INVITE_DAYS"] = "14",
            ["RETENTION_AI_USAGE_MONTHS"] = "12",
        });
        var retention = Retention(app);

        Assert.Equal(30, retention.NotificationDays);
        Assert.Equal(0, retention.DismissedNotificationDays);
        Assert.Equal(14, retention.InviteDays);
        Assert.Equal(12, retention.AiUsageMonths);
    }

    /// <summary>Compose replaces a blank value with the default itself; user secrets and hosts such as Railway don't.</summary>
    [Theory]
    [InlineData("")]
    [InlineData(" ")]
    public void ABlankRetentionPeriod_CountsAsUnset(string blank)
    {
        using var app = Build(new()
        {
            ["RETENTION_NOTIFICATION_DAYS"] = blank,
            ["RETENTION_DISMISSED_NOTIFICATION_DAYS"] = blank,
            ["RETENTION_INVITE_DAYS"] = blank,
            ["RETENTION_AI_USAGE_MONTHS"] = blank,
        });

        Assert.Equivalent(new RetentionOptions(), Retention(app), strict: true);
    }

    /// <summary>A negative period would delete invite links that still work, and this month's AI usage.</summary>
    [Theory]
    [InlineData("RETENTION_NOTIFICATION_DAYS", "0")]
    [InlineData("RETENTION_DISMISSED_NOTIFICATION_DAYS", "-1")]
    [InlineData("RETENTION_INVITE_DAYS", "-1")]
    [InlineData("RETENTION_AI_USAGE_MONTHS", "-1")]
    [InlineData("RETENTION_AI_USAGE_MONTHS", "121")]
    public async Task ARetentionPeriodOutOfRange_StopsTheBackendFromStarting(string setting, string value)
    {
        using var app = Build(new() { [setting] = value });

        var failure = await Assert.ThrowsAsync<OptionsValidationException>(() => ValidateAsAtStartupAsync(app));
        Assert.Contains(setting, failure.Message);
    }

    [Theory]
    [InlineData("90 days")]
    [InlineData("7.5")]
    public async Task ARetentionPeriodThatIsNoWholeNumber_StopsTheBackendFromStarting(string value)
    {
        using var app = Build(new() { ["RETENTION_INVITE_DAYS"] = value });

        var failure = await Assert.ThrowsAsync<InvalidOperationException>(() => ValidateAsAtStartupAsync(app));
        Assert.Contains("RETENTION_INVITE_DAYS", failure.Message);
    }

    private static TimedJob? EmailJob(WebApplication app) =>
        app.Services.GetServices<TimedJob>().SingleOrDefault(job => job.Name == "notification-emails");

    private static WebApplication Build(Dictionary<string, string?>? settings = null, string? environment = null)
    {
        var builder = WebApplication.CreateBuilder(
            new WebApplicationOptions { EnvironmentName = environment ?? Environments.Production });
        // Only what the test sets, not this machine's own settings.
        builder.Configuration.Sources.Clear();
        builder.Configuration.AddInMemoryCollection(settings ?? new());
        // Only TimedJobService needs it, and nothing here starts that.
        builder.Services.AddSingleton<StartupReadiness>();
        // Development would check that every job's service can be created, but this app has no database or email.
        builder.Host.UseDefaultServiceProvider(provider => provider.ValidateOnBuild = false);
        builder.AddKunbordJobs();
        return builder.Build();
    }

    private static RetentionOptions Retention(WebApplication app) =>
        app.Services.GetRequiredService<IOptions<RetentionOptions>>().Value;

    /// <summary>What the host does with every ValidateOnStart before it starts anything.</summary>
    private static async Task ValidateAsAtStartupAsync(WebApplication app)
    {
        foreach (var validator in app.Services.GetServices<IAsyncStartupValidator>())
            await validator.ValidateAsync(TestContext.Current.CancellationToken);
    }
}
