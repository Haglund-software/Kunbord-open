// @vitest-environment jsdom

import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mirrorBoardsCache } from "@/lib/hooks/boardsStore";
import type { Board } from "@/lib/types/board";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { applyBoardsUpdate, queryKeys } from "@/queries";
import {
	clearSearchesAtom,
	closeSearchAtom,
	openSearchAtom,
	setSearchQueryAtom,
} from "./boardSearch";
import { makeBoard } from "./testBoards";
import { visibleItemsAtom } from "./visibleItems";

const WORKSPACE = "ws-1";
const key = queryKeys.boards(WORKSPACE);

let queryClient: QueryClient;
let store: ReturnType<typeof createStore>;
let stop: () => void;

const names = (boardId: string) =>
	store.get(visibleItemsAtom(boardId)).map((item) => item.name);

beforeEach(() => {
	queryClient = new QueryClient();
	store = createStore();
	store.set(SelectedWorkspaceIdAtom, WORKSPACE);
	queryClient.setQueryData(key, [
		makeBoard("a", ["Apples", "Pears", "Plums"]),
		makeBoard("b", ["Bread"]),
	]);
	stop = mirrorBoardsCache(queryClient, store, WORKSPACE);
});

afterEach(() => {
	stop();
	queryClient.clear();
	localStorage.clear();
});

describe("board search", () => {
	it("shows every item until a query is typed", () => {
		store.set(openSearchAtom, "a");
		expect(names("a")).toEqual(["Apples", "Pears", "Plums"]);
	});

	it("filters only its own board, ignoring case and spaces", () => {
		store.set(openSearchAtom, "a");
		store.set(setSearchQueryAtom, "a", "  PE ");
		expect(names("a")).toEqual(["Pears"]);
		expect(names("b")).toEqual(["Bread"]);
	});

	it("forgets the query when closed, and opens empty again", () => {
		store.set(openSearchAtom, "a");
		store.set(setSearchQueryAtom, "a", "pears");
		store.set(closeSearchAtom, "a");
		expect(names("a")).toHaveLength(3);

		store.set(openSearchAtom, "a");
		expect(names("a")).toHaveLength(3);
	});

	it("ignores typing into a closed search box", () => {
		store.set(setSearchQueryAtom, "a", "pears");
		expect(names("a")).toHaveLength(3);
	});

	it("keeps a board's result when another board changes", () => {
		store.set(openSearchAtom, "a");
		store.set(setSearchQueryAtom, "a", "p");
		const before = store.get(visibleItemsAtom("a"));

		applyBoardsUpdate(queryClient, key, (boards: Array<Board>) =>
			boards.map((board) =>
				board.id === "b" ? { ...board, name: "Renamed" } : board,
			),
		);

		expect(store.get(visibleItemsAtom("a"))).toBe(before);
	});

	it("closes every search box", () => {
		store.set(openSearchAtom, "a");
		store.set(setSearchQueryAtom, "a", "pears");
		store.set(clearSearchesAtom);
		expect(names("a")).toHaveLength(3);
	});
});
