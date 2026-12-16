/**
 * Join page must parse `/invite?id={id}&token={token}` later.
 */
export function buildWorkspaceInviteUrl(
	id: string,
	token: string,
	origin = typeof window !== "undefined" ? window.location.origin : "",
): string {
	const url = new URL("/invite", origin || "http://localhost");
	url.searchParams.set("id", id);
	url.searchParams.set("token", token);
	if (!origin) {
		return `${url.pathname}${url.search}`;
	}
	return url.toString();
}
