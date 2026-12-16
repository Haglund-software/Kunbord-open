/** Where users land after signing in or up when no `redirect_url` is given. */
export const AFTER_AUTH_PATH = "/";

const STAND_IN_ORIGIN = "https://kunbord.invalid";

/** Sign-in, sign-up, and the pages email links and "forgot password" lead to. */
export function isAuthPath(pathname: string): boolean {
	return /^\/(sign-in|sign-up|forgot-password|reset-password|confirm-email|confirm-email-change)(\/|$)/.test(
		pathname,
	);
}

/** Sign-in URL that returns to `returnTo` (path + search) once signed in. */
export function signInHref(returnTo: string): string {
	const search = new URLSearchParams({ redirect_url: returnTo });
	return `/sign-in?${search}`;
}

/**
 * A `redirect_url` that is safe to go to: a path on this site, and not a sign-in page (which would loop).
 * Anything else, such as `https://evil.example` or `//evil.example`, gives `AFTER_AUTH_PATH`, so the
 * parameter cannot send people to another site.
 */
export function safeRedirectPath(value: unknown): string {
	if (typeof value !== "string" || !value.startsWith("/")) {
		return AFTER_AUTH_PATH;
	}

	// Resolve against a stand-in origin: a value that leaves it ("//host", "/\host") is not a path here.
	let url: URL;
	try {
		url = new URL(value, STAND_IN_ORIGIN);
	} catch {
		return AFTER_AUTH_PATH;
	}
	if (url.origin !== STAND_IN_ORIGIN || isAuthPath(url.pathname)) {
		return AFTER_AUTH_PATH;
	}

	return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * The invite in a `redirect_url` back to an invite link (`/invite?id=…&token=…`), so signing up from it can
 * use the invite: on an invite-only instance that is what lets a new account be created.
 */
export function inviteInRedirect(
	path: string,
): { inviteId: string; inviteHash: string } | null {
	const url = new URL(path, STAND_IN_ORIGIN);
	if (url.pathname !== "/invite") return null;
	const inviteId = url.searchParams.get("id");
	const inviteHash = url.searchParams.get("token");
	return inviteId && inviteHash ? { inviteId, inviteHash } : null;
}
