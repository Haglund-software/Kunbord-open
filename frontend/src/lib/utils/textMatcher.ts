import type { Locale } from "@/i18n/translations";

/**
 * Tests whether one of some texts contains `query`, ignoring case and the
 * spaces around it. Null for an empty query, which has nothing to look for.
 */
export function textMatcher(
	query: string,
	locale: Locale,
): ((texts: ReadonlyArray<string>) => boolean) | null {
	const needle = query.trim().toLocaleLowerCase(locale);
	if (needle === "") return null;
	return (texts) =>
		texts.some((text) => text.toLocaleLowerCase(locale).includes(needle));
}
