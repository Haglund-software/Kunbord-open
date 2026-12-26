namespace backend.Models;

/// <summary>
/// When a timed job (<see cref="backend.Jobs.TimedJob"/>) last started: one row per job, written only by
/// <see cref="backend.Jobs.TimedJobService"/>. It keeps the schedule across restarts, and lets a single replica take
/// each run. The row of a job that no longer exists does nothing.
/// </summary>
public class JobRun
{
    public required string Name { get; set; }

    public DateTime StartedAt { get; set; }
}
