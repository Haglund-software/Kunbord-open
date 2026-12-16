import { describe, expect, it } from "vitest";
import {
	AUTO_MAX_BOARDS_PER_ROW,
	arrangeBoards,
	chunkIntoRows,
	equalSizes,
	getBoardsPerRow,
} from "@/components/board/boardLayout";
import { BoardColumnLayout } from "@/lib/types/workspaceSettings";

describe("equalSizes", () => {
	it("adds up to 100 for every board count", () => {
		for (let count = 1; count <= 8; count++) {
			const sizes = equalSizes(count);
			expect(sizes).toHaveLength(count);
			expect(sizes.reduce((sum, size) => sum + size, 0)).toBe(100);
		}
	});

	it("puts the remainder on the middle panels", () => {
		expect(equalSizes(1)).toEqual([100]);
		expect(equalSizes(2)).toEqual([50, 50]);
		expect(equalSizes(3)).toEqual([33, 34, 33]);
		expect(equalSizes(6)).toEqual([16, 17, 17, 17, 17, 16]);
	});

	it("returns nothing for no panels", () => {
		expect(equalSizes(0)).toEqual([]);
	});
});

describe("getBoardsPerRow", () => {
	const { base, md, lg, xl } = AUTO_MAX_BOARDS_PER_ROW;

	it("shows one board per row on phones, whatever the layout", () => {
		expect(getBoardsPerRow(BoardColumnLayout.Auto, 6, base)).toBe(1);
		expect(getBoardsPerRow(BoardColumnLayout.Four, 6, base)).toBe(1);
	});

	it("fits every board on one row in Auto when there is room", () => {
		expect(getBoardsPerRow(BoardColumnLayout.Auto, 1, lg)).toBe(1);
		expect(getBoardsPerRow(BoardColumnLayout.Auto, 3, lg)).toBe(3);
		expect(getBoardsPerRow(BoardColumnLayout.Auto, 4, lg)).toBe(4);
	});

	it("balances the rows in Auto when the boards do not fit", () => {
		expect(getBoardsPerRow(BoardColumnLayout.Auto, 5, lg)).toBe(3);
		expect(getBoardsPerRow(BoardColumnLayout.Auto, 6, xl)).toBe(3);
		expect(getBoardsPerRow(BoardColumnLayout.Auto, 4, md)).toBe(2);
	});

	it("uses the forced column count", () => {
		expect(getBoardsPerRow(BoardColumnLayout.Two, 6, lg)).toBe(2);
		expect(getBoardsPerRow(BoardColumnLayout.Three, 6, lg)).toBe(3);
		expect(getBoardsPerRow(BoardColumnLayout.Four, 2, lg)).toBe(4);
	});

	it("fills the screen in Auto without wrapping, and scrolls the rest", () => {
		expect(getBoardsPerRow(BoardColumnLayout.Auto, 5, lg, false)).toBe(4);
		expect(getBoardsPerRow(BoardColumnLayout.Auto, 6, xl, false)).toBe(5);
		expect(getBoardsPerRow(BoardColumnLayout.Auto, 3, lg, false)).toBe(3);
		expect(getBoardsPerRow(BoardColumnLayout.Three, 6, lg, false)).toBe(3);
		expect(getBoardsPerRow(BoardColumnLayout.Auto, 6, base, false)).toBe(1);
	});

	it("stretches fewer boards than the forced count when not wrapping", () => {
		expect(getBoardsPerRow(BoardColumnLayout.Four, 2, lg, false)).toBe(2);
		expect(getBoardsPerRow(BoardColumnLayout.Four, 1, lg, false)).toBe(1);
		// Wrapping keeps the column width, so a short row leaves space.
		expect(getBoardsPerRow(BoardColumnLayout.Four, 2, lg)).toBe(4);
	});
});

describe("chunkIntoRows", () => {
	it("splits into full rows and a shorter last row", () => {
		expect(chunkIntoRows(["a", "b", "c", "d", "e"], 3)).toEqual([
			["a", "b", "c"],
			["d", "e"],
		]);
	});

	it("keeps everything on one row when it fits", () => {
		expect(chunkIntoRows(["a", "b"], 4)).toEqual([["a", "b"]]);
	});

	it("returns no rows for no items", () => {
		expect(chunkIntoRows([], 3)).toEqual([]);
	});
});

describe("arrangeBoards", () => {
	const { lg } = AUTO_MAX_BOARDS_PER_ROW;
	const ids = ["a", "b", "c", "d", "e"];
	const auto = {
		layout: BoardColumnLayout.Auto,
		breakpointCap: lg,
		focusedId: undefined,
	};

	it("shows the focused board alone", () => {
		expect(arrangeBoards(ids, { ...auto, wrap: true, focusedId: "c" })).toEqual(
			{ kind: "focus", perRow: 1, rows: [{ key: "1:c", ids: ["c"] }] },
		);
	});

	it("wraps into balanced rows", () => {
		expect(arrangeBoards(ids, { ...auto, wrap: true })).toEqual({
			kind: "rows",
			perRow: 3,
			rows: [
				{ key: "3:a,b,c", ids: ["a", "b", "c"] },
				{ key: "3:d,e", ids: ["d", "e"] },
			],
		});
	});

	it("keeps boards that don't fit on one row that scrolls", () => {
		expect(arrangeBoards(ids, { ...auto, wrap: false })).toEqual({
			kind: "scroll",
			perRow: 4,
			rows: [{ key: "4:a,b,c,d,e", ids }],
		});
	});

	it("doesn't scroll when every board fits", () => {
		expect(arrangeBoards(["a", "b"], { ...auto, wrap: false }).kind).toBe(
			"rows",
		);
	});

	it("gives a row a new key when its boards change", () => {
		const before = arrangeBoards(ids, { ...auto, wrap: true }).rows[1].key;
		const after = arrangeBoards(["a", "b", "c", "e", "d"], {
			...auto,
			wrap: true,
		}).rows[1].key;
		expect(after).not.toBe(before);
	});
});
