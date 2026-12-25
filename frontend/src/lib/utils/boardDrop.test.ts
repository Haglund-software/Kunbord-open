import { describe, expect, it } from "vitest";
import { makeBoard } from "@/components/board/state/testBoards";
import { cardInteraction, toItemMove } from "./boardDrop";

describe("toItemMove", () => {
	const shown = {
		a: makeBoard("a", ["One", "Two", "Three"]).items,
		b: makeBoard("b", ["Four", "Five"]).items,
	};
	type BoardId = keyof typeof shown;

	/** Drops a card where the boards haven't changed since the drag started. */
	function drop(from: [BoardId, number], to: [BoardId, number] | null) {
		return toItemMove(
			{
				draggableId: `${from[0]}-${from[1]}`,
				source: { droppableId: from[0], index: from[1] },
				destination: to && { droppableId: to[0], index: to[1] },
			},
			() => {
				const cards = to ? shown[to[0]] : [];
				return { shownAtStart: cards, current: cards };
			},
		);
	}

	it("lands below the card above it, within a board", () => {
		expect(drop(["a", 0], ["a", 2])).toEqual({
			itemId: "a-0",
			boardId: "a",
			afterItemId: "a-2",
		});
		expect(drop(["a", 2], ["a", 1])).toEqual({
			itemId: "a-2",
			boardId: "a",
			afterItemId: "a-0",
		});
	});

	it("lands below the card above it, on another board", () => {
		expect(drop(["a", 1], ["b", 1])).toEqual({
			itemId: "a-1",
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
});

describe("cardInteraction", () => {
	const editable = {
		multiselect: false,
		searchOpen: false,
		canEditItems: true,
	};

	it("drags cards a user can edit", () => {
		expect(cardInteraction(editable)).toBe("drag");
	});

	it("selects in multiselect, before anything else", () => {
		expect(
			cardInteraction({ ...editable, multiselect: true, searchOpen: true }),
		).toBe("select");
	});

	it("pauses drags while the board's search is open", () => {
		expect(cardInteraction({ ...editable, searchOpen: true })).toBe("paused");
	});

	it("is read-only without edit access", () => {
		expect(cardInteraction({ ...editable, canEditItems: false })).toBe(
			"static",
		);
	});
});
