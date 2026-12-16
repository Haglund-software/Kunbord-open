import { BoardColumnLayout } from "@/lib/types/workspaceSettings";

/**
 * Most boards per row in the Auto layout, per Chakra breakpoint. Below `sm` every
 * layout shows one board per row.
 */
export const AUTO_MAX_BOARDS_PER_ROW = {
	base: 1,
	sm: 2,
	md: 3,
	lg: 4,
	xl: 5,
	"2xl": 6,
} as const;

/**
 * Boards per row for the workspace's column layout: with `wrap` off, how many
 * boards fit on screen before the row scrolls sideways. `breakpointCap` is the
 * {@link AUTO_MAX_BOARDS_PER_ROW} value for the current screen width.
 */
export function getBoardsPerRow(
	layout: BoardColumnLayout,
	boardCount: number,
	breakpointCap: number,
	wrap = true,
): number {
	if (breakpointCap <= 1) return 1;
	if (layout !== BoardColumnLayout.Auto) {
		const forced = layout + 1;
		// Without wrapping, fewer boards than columns stretch to fill the row.
		return wrap ? forced : Math.min(forced, Math.max(boardCount, 1));
	}
	if (boardCount <= 1) return 1;

	const widest = Math.min(boardCount, breakpointCap);
	if (!wrap) return widest;
	// Balance the rows: 5 boards with room for 4 become 3 + 2, not 4 + 1.
	const rowCount = Math.ceil(boardCount / widest);
	return Math.ceil(boardCount / rowCount);
}

/** Splits `items` into rows of `perRow`; the last row may be shorter. */
export function chunkIntoRows<T>(
	items: ReadonlyArray<T>,
	perRow: number,
): Array<Array<T>> {
	const size = Math.max(1, perRow);
	const rows: Array<Array<T>> = [];
	for (let i = 0; i < items.length; i += size) {
		rows.push(items.slice(i, i + size));
	}
	return rows;
}

export interface BoardRow {
	/** Changes when the row's boards do, which starts it over at equal sizes. */
	key: string;
	ids: Array<string>;
}

/**
 * How the boards are laid out:
 * - `focus`: one board, alone.
 * - `rows`: rows of `perRow` boards, stacked; the last row may be shorter.
 * - `scroll`: one row, wider than the screen, that scrolls sideways.
 */
export interface BoardArrangement {
	kind: "focus" | "rows" | "scroll";
	/** Boards that fit across the screen. */
	perRow: number;
	rows: Array<BoardRow>;
}

/**
 * Lays out `boardIds` for the workspace's column layout. With `wrap` off,
 * boards that don't fit stay on one row that scrolls sideways. `breakpointCap`
 * is the {@link AUTO_MAX_BOARDS_PER_ROW} value for the screen width.
 */
export function arrangeBoards(
	boardIds: ReadonlyArray<string>,
	{
		layout,
		wrap,
		breakpointCap,
		focusedId,
	}: {
		layout: BoardColumnLayout;
		wrap: boolean;
		breakpointCap: number;
		focusedId: string | undefined;
	},
): BoardArrangement {
	const row = (ids: ReadonlyArray<string>, perRow: number): BoardRow => ({
		key: `${perRow}:${ids.join(",")}`,
		ids: [...ids],
	});

	if (focusedId !== undefined) {
		return { kind: "focus", perRow: 1, rows: [row([focusedId], 1)] };
	}

	const perRow = getBoardsPerRow(layout, boardIds.length, breakpointCap, wrap);
	if (!wrap && boardIds.length > perRow) {
		return { kind: "scroll", perRow, rows: [row(boardIds, perRow)] };
	}
	return {
		kind: "rows",
		perRow,
		rows: chunkIntoRows(boardIds, perRow).map((ids) => row(ids, perRow)),
	};
}

/**
 * Equal whole-number percentages that add up to 100, with the remainder on the
 * middle panels: 3 → [33, 34, 33], 6 → [16, 17, 17, 17, 17, 16].
 */
export function equalSizes(count: number): Array<number> {
	if (count <= 0) return [];
	const base = Math.floor(100 / count);
	const remainder = 100 - base * count;
	const start = Math.floor((count - remainder) / 2);
	return Array.from({ length: count }, (_, i) =>
		i >= start && i < start + remainder ? base + 1 : base,
	);
}
