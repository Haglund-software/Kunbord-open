using backend.Data;
using backend.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace backend.Startup;

/// <summary>
/// <c>dotnet backend.dll migrate</c>: applies the pending EF migrations, brings the encrypted columns up to date
/// (<see cref="AccountEncryption"/>) and exits without serving requests. Compose runs it as its own container before
/// the backend starts, so one process migrates however many replicas there are. A host without such a step, such as
/// Railway, sets <see cref="OnStartSettingName"/> on its one backend instead. A later step that needs the app's own
/// code, such as filling an encrypted column, belongs here too: SQL in a migration can't encrypt.
/// </summary>
public static class MigrateCommand
{
    /// <summary>Replaces the few seconds a request's query gets: building an index on a large table takes longer.</summary>
    private static readonly TimeSpan CommandTimeout = TimeSpan.FromMinutes(10);

    /// <summary>
    /// <c>MIGRATE_ON_START=true</c>: the serving process migrates before it listens. Only for a single replica.
    /// </summary>
    public const string OnStartSettingName = "MIGRATE_ON_START";

    public static bool IsRequested(string[] args) => args is ["migrate"];

    /// <summary>Unset or blank is off. Anything but true or false throws, so a typo can't skip the migrations.</summary>
    public static bool IsEnabledOnStart(IConfiguration configuration) =>
        configuration.GetValue<bool?>(OnStartSettingName) ?? false;

    /// <returns>The process exit code: 0 when the database is up to date, 1 when it isn't.</returns>
    public static async Task<int> RunAsync(IServiceProvider services, ILogger logger, CancellationToken ct = default)
    {
        try
        {
            // Everything that can be wrong with the settings comes first. Nothing has changed then, so the old version
            // still works. The host checks these too (ValidateOnStart), but only in app.Run, after MIGRATE_ON_START.
            foreach (var validator in services.GetServices<IAsyncStartupValidator>())
                await validator.ValidateAsync(ct);

            await using var scope = services.CreateAsyncScope();
            // The keys: this throws when one is not set, and the check below when one is wrong.
            var crypto = scope.ServiceProvider.GetRequiredService<ICryptoService>();
            var context = scope.ServiceProvider.GetRequiredService<DataContext>();
            var database = context.Database;
            database.SetCommandTimeout(CommandTimeout);

            // A new database has no accounts yet, nor the table for them.
            if ((await database.GetAppliedMigrationsAsync(ct)).Any())
                await AccountEncryption.CheckMasterKeysAsync(context, crypto, logger, ct);

            var pending = (await database.GetPendingMigrationsAsync(ct)).ToList();
            if (pending.Count > 0)
                logger.LogInformation("Applying {Count} migration(s): {Migrations}", pending.Count, string.Join(", ", pending));

            // Also when none are pending: it fails if the model has changes that no migration covers.
            await database.MigrateAsync(ct);
            await AccountEncryption.RunAsync(context, crypto, logger, ct);
            logger.LogInformation("The database is up to date");
            return 0;
        }
        catch (Exception ex)
        {
            // Each migration commits on its own, so the ones before the failed one stay and the next run continues there.
            logger.LogCritical(ex, "Migrating the database failed");
            return 1;
        }
    }
}
