# Bun image for TanStack Start / Nitro
# Builds the app then runs the Nitro server bundle directly

FROM oven/bun:1.4-debian AS builder
WORKDIR /app

# Install dependencies first for better cache usage
COPY package.json bun.lockb* bun.lock* /app/
RUN bun install

# Copy the rest of the source
COPY . /app

# Inlined at build time. The other settings are read when the container starts: see src/config/runtime.ts.
# The API's address, only for an API on another address than the app. Unset = the address the page was opened on.
ARG VITE_API_URL

ENV VITE_API_URL=${VITE_API_URL}

# The release this image is, from its tag. Part of the image, not a setting, so it is inlined too: src/config/version.ts.
ARG KUNBORD_VERSION=dev
ENV VITE_APP_VERSION=${KUNBORD_VERSION}

# Build the app (TanStack Router codegen writes src/routeTree.gen.ts during vite build;
# sitemap is generated immediately after via package.json "build" script)
ENV NODE_ENV=production
RUN bun run build

# 2-stage prod runner only
FROM oven/bun:1.4-alpine AS runner
WORKDIR /app
COPY --from=builder /app/.output .output
# Run the Nitro server bundle directly
ENV PORT=3000
ENV HOST=::
EXPOSE 3000
CMD ["bun", ".output/server/index.mjs"]
