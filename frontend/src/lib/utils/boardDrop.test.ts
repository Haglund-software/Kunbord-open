import { describe, expect, it } from "vitest";
import { cardInteraction, toItemMove } from "./boardDrop";

const editor = { canEditItems: true, multiselect: false };
const drop = (from: [string, number], to: [string, number] | null) => ({
	source: { droppableId: from[0], index: from[1] },
	destination: to && { droppableId: to[0], index: to[1] },
});

describe("toItemMove", () => {
	it("moves within a board and across boards", () => {
		expect(toItemMove(drop(["a", 0], ["a", 2]), editor)).toEqual({
			from: { boardId: "a", index: 0 },
			to: { boardId: "a", index: 2 },
		});
		expect(toItemMove(drop(["a", 1], ["b", 0]), editor)).toEqual({
			from: { boardId: "a", index: 1 },
			to: { boardId: "b", index: 0 },
		});
	});

	it("does nothing when dropped outside a board or on its own spot", () => {
		expect(toItemMove(drop(["a", 0], null), editor)).toBeNull();
		expect(toItemMove(drop(["a", 1], ["a", 1]), editor)).toBeNull();
	});

	it("does nothing for a user who can't move cards right now", () => {
		const move = drop(["a", 0], ["b", 0]);
		expect(
			toItemMove(move, { canEditItems: false, multiselect: false }),
		).toBeNull();
		expect(
			toItemMove(move, { canEditItems: true, multiselect: true }),
		).toBeNull();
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
