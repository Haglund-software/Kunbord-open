// @vitest-environment jsdom

import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cacheBoards, makeBoard } from "@/components/board/state/testBoards";
import type { Board } from "@/lib/types/board";
import type { Item } from "@/lib/types/item";
import { moveItems } from "@/lib/utils/boardItems";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { applyBoardsUpdate, queryKeys } from "@/queries";
import { mirrorBoardsCache, PrivateBoardAtom } from "./boardsStore";

const WORKSPACE = "ws-1";
const itemsKey = (boardId: string) => queryKeys.boardItems(WORKSPACE, boardId);

const moveFirstDown = (boards: Array<Board>) =>
	moveItems(boards, {
		itemIds: new Set(["a-0"]),
		boardId: "a",
		afterItemId: "a-1",
	});
const moveToOther = (boards: Array<Board>) =>
	moveItems(boards, {
		itemIds: new Set(["a-0"]),
		boardId: "b",
		afterItemId: null,
	});

let queryClient: QueryClient;
let store: ReturnType<typeof createStore>;
let stop: () => void;

/** Every board's item ids, as the components see them. */
const shown = () =>
	store
		.get(PrivateBoardAtom)
		?.map((board) => board.items.map((item) => item.id));

/** Starts a fetch of a board's items that the test answers itself. */
function startFetch(boardId: string) {
	let answer: (items: Array<Item>) => void = () => {};
	const done = queryClient.prefetchQuery({
		queryKey: itemsKey(boardId),
		queryFn: () =>
			new Promise<Array<Item>>((resolve) => {
				answer = resolve;
			}),
		staleTime: 0,
	});
	return { answer: (items: Array<Item>) => answer(items), done };
}

beforeEach(() => {
	queryClient = new QueryClient();
	store = createStore();
	store.set(SelectedWorkspaceIdAtom, WORKSPACE);
	cacheBoards(queryClient, WORKSPACE, [
		makeBoard("a", ["One", "Two"]),
		makeBoard("b", ["One"]),
	]);
	stop = mirrorBoardsCache(queryClient, store, WORKSPACE);
});

afterEach(() => {
	stop();
	queryClient.clear();
	localStorage.clear();
	vi.useRealTimers();
});

