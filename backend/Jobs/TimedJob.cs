namespace backend.Jobs;

/// <summary>
/// How often a timed job runs. The value is the interval in minutes. Nothing is shorter than 15 minutes: every run wakes a
/// suspended Neon compute, and <see cref="TimedJobService.MaxRunTime"/> must stay below the shortest interval.
/// </summary>
public enum JobInterval
{
    FifteenMinutes = 15,
    OneHour = 60,
    SixHours = 360,
    OneDay = 1440,
}

/// <summary>Work that <see cref="TimedJobService"/> repeats. Add one with <see cref="TimedJobRegistration"/>.</summary>
/// <param name="Name">Its key in the <c>JobRuns</c> table and its name in the logs. A renamed job is a new one.</param>
/// <param name="Run">Gets the services of a scope that lasts for this run only.</param>
public sealed record TimedJob(string Name, JobInterval Interval, Func<IServiceProvider, CancellationToken, Task> Run)
{
    public TimeSpan Period => TimeSpan.FromMinutes((int)Interval);
}
