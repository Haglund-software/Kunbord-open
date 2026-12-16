import type { Locale } from "./ITranslations";

function preferredLanguages(): ReadonlyArray<string> {
	if (typeof navigator === "undefined") return [];
	return navigator.languages.length > 0
		? navigator.languages
		: [navigator.language];
}

/**
 * The first supported language in the browser's preferred languages
 * (`nb-NO`, `nn` and `no` are Norwegian), or null when none is supported.
 *
 * Read on the device only, to preselect a language the user then confirms.
 * It is not stored or sent anywhere on its own; the browser already sends the
 * same list as `Accept-Language` with every request.
 */
export function browserLocale(
	languages: ReadonlyArray<string> = preferredLanguages(),
): Locale | null {
	for (const tag of languages) {
		const primary = tag.trim().split("-")[0]?.toLowerCase();
		if (primary === "en") return "en";
		if (primary === "no" || primary === "nb" || primary === "nn") return "no";
	}
	return null;
}
