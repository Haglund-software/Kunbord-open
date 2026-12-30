import { describe, expect, it } from "vitest";
import { makeBoard } from "@/components/board/state/testBoards";
import { toItemMove } from "./boardDrop";

describe("toItemMove", () => {
	const shown = {
		a: makeBoard("a", ["One", "Two", "Three"]).items,
		b: makeBoard("b", ["Four", "Five"]).items,
	};
	type BoardId = keyof typeof shown;

	/**
	 * Drops a card where the boards haven't changed since the drag started, with
	 * `others` moving along.
	 */
	function drop(
		from: [BoardId, number],
		to: [BoardId, number] | null,
		others: Array<string> = [],
	) {
		const draggableId = `${from[0]}-${from[1]}`;
		return toItemMove(
			{
				draggableId,
				source: { droppableId: from[0], index: from[1] },
				destination: to && { droppableId: to[0], index: to[1] },
			},
			new Set([draggableId, ...others]),
			() => {
				const cards = to ? shown[to[0]] : [];
				return { shownAtStart: cards, current: cards };
			},
		);
	}

	it("lands below the card above it, within a board", () => {
		expect(drop(["a", 0], ["a", 2])).toEqual({
			itemIds: new Set(["a-0"]),
			boardId: "a",
			afterItemId: "a-2",
		});
		expect(drop(["a", 2], ["a", 1])).toEqual({
			itemIds: new Set(["a-2"]),
			boardId: "a",
			afterItemId: "a-0",
		});
	});

	it("lands below the card above it, on another board", () => {
		expect(drop(["a", 1], ["b", 1])).toEqual({
			itemIds: new Set(["a-1"]),
			boardId: "b",
			afterItemId: "b-0",
		});
		expect(drop(["a", 1], ["b", 2])?.afterItemId).toBe("b-1");
	});

	it("lands on top with no card above it", () => {
		expect(drop(["a", 1], ["a", 0])?.afterItemId).toBeNull();
		expect(drop(["a", 1], ["b", 0])?.afterItemId).toBeNull();
	});

	it("does nothing when dropped outside a board or on its own spot", () => {
		expect(drop(["a", 0], null)).toBeNull();
		expect(drop(["a", 1], ["a", 1])).toBeNull();
	});

	describe("with other cards moving along", () => {
		it("lands below the nearest card above that stays", () => {
			// Below b-1, which moves too: b-0 is what stays above.
			expect(drop(["a", 0], ["b", 2], ["b-1"])).toEqual({
				itemIds: new Set(["a-0", "b-1"]),
				boardId: "b",
				afterItemId: "b-0",
			});
		});

		it("lands on top when every card above moves too", () => {
			expect(drop(["a", 0], ["b", 1], ["b-0"])?.afterItemId).toBeNull();
		});

		it("counts the ones above the drop, which are still in the list", () => {
			// Shown without the dragged a-0: a-1 (moves too), a-2.
			expect(drop(["a", 0], ["a", 2], ["a-1"])?.afterItemId).toBe("a-2");
		});

		it("does nothing when they are all there already", () => {
			// a-0 below a-1, but a-1 moves too: both stay on top.
			expect(drop(["a", 0], ["a", 1], ["a-1"])).toBeNull();
		});
	});
});
