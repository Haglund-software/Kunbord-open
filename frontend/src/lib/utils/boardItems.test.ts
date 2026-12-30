import { describe, expect, it } from "vitest";
import type { Board } from "@/lib/types/board";
import type { Item } from "@/lib/types/item";
import { Priorities } from "@/lib/types/item";
import {
	insertItemAt,
	insertItemAtHead,
	moveItems,
	removeItem,
	removeItems,
	updateItems,
} from "./boardItems";

function makeItem(id: string, previousItem: string | null): Item {
	return {
		id,
		boardId: "board-1",
		name: id,
		description: "",
		categoryId: null,
		assigneeUserId: null,
		colorTag: null,
		previousItem,
		priority: Priorities.None,
	};
}

function makeBoard(items: Array<Item>, id = "board-1"): Board {
	return {
		id,
		name: "Board",
		description: "",
		previousBoard: null,
		boardColorId: "c1",
		boardColor: { id: "c1", name: "Blue", hexCode: "#0000ff" },
		items,
	};
}

const links = (board: Board) =>
	board.items.map((item) => [item.id, item.previousItem]);

describe("insertItemAtHead", () => {
	it("puts the item first and links the old head to it", () => {
		const [board] = insertItemAtHead(
			[makeBoard([makeItem("a", null), makeItem("b", "a")])],
			"board-1",
			makeItem("new", null),
		);
		expect(links(board)).toEqual([
			["new", null],
			["a", "new"],
			["b", "a"],
		]);
	});

	it("keeps existing items when no head is found", () => {
		const [board] = insertItemAtHead(
			[makeBoard([makeItem("a", "missing")])],
			"board-1",
			makeItem("new", null),
		);
		expect(board.items.map((item) => item.id)).toEqual(["new", "a"]);
	});
});

describe("removeItem", () => {
	it("links the successor to the removed item's predecessor", () => {
		const [board] = removeItem(
			[
				makeBoard([
					makeItem("a", null),
					makeItem("b", "a"),
					makeItem("c", "b"),
				]),
			],
			"board-1",
			"b",
		);
		expect(links(board)).toEqual([
			["a", null],
			["c", "a"],
		]);
	});

	it("undoes insertItemAtHead", () => {
		const boards = [makeBoard([makeItem("a", null), makeItem("b", "a")])];
		const inserted = insertItemAtHead(boards, "board-1", makeItem("new", null));
		expect(links(removeItem(inserted, "board-1", "new")[0])).toEqual(
			links(boards[0]),
		);
	});

	it("leaves other boards and unknown items untouched", () => {
		const other = makeBoard([makeItem("x", null)], "board-2");
		const boards = [makeBoard([makeItem("a", null)]), other];
		const result = removeItem(boards, "board-1", "missing");
		expect(result[0]).toBe(boards[0]);
		expect(result[1]).toBe(other);
	});
});

const abc = () =>
	makeBoard([makeItem("a", null), makeItem("b", "a"), makeItem("c", "b")]);

describe("insertItemAt", () => {
	it("links the item between its neighbours", () => {
		const [board] = insertItemAt([abc()], "board-1", 2, makeItem("new", null));
		expect(links(board)).toEqual([
			["a", null],
			["b", "a"],
			["new", "b"],
			["c", "new"],
		]);
	});

	it("appends at the end", () => {
		const [board] = insertItemAt([abc()], "board-1", 3, makeItem("new", null));
		expect(links(board).at(-1)).toEqual(["new", "c"]);
	});
});

