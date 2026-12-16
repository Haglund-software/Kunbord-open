import type { QueryClient } from "@tanstack/react-query";
import type { ParsedLocation } from "@tanstack/react-router";
import { redirect } from "@tanstack/react-router";
import { signInHref } from "@/lib/auth/authPaths";
import { ensureSession } from "@/lib/auth/session";

interface GuardContext {
	queryClient: QueryClient;
}

/**
 * For a route's `beforeLoad`: the signed-in session, or a redirect to sign-in that comes back here. It replaces
 * the history entry, so Back from sign-in skips the page that sent the visitor there.
 */
export async function requireSession(
	context: GuardContext,
	location: ParsedLocation,
) {
	const session = await ensureSession(context.queryClient);
	if (session.signedIn) return session;

	throw redirect({
		href: signInHref(location.href),
		replace: true,
	});
}
