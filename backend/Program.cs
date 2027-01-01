using System.Text.Json.Serialization;
using backend.SignalR;
using backend.Startup;
using Microsoft.AspNetCore.Http.Timeouts;
using Microsoft.AspNetCore.SignalR;

#if DEBUG
using Scalar.AspNetCore;
#endif

var builder = WebApplication.CreateSlimBuilder(args);

builder.AddKunbordLogging()
    .AddKunbordDatabase()
    .AddKunbordCaching()
    .AddKunbordCors()
    .AddKunbordEmail()
    .AddKunbordAuth()
    .AddKunbordDataProtection()
    .AddKunbordServices()
    .AddKunbordJobs();

builder.Services.AddRouting(o =>
{
    o.LowercaseUrls = true;
    o.LowercaseQueryStrings = false;
});
builder.Services.AddControllers().AddJsonOptions(o =>
    o.JsonSerializerOptions.ReferenceHandler = ReferenceHandler.IgnoreCycles);
builder.Services.AddSignalR(o => o.AddFilter<UserAuthFilter>());
builder.Services.AddRequestTimeouts(o =>
    o.DefaultPolicy = new RequestTimeoutPolicy { Timeout = TimeSpan.FromSeconds(30) });
builder.Services.AddProblemDetails();

#if DEBUG
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddOpenApi();
#endif

var app = builder.Build();

// Logged here rather than during setup: no logger exists before the host is built.
app.LogDatabaseSettings();

if (MigrateCommand.IsRequested(args))
{
    // Disposing the app writes out the last log lines before the process ends.
    await using (app)
        Environment.ExitCode = await MigrateCommand.RunAsync(app.Services, app.Logger);
    return;
}

// Before app.Run, so nothing is served from a database that isn't up to date.
if (MigrateCommand.IsEnabledOnStart(app.Configuration)
    && await MigrateCommand.RunAsync(app.Services, app.Logger) != 0)
{
    await using (app)
        Environment.ExitCode = 1;
    return;
}

app.LogCacheMode()
    .LogCorsOrigins();

#if DEBUG
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi().AllowAnonymous();
    app.MapScalarApiReference().AllowAnonymous();
}
#endif

// Order matters: forwarded headers first so everything after sees the real client IP and scheme.
app.UseRailwayForwardedHeaders();
app.UseKunbordRequestLogging();
app.UseExceptionHandler();
app.UseRouting();
app.UseCors(CorsSetup.PolicyName);
app.UseKunbordCsrfCheck();
app.UseAuthentication();
app.UseAuthorization();
app.UseRequestTimeouts();
// After authentication: the AI policy partitions by the signed-in user.
app.UseRateLimiter();

app.MapControllers();
app.MapKunbordHealth();
app.MapHub<WorkspaceHub>("/hubs/workspace")
    .RequireCors(CorsSetup.PolicyName)
    .DisableRequestTimeout();

app.Run();

// For WebApplicationFactory<Program> in the integration tests.
public partial class Program { }