describe("mirrorBoardsCache", () => {
	it("puts the cached boards and their items together", () => {
		expect(store.get(PrivateBoardAtom)).toEqual([
			makeBoard("a", ["One", "Two"]),
			makeBoard("b", ["One"]),
		]);
	});

	it("changes in the same task as the cache, and tells subscribers at once", () => {
		const listener = vi.fn();
		store.sub(PrivateBoardAtom, listener);

		applyBoardsUpdate(queryClient, WORKSPACE, moveFirstDown);

		expect(listener).toHaveBeenCalledTimes(1);
		expect(shown()).toEqual([["a-1", "a-0"], ["b-0"]]);
	});

	it("shows a move between two boards as one change", () => {
		const seen: Array<unknown> = [];
		store.sub(PrivateBoardAtom, () => seen.push(shown()));

		applyBoardsUpdate(queryClient, WORKSPACE, moveToOther);

		expect(seen).toEqual([[["a-1"], ["a-0", "b-0"]]]);
	});

	it("keeps the boards a write didn't touch", () => {
		const before = store.get(PrivateBoardAtom);
		applyBoardsUpdate(queryClient, WORKSPACE, moveFirstDown);
		const after = store.get(PrivateBoardAtom);

		expect(after?.[0]).not.toBe(before?.[0]);
		expect(after?.[1]).toBe(before?.[1]);
	});

	it("keeps every board when a refetch brings nothing new", () => {
		const listener = vi.fn();
		store.sub(PrivateBoardAtom, listener);

		cacheBoards(queryClient, WORKSPACE, [
			makeBoard("a", ["One", "Two"]),
			makeBoard("b", ["One"]),
		]);

		expect(listener).not.toHaveBeenCalled();
	});

	it("keeps a card on the board fetched last when two boards have it", () => {
		vi.useFakeTimers();
		const moved = makeBoard("a", ["One"]).items;

		// A teammate moved it to b, and only b has been fetched since.
		vi.advanceTimersByTime(1000);
		queryClient.setQueryData(itemsKey("b"), moved);
		expect(shown()).toEqual([["a-1"], ["a-0"]]);

		// And back: a is now the newer one.
		vi.advanceTimersByTime(1000);
		queryClient.setQueryData(
			itemsKey("a"),
			makeBoard("a", ["One", "Two"]).items,
		);
		expect(shown()).toEqual([["a-0", "a-1"], []]);
	});

	it("ignores other workspaces' boards", () => {
		const listener = vi.fn();
		store.sub(PrivateBoardAtom, listener);

		cacheBoards(queryClient, "ws-2", [makeBoard("c", [])]);

		expect(listener).not.toHaveBeenCalled();
	});

	it("never shows another workspace's boards", () => {
		store.set(SelectedWorkspaceIdAtom, "ws-2");
		expect(store.get(PrivateBoardAtom)).toBeUndefined();
	});

	it("follows the cache when the boards are dropped", () => {
		queryClient.removeQueries({ queryKey: queryKeys.boardsAll(WORKSPACE) });
		expect(store.get(PrivateBoardAtom)).toBeUndefined();
	});

	it("stops copying once unsubscribed", () => {
		const before = store.get(PrivateBoardAtom);
		stop();
		applyBoardsUpdate(queryClient, WORKSPACE, moveFirstDown);
		expect(store.get(PrivateBoardAtom)).toBe(before);
	});
});

describe("applyBoardsUpdate", () => {
	it("names the boards it changed, and leaves the others' cache alone", () => {
		const before = queryClient.getQueryData(itemsKey("b"));
		expect(applyBoardsUpdate(queryClient, WORKSPACE, moveFirstDown)).toEqual([
			"a",
		]);
		expect(queryClient.getQueryData(itemsKey("b"))).toBe(before);

		expect(applyBoardsUpdate(queryClient, WORKSPACE, moveToOther)).toEqual([
			"a",
			"b",
		]);
	});

	it("is not undone by a refetch that was in flight", async () => {
		const fetching = startFetch("a");
		expect(queryClient.getQueryState(itemsKey("a"))?.fetchStatus).toBe(
			"fetching",
		);

		applyBoardsUpdate(queryClient, WORKSPACE, moveFirstDown);
		fetching.answer(makeBoard("a", ["One", "Two"]).items);
		await fetching.done;

		expect(shown()).toEqual([["a-1", "a-0"], ["b-0"]]);
		expect(queryClient.getQueryState(itemsKey("a"))?.fetchStatus).toBe("idle");
	});

	it("doesn't pass one moved card off as all of a board that is still loading", async () => {
		queryClient.removeQueries({ queryKey: itemsKey("b") });
		const fetching = startFetch("b");

		expect(applyBoardsUpdate(queryClient, WORKSPACE, moveToOther)).toEqual([
			"a",
			"b",
		]);
		expect(shown()).toEqual([["a-1"], []]);
		expect(queryClient.getQueryData(itemsKey("b"))).toBeUndefined();

		// And its first fetch goes on.
		fetching.answer(makeBoard("b", ["One"]).items);
		await fetching.done;
		expect(shown()).toEqual([["a-1"], ["b-0"]]);
	});

	it("leaves an empty cache empty", () => {
		queryClient.removeQueries({ queryKey: queryKeys.boardsAll(WORKSPACE) });
		expect(applyBoardsUpdate(queryClient, WORKSPACE, moveFirstDown)).toEqual(
			[],
		);
		expect(
			queryClient.getQueryData(queryKeys.boardNames(WORKSPACE)),
		).toBeUndefined();
	});
});
