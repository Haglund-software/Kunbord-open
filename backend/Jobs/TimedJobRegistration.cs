using backend.Data;
using backend.Util;
using Microsoft.AspNetCore.Mvc;

namespace backend.Jobs;

/// <summary>Adds timed jobs. Call these from <see cref="backend.Startup.JobSetup"/>.</summary>
public static class TimedJobRegistration
{
    /// <summary>
    /// Runs <paramref name="run"/> every <paramref name="interval"/>, the first time right after startup. An exception
    /// is logged, and the job runs again when its next interval is due.
    /// </summary>
    /// <typeparam name="TService">Any registered service, such as <see cref="DataContext"/>.</typeparam>
    public static IServiceCollection NewTimedJob<TService>(
        this IServiceCollection services,
        string name,
        JobInterval interval,
        Func<TService, CancellationToken, Task> run)
        where TService : notnull
    {
        var existingJobs = services
            .Where(service => service.ServiceType == typeof(TimedJob))
            .Select(service => service.ImplementationInstance)
            .OfType<TimedJob>();
        if (existingJobs.Any(job => job.Name == name))
            throw new ArgumentException($"There is already a timed job named '{name}'.", nameof(name));

        return services.AddSingleton(
            new TimedJob(name, interval, (scope, ct) => run(scope.GetRequiredService<TService>(), ct)));
    }

    /// <summary>
    /// Like <see cref="NewTimedJob{TService}"/>, with <paramref name="work"/> in a <see cref="SerializableTransaction"/>.
    /// A retry runs it again from scratch, so it must have no side effects beyond the database. A job that also sends
    /// something needs a service of its own, run by <see cref="NewTimedJob{TService}"/>, that sends after the commit.
    /// <see cref="TxOutcome{T}.Fail"/> rolls back and counts as a failed run.
    /// </summary>
    public static IServiceCollection NewTransactionJob<T>(
        this IServiceCollection services,
        string name,
        JobInterval interval,
        Func<DataContext, CancellationToken, Task<TxOutcome<T>>> work) =>
        services.NewTimedJob<IServiceProvider>(name, interval, async (scope, ct) =>
        {
            var context = scope.GetRequiredService<DataContext>();
            var logger = scope.GetRequiredService<ILogger<TimedJobService>>();

            var outcome = await SerializableTransaction.RunAsync(context, logger, name, () => work(context, ct), ct);

            if (outcome is null)
                throw new InvalidOperationException("PostgreSQL aborted every attempt.");
            if (outcome.Failure is not null)
            {
                var reason = (outcome.Failure as ObjectResult)?.Value ?? outcome.Failure.GetType().Name;
                throw new InvalidOperationException($"Rolled back: {reason}");
            }
        });
}
