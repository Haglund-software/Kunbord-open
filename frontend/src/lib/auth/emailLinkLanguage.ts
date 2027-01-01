import type { createStore } from "jotai";
import type { EmailLinkSearch } from "@/lib/auth/authSearch";
import { LocaleAtom } from "@/utils/jotai/Locale";

interface LanguageContext {
	store: ReturnType<typeof createStore>;
}

/**
 * For the `beforeLoad` of the pages email links open: shows the page in the email's language, as its visitor is
 * often signed out and has no preference to follow. The pages it leads to, such as sign-in, stay in that language
 * until a signed-in user's own preference loads. Browser only, so the routes need `ssr: false`.
 */
export function applyEmailLinkLanguage(
	{ store }: LanguageContext,
	{ language }: EmailLinkSearch,
) {
	if (!language) return;
	document.documentElement.lang = language;
	store.set(LocaleAtom, language);
}
