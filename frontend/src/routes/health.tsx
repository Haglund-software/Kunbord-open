import { createFileRoute } from "@tanstack/react-router";

/** Lightweight uptime probe — no loaders, no DB (unlike `/`). */
export const Route = createFileRoute("/health")({
	server: {
		handlers: {
			GET: () => new Response(null, { status: 200 }),
		},
	},
});
