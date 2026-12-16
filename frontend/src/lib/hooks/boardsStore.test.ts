// @vitest-environment jsdom

import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Board } from "@/lib/types/board";
import type { Item } from "@/lib/types/item";
import { Priorities } from "@/lib/types/item";
import { moveItem } from "@/lib/utils/boardItems";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { applyBoardsUpdate, queryKeys } from "@/queries";
import { mirrorBoardsCache, PrivateBoardAtom } from "./boardsStore";

function makeItem(id: string, boardId: string, previousItem: string | null) {
	const item: Item = {
		id,
		boardId,
		name: id,
		description: "",
		categoryId: null,
		assigneeUserId: null,
		colorTag: null,
		previousItem,
		priority: Priorities.None,
	};
	return item;
}

function makeBoard(id: string, itemIds: Array<string>): Board {
	return {
		id,
		name: id,
		description: "",
		previousBoard: null,
		boardColorId: "c1",
		boardColor: { id: "c1", name: "Blue", hexCode: "#0000ff" },
		items: itemIds.map((itemId, i) =>
			makeItem(itemId, id, i === 0 ? null : itemIds[i - 1]),
		),
	};
}

const WORKSPACE = "ws-1";
const key = queryKeys.boards(WORKSPACE);
const moveFirstDown = (boards: Array<Board>) =>
	moveItem(boards, { boardId: "a", index: 0 }, { boardId: "a", index: 1 });

let queryClient: QueryClient;
let store: ReturnType<typeof createStore>;
let stop: () => void;

beforeEach(() => {
	queryClient = new QueryClient();
	store = createStore();
	store.set(SelectedWorkspaceIdAtom, WORKSPACE);
	queryClient.setQueryData(key, [
		makeBoard("a", ["a1", "a2"]),
		makeBoard("b", ["b1"]),
	]);
	stop = mirrorBoardsCache(queryClient, store, WORKSPACE);
});

afterEach(() => {
	stop();
	queryClient.clear();
	localStorage.clear();
});

describe("mirrorBoardsCache", () => {
	it("starts with the cached boards", () => {
		expect(store.get(PrivateBoardAtom)).toBe(queryClient.getQueryData(key));
	});

	it("changes in the same task as the cache, and tells subscribers at once", () => {
		const listener = vi.fn();
		store.sub(PrivateBoardAtom, listener);

		applyBoardsUpdate(queryClient, key, moveFirstDown);

		expect(listener).toHaveBeenCalledTimes(1);
		expect(
			store.get(PrivateBoardAtom)?.[0].items.map((item) => item.id),
		).toEqual(["a2", "a1"]);
	});

	it("keeps the boards a write didn't touch", () => {
		const before = store.get(PrivateBoardAtom);
		applyBoardsUpdate(queryClient, key, moveFirstDown);
		const after = store.get(PrivateBoardAtom);

		expect(after?.[0]).not.toBe(before?.[0]);
		expect(after?.[1]).toBe(before?.[1]);
	});

	it("ignores other workspaces' boards", () => {
		const listener = vi.fn();
		store.sub(PrivateBoardAtom, listener);

		queryClient.setQueryData(queryKeys.boards("ws-2"), [makeBoard("c", [])]);

		expect(listener).not.toHaveBeenCalled();
	});

	it("never shows another workspace's boards", () => {
		store.set(SelectedWorkspaceIdAtom, "ws-2");
		expect(store.get(PrivateBoardAtom)).toBeUndefined();
	});

	it("follows the cache when the boards are dropped", () => {
		queryClient.removeQueries({ queryKey: key });
		expect(store.get(PrivateBoardAtom)).toBeUndefined();
	});

	it("stops copying once unsubscribed", () => {
		const before = store.get(PrivateBoardAtom);
		stop();
		applyBoardsUpdate(queryClient, key, moveFirstDown);
		expect(store.get(PrivateBoardAtom)).toBe(before);
	});
});

describe("applyBoardsUpdate", () => {
	it("is not undone by a refetch that was in flight", async () => {
		let resolveFetch: (boards: Array<Board>) => void = () => {};
		const fetching = queryClient.prefetchQuery({
			queryKey: key,
			queryFn: () =>
				new Promise<Array<Board>>((resolve) => {
					resolveFetch = resolve;
				}),
			staleTime: 0,
		});
		expect(queryClient.getQueryState(key)?.fetchStatus).toBe("fetching");

		applyBoardsUpdate(queryClient, key, moveFirstDown);
		resolveFetch([makeBoard("a", ["a1", "a2"]), makeBoard("b", ["b1"])]);
		await fetching;

		const boards = queryClient.getQueryData<Array<Board>>(key);
		expect(boards?.[0].items.map((item) => item.id)).toEqual(["a2", "a1"]);
		expect(store.get(PrivateBoardAtom)).toBe(boards);
		expect(queryClient.getQueryState(key)?.fetchStatus).toBe("idle");
	});

	it("leaves an empty cache empty", () => {
		queryClient.removeQueries({ queryKey: key });
		applyBoardsUpdate(queryClient, key, moveFirstDown);
		expect(queryClient.getQueryData(key)).toBeUndefined();
	});
});
