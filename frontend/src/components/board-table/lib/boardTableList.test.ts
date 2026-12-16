import { describe, expect, it } from "vitest";
import type { Board } from "@/lib/types/board";
import type { Item } from "@/lib/types/item";
import { Priorities } from "@/lib/types/item";
import {
	ALL_BOARDS,
	buildBoardTableRows,
	filterBoardTableRows,
	sortBoardTableRows,
} from "./boardTableList";

function makeItem(id: string, overrides: Partial<Item> = {}): Item {
	return {
		id,
		boardId: "",
		name: id,
		description: "",
		previousItem: null,
		colorTag: null,
		priority: Priorities.None,
		categoryId: null,
		assigneeUserId: null,
		...overrides,
	};
}

function makeBoard(id: string, items: Array<Item>): Board {
	return {
		id,
		name: `Board ${id}`,
		description: "",
		previousBoard: null,
		boardColorId: "c",
		boardColor: { id: "c", name: "Blue", hexCode: "#0000ff" },
		items,
	};
}

const boards = [
	makeBoard("1", [
		makeItem("b", { priority: Priorities.Low }),
		makeItem("a", { categoryId: "cat", description: "Release notes" }),
	]),
	makeBoard("2", [makeItem("c", { priority: Priorities.High })]),
];
const rows = buildBoardTableRows(boards, [{ id: "cat", name: "Marketing" }]);
const ids = (list: typeof rows) => list.map((row) => row.item.id);

describe("buildBoardTableRows", () => {
	it("flattens boards in display order with board and category info", () => {
		expect(ids(rows)).toEqual(["b", "a", "c"]);
		expect(rows[1]).toMatchObject({
			board: { id: "1", name: "Board 1", hex: "#0000ff" },
			category: { name: "Marketing", hex: null },
			boardIndex: 0,
			itemIndex: 1,
		});
		expect(rows[0].category).toBeNull();
	});
});

describe("filterBoardTableRows", () => {
	it("filters by board", () => {
		expect(
			ids(filterBoardTableRows(rows, { query: "", boardId: "2" }, "en")),
		).toEqual(["c"]);
	});

	it("matches name, description, board and category", () => {
		const search = (query: string) =>
			ids(filterBoardTableRows(rows, { query, boardId: ALL_BOARDS }, "en"));
		expect(search("RELEASE")).toEqual(["a"]);
		expect(search("marketing")).toEqual(["a"]);
		expect(search("board 2")).toEqual(["c"]);
		expect(search("  ")).toEqual(["b", "a", "c"]);
	});
});

describe("sortBoardTableRows", () => {
	it("sorts by board order, name or priority", () => {
		expect(ids(sortBoardTableRows(rows, "board", "en"))).toEqual([
			"b",
			"a",
			"c",
		]);
		expect(ids(sortBoardTableRows(rows, "name", "en"))).toEqual([
			"a",
			"b",
			"c",
		]);
		expect(ids(sortBoardTableRows(rows, "priority", "en"))).toEqual([
			"c",
			"b",
			"a",
		]);
	});
});
