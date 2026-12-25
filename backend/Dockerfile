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
# Not -composite: a composite image refuses to start ("MVID mismatch") when the app ships its own copy of a
# framework assembly, and NuGet packages can require newer ones than the image has. Keep the patch version at
# or above the 11.0.x packages.
FROM mcr.microsoft.com/dotnet/aspnet:11.0-resolute-chiseled AS runtime
WORKDIR /app

ENV REDIS_USERNAME="default"
# IPv4 only. Where the proxy in front may connect over IPv6, as on Railway, set ASPNETCORE_URLS=http://[::]:4475, which
# accepts both.
ENV ASPNETCORE_URLS="http://0.0.0.0:4475"

EXPOSE 4475

COPY --from=build /app/publish .

# The release this image is, from its tag. The app returns it from /api/auth/config. Last, so that a new version reuses
# the layers above.
ARG KUNBORD_VERSION=dev
ENV KUNBORD_VERSION=${KUNBORD_VERSION}

ENTRYPOINT ["dotnet", "backend.dll"]
