# Multi-stage Dockerfile for .NET 11 ASP.NET Core API
# Build context: backend/

FROM mcr.microsoft.com/dotnet/sdk:11.0 AS build
WORKDIR /build

# Target the Ubuntu chiseled (glibc) runtime image below. ReadyToRun precompiles the app and its NuGet
# dependencies (EF Core, Npgsql, OpenTelemetry, ...) to native code, so a new container JITs far less
# before it can serve requests. The framework's own assemblies ship precompiled in the runtime image.
ARG RUNTIME_ID=linux-x64
ARG PUBLISH_FLAGS="-r ${RUNTIME_ID} -p:PublishReadyToRun=true -p:UseAppHost=false"

# Restore as a separate layer for better caching (same flags as publish, or --no-restore fails)
COPY backend.csproj .
RUN dotnet restore ${PUBLISH_FLAGS}

# Copy the rest of the source and publish
COPY . .
RUN dotnet publish backend.csproj -c Release --no-restore --self-contained false ${PUBLISH_FLAGS} -o /app/publish

# Runtime image — chiseled Ubuntu: no shell, no package manager, runs as the non-root `app` user (UID 1654).
# No ICU/tzdata (not -extra); the app runs with InvariantGlobalization. No curl either, so health probes must
# come from outside the container (Railway's HTTP healthcheck).
# Not -composite: a composite image refuses to start ("MVID mismatch") when the app ships its own copy of a
# framework assembly, and NuGet packages can require newer ones than the image has. Keep the patch version at
# or above the 11.0.x packages.
FROM mcr.microsoft.com/dotnet/aspnet:11.0.0-resolute-chiseled-composite-extra-amd64 AS runtime
WORKDIR /app

ENV REDIS_USERNAME="default"
# Inject ENV ASPNETCORE_URLS="http://[::]:4475;http://0.0.0.0:4475" for railway
ENV ASPNETCORE_URLS="http://0.0.0.0:4475"

EXPOSE 4475

COPY --from=build /app/publish .

ENTRYPOINT ["dotnet", "backend.dll"]
