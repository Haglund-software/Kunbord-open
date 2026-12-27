import { describe, expect, it } from "vitest";
import { rowDroppableId, toBoardMove, withBoardMoved } from "./boardMove";

const IDS = ["a", "b", "c", "d", "e"];
const boards = IDS.map((id) => ({ id }));
const ONE_ROW = IDS.length;

type Spot = [row: number, index: number];

/** Drags the board at `from` to `to`; null is outside the rows. */
function drop(from: Spot, to: Spot | null, rowLength: number) {
	const at = ([row, index]: Spot) => ({
		droppableId: rowDroppableId(row),
		index,
	});
	return toBoardMove(
		{
			draggableId: IDS[from[0] * rowLength + from[1]],
			source: at(from),
			destination: to && at(to),
		},
		IDS,
		rowLength,
	);
}

/** The order after that drag. */
function orderAfter(from: Spot, to: Spot, rowLength: number) {
	const move = drop(from, to, rowLength);
	return (move ? withBoardMoved(boards, move) : boards)
		.map((board) => board.id)
		.join("");
}

describe("toBoardMove", () => {
	it("lands after the board on its left, in both directions", () => {
		expect(drop([0, 0], [0, 2], ONE_ROW)).toEqual({
			boardId: "a",
			afterBoardId: "c",
		});
		expect(drop([0, 3], [0, 1], ONE_ROW)).toEqual({
			boardId: "d",
			afterBoardId: "a",
		});
	});

	it("lands first with no board on its left", () => {
		expect(drop([0, 2], [0, 0], ONE_ROW)).toEqual({
			boardId: "c",
			afterBoardId: null,
		});
	});

	it("does nothing when dropped outside the rows or on its own spot", () => {
		expect(drop([0, 1], null, ONE_ROW)).toBeNull();
		expect(drop([0, 1], [0, 1], ONE_ROW)).toBeNull();
		expect(drop([1, 0], [1, 0], 2)).toBeNull();
	});

	// Rows of two: ab / cd / e
	it("stays on the spot it was dropped on in another row", () => {
		expect(orderAfter([0, 0], [1, 0], 2)).toBe("bcade");
		expect(orderAfter([0, 0], [1, 1], 2)).toBe("bcdae");
		expect(orderAfter([2, 0], [0, 1], 2)).toBe("aebcd");
		expect(orderAfter([1, 1], [0, 0], 2)).toBe("dabce");
	});

	it("gets the last spot of a full row when dropped after it", () => {
		expect(orderAfter([0, 0], [1, 2], 2)).toBe("bcdae");
		expect(orderAfter([2, 0], [0, 2], 2)).toBe("aebcd");
		expect(orderAfter([1, 0], [0, 2], 2)).toBe("acbde");
	});

	it("goes last when dropped after the last board", () => {
		expect(orderAfter([0, 0], [2, 0], 2)).toBe("bcdea");
		expect(orderAfter([0, 0], [2, 1], 2)).toBe("bcdea");
		expect(drop([2, 0], [2, 1], 2)).toBeNull();
	});
});

describe("withBoardMoved", () => {
	const order = (boardId: string, afterBoardId: string | null) =>
		withBoardMoved(boards, { boardId, afterBoardId })
			.map((board) => board.id)
			.join("");

	it("puts the board after the other, or first", () => {
		expect(order("a", "c")).toBe("bcade");
		expect(order("d", null)).toBe("dabce");
	});

	it("changes nothing once the boards are in that order", () => {
		expect(order("b", "a")).toBe("abcde");
		expect(order("a", null)).toBe("abcde");
	});

	it("changes nothing when a board is gone", () => {
		expect(order("gone", "a")).toBe("abcde");
		expect(order("a", "gone")).toBe("abcde");
	});
});
