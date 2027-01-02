import type { Locale } from "@/i18n/translations";
import { colorLabel } from "@/lib/colorLabel";
import type { BoardSummary } from "@/lib/types/board";
import { textMatcher } from "@/lib/utils/textMatcher";

/** The boards with `query` in their name, description or colour's name. */
export function filterBoards(
	boards: Array<BoardSummary>,
	query: string,
	locale: Locale,
): Array<BoardSummary> {
	const matches = textMatcher(query, locale);
	if (matches === null) return boards;
	return boards.filter(({ name, description, boardColor }) =>
		matches([
			name,
			description ?? "",
			boardColor ? colorLabel(boardColor.name, locale) : "",
		]),
	);
}
