import ky, { isHTTPError } from "ky";
import { API_URL } from "@/config/api";

/** Request timeouts, per attempt. */
export const TIMEOUT = {
	default: 5_000,
	/** Creating a workspace's boards from a template. */
	template: 10_000,
	/** AI generation, which waits on a third party. */
	external: 30_000,
} as const;

/**
 * Sent with every request. The API refuses a write without it, and a page on another site cannot add it to a
 * form post or a simple request, so it stops cross-site request forgery. Mirrors `CsrfSetup.HeaderName`.
 */
export const CSRF_HEADER = "X-Kunbord-Request";

let onUnauthorized: (() => void) | undefined;

/**
 * Called when the API answers 401 to a signed-in call: the session ended (signed out in another tab, expired,
 * password changed elsewhere). The router wires it to mark the session signed out.
 */
export function setUnauthorizedHandler(handler: () => void) {
	onUnauthorized = handler;
}

/**
 * Endpoints anyone can call, such as sign-in. The session cookie goes along, so the same client also serves
 * the auth endpoints.
 *
 * The SignalR connection-id header (workspaceHubContract) is not sent: the
 * old client set it where ky ignores it, so the server has always echoed a
 * change back to the tab that made it, and some writes still rely on that
 * echo to refresh their own caches.
 */
export const publicApi = ky.create({
	baseUrl: API_URL,
	timeout: TIMEOUT.default,
	credentials: "include",
	// TanStack Query retries queries, so ky only retries writes that are safe to repeat.
	retry: { limit: 2, methods: ["put", "delete"] },
	headers: {
		"Content-Type": "application/json",
		Accept: "application/json",
		[CSRF_HEADER]: "1",
	},
});

/** Every other endpoint: needs a signed-in session, and reports when it has ended. */
export const api = publicApi.extend({
	hooks: {
		afterResponse: [
			({ response }) => {
				if (response.status === 401) onUnauthorized?.();
			},
		],
	},
});

/**
 * Treats 404 as done: the thing is gone either way, for example when a retried
 * delete finds the first attempt already went through.
 */
export async function ignoringNotFound(request: Promise<unknown>) {
	try {
		await request;
	} catch (error) {
		if (isHTTPError(error) && error.response.status === 404) return;
		throw error;
	}
}
