// @vitest-environment jsdom

import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mirrorBoardsCache } from "@/lib/hooks/boardsStore";
import type { Board } from "@/lib/types/board";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { applyBoardsUpdate, queryKeys } from "@/queries";
import {
	clearSearchAtom,
	dropOldSearchAtom,
	searchQueryAtom,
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
	it("filters every board, ignoring case and spaces", () => {
		store.set(searchQueryAtom, "  PE ");
		expect(names("a")).toEqual(["Pears"]);
		expect(names("b")).toEqual([]);

		store.set(searchQueryAtom, "EA");
		expect(names("a")).toEqual(["Pears"]);
		expect(names("b")).toEqual(["Bread"]);
	});

	it("shows every item while there is nothing to look for", () => {
		store.set(searchQueryAtom, "   ");
		expect(names("a")).toEqual(["Apples", "Pears", "Plums"]);
		expect(names("b")).toEqual(["Bread"]);
	});

	it("looks in the description too", () => {
		const [board] = [makeBoard("a", ["Apples", "Pears"])];
		board.items[0].description = "Green and sour";
		queryClient.setQueryData(key, [board]);

		store.set(searchQueryAtom, "sour");
		expect(names("a")).toEqual(["Apples"]);
	});

	it("keeps a board's list while the same items match", () => {
		store.set(searchQueryAtom, "p");
		const before = store.get(visibleItemsAtom("a"));

		store.set(searchQueryAtom, "P ");
		expect(store.get(visibleItemsAtom("a"))).toBe(before);

		applyBoardsUpdate(queryClient, key, (boards: Array<Board>) =>
			boards.map((board) =>
				board.id === "b" ? { ...board, name: "Renamed" } : board,
			),
		);
		expect(store.get(visibleItemsAtom("a"))).toBe(before);
	});

	it("doesn't follow the user to another workspace, or back", () => {
		store.set(searchQueryAtom, "pears");

		store.set(SelectedWorkspaceIdAtom, "ws-2");
		expect(store.get(searchQueryAtom)).toBe("");
		store.set(dropOldSearchAtom);

		store.set(SelectedWorkspaceIdAtom, WORKSPACE);
		expect(store.get(searchQueryAtom)).toBe("");
		expect(names("a")).toHaveLength(3);
	});

	it("survives leaving the boards within a workspace", () => {
		store.set(searchQueryAtom, "pears");
		store.set(dropOldSearchAtom);
		expect(store.get(searchQueryAtom)).toBe("pears");
	});

	it("is forgotten on sign-out", () => {
		store.set(searchQueryAtom, "pears");
		store.set(clearSearchAtom);
		expect(store.get(searchQueryAtom)).toBe("");
	});
});
