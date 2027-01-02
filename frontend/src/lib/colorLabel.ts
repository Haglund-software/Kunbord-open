import { type Locale, translations } from "@/i18n/translations";

/** A palette colour's name in the user's language. */
export function colorLabel(name: string, locale: Locale): string {
	const names: Partial<Record<string, string>> =
		translations[locale].common.colorNames;
	// A newer backend can have a colour this version of the app doesn't know.
	return names[name] ?? name;
}
