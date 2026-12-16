import type { Locale } from "@/i18n/translations";
import type { Item } from "@/lib/types/item";

export function filterBoardItems(
	items: Array<Item>,
	opts: {
		normalizedSearch: string;
		locale: Locale;
	},
): Array<Item> {
	const q = opts.normalizedSearch;
	if (q.length === 0) return items;
	return items.filter(
		(it) =>
			it.name.toLocaleLowerCase(opts.locale).includes(q) ||
			it.description.toLocaleLowerCase(opts.locale).includes(q),
	);
}
