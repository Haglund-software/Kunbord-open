using backend.Data;
using backend.Jobs;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace backend.Tests.Jobs;

public class TimedJobTests
{
    [Fact]
    public void ASecondJobWithTheSameName_IsRefused()
    {
        var services = new ServiceCollection();
        services.NewTimedJob<DataContext>("purge", JobInterval.OneDay, (_, _) => Task.CompletedTask);
        services.NewTimedJob<DataContext>("other", JobInterval.OneDay, (_, _) => Task.CompletedTask);

        Assert.Throws<ArgumentException>(() =>
            services.NewTimedJob<DataContext>("purge", JobInterval.OneHour, (_, _) => Task.CompletedTask));
    }

    /// <summary>Otherwise a second replica could start a run while the first is still on the one before.</summary>
    [Fact]
    public void EveryInterval_IsLongerThanARunMayTake()
    {
        Assert.All(Enum.GetValues<JobInterval>(), interval => Assert.True(Period(interval) > TimedJobService.MaxRunTime));
    }

    [Theory]
    [InlineData(JobInterval.FifteenMinutes, "00:15:00")]
    [InlineData(JobInterval.OneHour, "01:00:00")]
    [InlineData(JobInterval.SixHours, "06:00:00")]
    [InlineData(JobInterval.OneDay, "1.00:00:00")]
    public void EveryInterval_LastsAsLongAsItsNameSays(JobInterval interval, string expected)
    {
        Assert.Equal(TimeSpan.Parse(expected), Period(interval));
    }

    private static TimeSpan Period(JobInterval interval) =>
        new TimedJob("job", interval, (_, _) => Task.CompletedTask).Period;
}
