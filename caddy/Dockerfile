# Caddy plus caddy-ratelimit, which the Caddyfile's rate_limit needs, with the Caddyfile built in.
# Build context: caddy/

# The plugin is pinned to a commit, not its v0.1.0 tag: ipv6_prefix and disable_metrics only exist on master.
FROM caddy:2-builder-alpine AS builder
RUN xcaddy build --with github.com/mholt/caddy-ratelimit@5625512f24f6f59d6f64fb3aafe5eecff0b286db

FROM caddy:2-alpine
COPY --from=builder /usr/bin/caddy /usr/bin/caddy
COPY Caddyfile /etc/caddy/Caddyfile
