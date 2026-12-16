import { STATIC_BOARD_COLORS } from "@/data/staticColors";
import type { Locale } from "@/i18n/ITranslations";
import type { Board } from "@/lib/types/board";
import type { Category } from "@/lib/types/category";
import type { Item } from "@/lib/types/item";

export type BoardTableSort = "board" | "name" | "priority";

export const BOARD_TABLE_SORTS: ReadonlyArray<BoardTableSort> = [
	"board",
	"name",
	"priority",
];

export const BOARD_TABLE_PAGE_SIZE = 20;

/** Board filter value for "every board". */
export const ALL_BOARDS = "all";

export interface BoardTableRow {
	item: Item;
	board: { id: string; name: string; hex: string | null };
	category: { name: string; hex: string | null } | null;
	/** Position of the board, then of the item on it, for board-order sorting. */
	boardIndex: number;
	itemIndex: number;
}

/** Flattens boards into one row per item, in board display order. */
export function buildBoardTableRows(
	boards: ReadonlyArray<Board>,
	categories: ReadonlyArray<Category>,
): Array<BoardTableRow> {
	const categoryById = new Map(categories.map((c) => [c.id, c]));
	const hexByColorId = new Map(
		STATIC_BOARD_COLORS.map((c) => [c.id, c.hexCode]),
	);

	return boards.flatMap((board, boardIndex) =>
		board.items.map((item, itemIndex) => {
			const category = item.categoryId
				? categoryById.get(item.categoryId)
				: undefined;
			return {
				item,
				board: {
					id: board.id,
					name: board.name,
					hex: board.boardColor.hexCode,
				},
				category: category
					? {
							name: category.name,
							hex: category.colorTagId
								? (hexByColorId.get(category.colorTagId) ?? null)
								: null,
						}
					: null,
				boardIndex,
				itemIndex,
			};
		}),
	);
}

/** Keeps rows on `boardId` (or all) whose name, description, board or category match. */
export function filterBoardTableRows(
	rows: ReadonlyArray<BoardTableRow>,
	{ query, boardId }: { query: string; boardId: string },
	locale: Locale,
): Array<BoardTableRow> {
	const needle = query.trim().toLocaleLowerCase(locale);
	return rows.filter((row) => {
		if (boardId !== ALL_BOARDS && row.board.id !== boardId) return false;
		if (!needle) return true;
		return [
			row.item.name,
			row.item.description,
			row.board.name,
			row.category?.name ?? "",
		].some((value) => value.toLocaleLowerCase(locale).includes(needle));
	});
}

export function sortBoardTableRows(
	rows: ReadonlyArray<BoardTableRow>,
	sort: BoardTableSort,
	locale: Locale,
): Array<BoardTableRow> {
	const byBoard = (a: BoardTableRow, b: BoardTableRow) =>
		a.boardIndex - b.boardIndex || a.itemIndex - b.itemIndex;
	const compare: Record<
		BoardTableSort,
		(a: BoardTableRow, b: BoardTableRow) => number
	> = {
		board: byBoard,
		name: (a, b) => a.item.name.localeCompare(b.item.name, locale),
		priority: (a, b) => b.item.priority - a.item.priority || byBoard(a, b),
	};
	return [...rows].sort(compare[sort]);
}
