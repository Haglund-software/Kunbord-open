import type { Locale } from "@/i18n/translations";
import { VALID_LOCALES } from "@/i18n/translations";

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

/** Search params of the pages email links open: `?userId=…&code=…&language=…`. */
export interface EmailLinkSearch {
	userId?: string;
	code?: string;
	/** The email's language. `applyEmailLinkLanguage` shows the page in it. */
	language?: Locale;
}

export function validateEmailLinkSearch(
	search: Record<string, unknown>,
): EmailLinkSearch {
	const language = VALID_LOCALES.find((locale) => locale === search.language);
	return {
		...(typeof search.userId === "string" ? { userId: search.userId } : {}),
		...(typeof search.code === "string" ? { code: search.code } : {}),
		...(language ? { language } : {}),
	};
}
