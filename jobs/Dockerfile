# Cleanup runner for Railway cron services.
# Build context: jobs/. The start command supplies the job name, e.g. `dotnet Kunbord.Jobs.dll purge-logs`.

FROM mcr.microsoft.com/dotnet/sdk:10.0.400-resolute-amd64 AS build
WORKDIR /build

# Restore as a separate layer for better caching
COPY Kunbord.Jobs.csproj .
RUN dotnet restore

COPY . .
RUN dotnet publish Kunbord.Jobs.csproj -c Release --no-restore -p:UseAppHost=false -o /out

# The console runtime, not aspnet: the job serves no HTTP.
FROM mcr.microsoft.com/dotnet/runtime:10.0.11-alpine3.23-amd64 AS runtime
WORKDIR /app

# Runtime secrets (set in Railway):
#   JOBS_DATABASE_URL — Npgsql connection string for the kunbord_jobs role (see README.md)

COPY --from=build /out .

ENTRYPOINT ["dotnet", "Kunbord.Jobs.dll"]
