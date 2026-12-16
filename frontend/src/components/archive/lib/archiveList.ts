import type { Locale } from "@/i18n/ITranslations";
import type { ArchivedItem } from "@/lib/types/archive";

export type ArchiveSort = "newest" | "oldest" | "name" | "priority";

export const ARCHIVE_SORTS: ReadonlyArray<ArchiveSort> = [
	"newest",
	"oldest",
	"name",
	"priority",
];

export const ARCHIVE_PAGE_SIZE = 20;

/** Backend cap for one restore or delete request. */
export const ARCHIVE_BULK_MAX = 100;

/** Case-insensitive match on name, description and source board. */
export function filterArchivedItems(
	items: ReadonlyArray<ArchivedItem>,
	query: string,
	locale: Locale,
): Array<ArchivedItem> {
	const needle = query.trim().toLocaleLowerCase(locale);
	if (!needle) return [...items];
	return items.filter((item) =>
		[item.name, item.description, item.sourceBoardName ?? ""].some((value) =>
			value.toLocaleLowerCase(locale).includes(needle),
		),
	);
}

export function sortArchivedItems(
	items: ReadonlyArray<ArchivedItem>,
	sort: ArchiveSort,
	locale: Locale,
): Array<ArchivedItem> {
	const byNewest = (a: ArchivedItem, b: ArchivedItem) =>
		Date.parse(b.archivedAt) - Date.parse(a.archivedAt);
	const compare: Record<
		ArchiveSort,
		(a: ArchivedItem, b: ArchivedItem) => number
	> = {
		newest: byNewest,
		oldest: (a, b) => -byNewest(a, b),
		name: (a, b) => a.name.localeCompare(b.name, locale),
		priority: (a, b) => b.priority - a.priority || byNewest(a, b),
	};
	return [...items].sort(compare[sort]);
}

export function formatArchivedAt(iso: string, locale: Locale) {
	return new Intl.DateTimeFormat(locale === "no" ? "nb-NO" : "en-GB", {
		dateStyle: "medium",
		timeStyle: "short",
	}).format(new Date(iso));
}
