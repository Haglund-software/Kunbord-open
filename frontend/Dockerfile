# Bun image for TanStack Start / Nitro
# Builds the app then runs the Nitro server bundle directly

FROM oven/bun:1.4-debian AS builder
WORKDIR /app

# Install dependencies first for better cache usage
COPY package.json bun.lockb* bun.lock* /app/
RUN bun install

# Copy the rest of the source
COPY . /app

# Accept VITE_ env vars as build args so they're inlined at build time
# The API's address, only for an API on another address than the app. Unset = the address the page was opened on.
ARG VITE_API_URL
# The address people open Kunbord on, e.g. https://kunbord.example.com. Only used for the image in link previews.
ARG VITE_SITE_ORIGIN
# Optional usage statistics with Umami (self-hosted or Umami Cloud): its address or script URL, and the website's ID.
# Unset = off, no consent banner, no tracker. See Docs/frontend.md.
ARG VITE_UMAMI_URL
ARG VITE_UMAMI_WEBSITE_ID

ENV VITE_API_URL=${VITE_API_URL}
ENV VITE_SITE_ORIGIN=${VITE_SITE_ORIGIN}
ENV VITE_UMAMI_URL=${VITE_UMAMI_URL}
ENV VITE_UMAMI_WEBSITE_ID=${VITE_UMAMI_WEBSITE_ID}

# Build the app (TanStack Router codegen writes src/routeTree.gen.ts during vite build;
# sitemap is generated immediately after via package.json "build" script)
ENV NODE_ENV=production
RUN bun run build

# 2-stage prod runner only
FROM oven/bun:1.4-slim AS runner
WORKDIR /app
COPY --from=builder /app/.output .output
# Run the Nitro server bundle directly
ENV PORT=3000
ENV HOST=::
EXPOSE 3000
CMD ["bun", ".output/server/index.mjs"]