describe("moveItems", () => {
	it("moves an item down within a board", () => {
		const [board] = moveItems([abc()], {
			itemIds: new Set(["a"]),
			boardId: "board-1",
			afterItemId: "c",
		});
		expect(links(board)).toEqual([
			["b", null],
			["c", "b"],
			["a", "c"],
		]);
	});

	it("moves an item up within a board", () => {
		const [board] = moveItems([abc()], {
			itemIds: new Set(["c"]),
			boardId: "board-1",
			afterItemId: null,
		});
		expect(links(board)).toEqual([
			["c", null],
			["a", "c"],
			["b", "a"],
		]);
	});

	it("moves an item to another board and sets its board", () => {
		const target = makeBoard([makeItem("x", null)], "board-2");
		const [source, moved] = moveItems([abc(), target], {
			itemIds: new Set(["b"]),
			boardId: "board-2",
			afterItemId: "x",
		});
		expect(links(source)).toEqual([
			["a", null],
			["c", "a"],
		]);
		expect(links(moved)).toEqual([
			["x", null],
			["b", "x"],
		]);
		expect(moved.items[1].boardId).toBe("board-2");
	});

	it("moves an item to an empty board", () => {
		const [, moved] = moveItems([abc(), makeBoard([], "board-2")], {
			itemIds: new Set(["a"]),
			boardId: "board-2",
			afterItemId: null,
		});
		expect(links(moved)).toEqual([["a", null]]);
	});

	it("goes on top when the item to follow isn't on the target board", () => {
		const target = makeBoard([makeItem("x", null)], "board-2");
		const [, moved] = moveItems([abc(), target], {
			itemIds: new Set(["b"]),
			boardId: "board-2",
			afterItemId: "a",
		});
		expect(links(moved)).toEqual([
			["b", null],
			["x", "b"],
		]);
	});

	it("moves items from several boards together, in board order", () => {
		const target = makeBoard(
			[makeItem("x", null), makeItem("y", "x"), makeItem("z", "y")],
			"board-2",
		);
		const [source, moved] = moveItems([abc(), target], {
			itemIds: new Set(["z", "c", "a"]),
			boardId: "board-2",
			afterItemId: "x",
		});
		expect(links(source)).toEqual([["b", null]]);
		expect(links(moved)).toEqual([
			["x", null],
			["a", "x"],
			["c", "a"],
			["z", "c"],
			["y", "z"],
		]);
		expect(moved.items.slice(1, 4).map((item) => item.boardId)).toEqual([
			"board-2",
			"board-2",
			"board-2",
		]);
	});

	it("moves the items that are left when some are gone", () => {
		const [board] = moveItems([abc()], {
			itemIds: new Set(["a", "gone"]),
			boardId: "board-1",
			afterItemId: "c",
		});
		expect(board.items.map((item) => item.id)).toEqual(["b", "c", "a"]);
	});

	it.each([
		{ itemIds: new Set(["a"]), boardId: "missing", afterItemId: null },
		{ itemIds: new Set(["missing"]), boardId: "board-1", afterItemId: null },
	])("changes nothing without the item or its board: %o", (move) => {
		const boards = [abc()];
		const [board] = moveItems(boards, move);
		expect(board).toBe(boards[0]);
	});
});

describe("removeItems", () => {
	it("links the next item past a removed run", () => {
		const board = makeBoard([
			makeItem("a", null),
			makeItem("b", "a"),
			makeItem("c", "b"),
			makeItem("d", "c"),
		]);
		const [result] = removeItems([board], new Set(["b", "c"]));
		expect(links(result)).toEqual([
			["a", null],
			["d", "a"],
		]);
	});

	it("removes items across boards and keeps untouched boards", () => {
		const other = makeBoard([makeItem("x", null)], "board-3");
		const boards = [abc(), makeBoard([makeItem("y", null)], "board-2"), other];
		const result = removeItems(boards, new Set(["a", "y"]));
		expect(links(result[0])).toEqual([
			["b", null],
			["c", "b"],
		]);
		expect(result[1].items).toEqual([]);
		expect(result[2]).toBe(other);
	});
});

describe("updateItems", () => {
	it("updates only the listed items and keeps other boards", () => {
		const other = makeBoard([makeItem("x", null)], "board-2");
		const boards = [abc(), other];
		const result = updateItems(boards, new Set(["b"]), {
			priority: Priorities.High,
		});
		expect(result[0].items.map((item) => item.priority)).toEqual([
			Priorities.None,
			Priorities.High,
			Priorities.None,
		]);
		expect(result[0].items[0]).toBe(boards[0].items[0]);
		expect(result[1]).toBe(other);
	});
});
