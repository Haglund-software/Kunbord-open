/** Search params of sign-in and sign-up: where to go once signed in. Read with `safeRedirectPath`. */
export interface RedirectSearch {
	redirect_url?: string;
}

export function validateRedirectSearch(
	search: Record<string, unknown>,
): RedirectSearch {
	return typeof search.redirect_url === "string"
		? { redirect_url: search.redirect_url }
		: {};
}

/** Search params of the pages email links open: `?userId=…&code=…`. */
export interface EmailLinkSearch {
	userId?: string;
	code?: string;
}

export function validateEmailLinkSearch(
	search: Record<string, unknown>,
): EmailLinkSearch {
	return {
		...(typeof search.userId === "string" ? { userId: search.userId } : {}),
		...(typeof search.code === "string" ? { code: search.code } : {}),
	};
}
