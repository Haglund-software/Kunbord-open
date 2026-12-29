// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ReactNode } from "react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { moveItem } from "@/api/items";
import { mirrorBoardsCache } from "@/lib/hooks/boardsStore";
import type { Board } from "@/lib/types/board";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys, readBoards } from "@/queries";
import { multiselectModeAtom } from "@/utils/jotai/Multiselect";
import { searchQueryAtom } from "./boardSearch";
import {
	noteGrabPointerAtom,
	useIsItemDragActive,
	useIsTouchGrab,
	useItemDragHandlers,
} from "./itemDrag";
import { cacheBoards, makeBoard } from "./testBoards";

const access = vi.hoisted(() => ({ canEditItems: true }));

vi.mock("@/api/items", () => ({ moveItem: vi.fn(async () => {}) }));

vi.mock("../BoardSettings", () => ({ useBoardSettings: () => access }));

const WORKSPACE = "ws-1";

let queryClient: QueryClient;
let store: ReturnType<typeof createStore>;
let stop: () => void;

function wrapper({ children }: { children: ReactNode }) {
	return createElement(
		QueryClientProvider,
		{ client: queryClient },
		createElement(JotaiProvider, { store }, children),
	);
}

function renderDrag() {
	return renderHook(
		() => ({
			handlers: useItemDragHandlers(),
			active: useIsItemDragActive(),
		}),
		{ wrapper },
	);
}

/** Drops a board's first card at `index` on another. */
const end = (from: string, to: string, index = 0) => ({
	draggableId: `${from}-0`,
	source: { droppableId: from, index: 0 },
	destination: { droppableId: to, index },
});

const cachedBoards = () => readBoards(queryClient, WORKSPACE) ?? [];

const itemIds = (boardId: string) =>
	cachedBoards()
		.find((board) => board.id === boardId)
		?.items.map((item) => item.id);

/** What a teammate's change does to the cached boards. */
const setBoards = (...boards: Array<Board>) =>
	act(() => {
		cacheBoards(queryClient, WORKSPACE, boards);
	});

beforeEach(() => {
	vi.mocked(moveItem).mockClear();
	access.canEditItems = true;
	queryClient = new QueryClient();
	store = createStore();
	store.set(SelectedWorkspaceIdAtom, WORKSPACE);
	cacheBoards(queryClient, WORKSPACE, [
		makeBoard("open", ["One"]),
		makeBoard("other", ["One", "Two"]),
	]);
	stop = mirrorBoardsCache(queryClient, store, WORKSPACE);
});

afterEach(() => {
	stop();
	queryClient.clear();
});

describe("item drag", () => {
	it("is active while a card is dragged", () => {
		const { result } = renderDrag();
		expect(result.current.active).toBe(false);

		act(() => result.current.handlers.onDragStart());
		expect(result.current.active).toBe(true);
	});

	it("moves the card on drop and ends the drag", async () => {
		const { result } = renderDrag();
		act(() => result.current.handlers.onDragStart());
		act(() => result.current.handlers.onDragEnd(end("open", "other", 1)));

		expect(result.current.active).toBe(false);
		expect(itemIds("open")).toEqual([]);
		expect(itemIds("other")).toEqual(["other-0", "open-0", "other-1"]);
		await vi.waitFor(() =>
			expect(moveItem).toHaveBeenCalledWith({
				id: "open-0",
				workspaceId: WORKSPACE,
				targetBoardId: "other",
				afterItemId: "other-0",
			}),
		);
	});

	it("moves nothing for a user who can't move cards right now", () => {
		const { result, rerender } = renderDrag();
		act(() => result.current.handlers.onDragStart());
		act(() => store.set(multiselectModeAtom, true));
		act(() => result.current.handlers.onDragEnd(end("open", "other")));
		expect(itemIds("open")).toEqual(["open-0"]);

		act(() => store.set(multiselectModeAtom, false));
		access.canEditItems = false;
		rerender();
		act(() => result.current.handlers.onDragStart());
		act(() => result.current.handlers.onDragEnd(end("open", "other")));
		expect(itemIds("open")).toEqual(["open-0"]);
	});

	describe("while a search hides cards", () => {
		beforeEach(() => {
			setBoards(
				makeBoard("open", ["Pears"]),
				makeBoard("other", ["Apples", "Pears", "Bread", "Pears"]),
			);
			store.set(searchQueryAtom, "pears");
		});

		it("lands below the card shown above it", () => {
			const { result } = renderDrag();
			act(() => result.current.handlers.onDragStart());
			// Between the two shown: other-1 and other-3.
			act(() => result.current.handlers.onDragEnd(end("open", "other", 1)));

			expect(itemIds("other")).toEqual([
				"other-0",
				"other-1",
				"open-0",
				"other-2",
				"other-3",
			]);
		});

		it("lands on top of the board with no card shown above it", () => {
			const { result } = renderDrag();
			act(() => result.current.handlers.onDragStart());
			act(() => result.current.handlers.onDragEnd(end("open", "other", 0)));

			expect(itemIds("other")?.[0]).toBe("open-0");
		});
	});

	describe("when a teammate changes the boards during it", () => {
		const newOnTop = (board: Board): Board => ({
			...board,
			items: [
				...makeBoard(`new-on-${board.id}`, ["New"]).items,
				...board.items,
			],
		});

		it("moves the dragged card, to where it was dropped", () => {
			const { result } = renderDrag();
			act(() => result.current.handlers.onDragStart());
			const [open, other] = cachedBoards();
			setBoards(newOnTop(open), newOnTop(other));
			act(() => result.current.handlers.onDragEnd(end("open", "other", 1)));

			expect(itemIds("open")).toEqual(["new-on-open-0"]);
			expect(itemIds("other")).toEqual([
				"new-on-other-0",
				"other-0",
				"open-0",
				"other-1",
			]);
		});

		it("drops below the next card up when the one above is gone", () => {
			const { result } = renderDrag();
			act(() => result.current.handlers.onDragStart());
			const [open, other] = cachedBoards();
			setBoards(open, { ...other, items: other.items.slice(0, 1) });
			act(() => result.current.handlers.onDragEnd(end("open", "other", 2)));

			expect(itemIds("other")).toEqual(["other-0", "open-0"]);
		});

		it("moves nothing when the dragged card is gone", async () => {
			const { result } = renderDrag();
			act(() => result.current.handlers.onDragStart());
			const [open, other] = cachedBoards();
			setBoards(open, { ...other, items: other.items.slice(1) });
			await act(async () =>
				result.current.handlers.onDragEnd(end("other", "open")),
			);

			expect(itemIds("open")).toEqual(["open-0"]);
			expect(itemIds("other")).toEqual(["other-1"]);
			expect(moveItem).not.toHaveBeenCalled();
		});
	});

	it("lands on top of a board whose cards arrive during it", () => {
		queryClient.removeQueries({
			queryKey: queryKeys.boardItems(WORKSPACE, "other"),
		});
		const { result } = renderDrag();
		act(() => result.current.handlers.onDragStart());
		setBoards(makeBoard("open", ["One"]), makeBoard("other", ["One", "Two"]));
		act(() => result.current.handlers.onDragEnd(end("open", "other")));

		expect(itemIds("open")).toEqual([]);
		expect(itemIds("other")).toEqual(["open-0", "other-0", "other-1"]);
	});

	it("ends the drag when the board unmounts during it", () => {
		const { result, unmount } = renderDrag();
		act(() => result.current.handlers.onDragStart());
		unmount();

		expect(renderDrag().result.current.active).toBe(false);
	});

	it("drags the card itself, not a preview, when a finger or pen grabs it", () => {
		const { result } = renderHook(useIsTouchGrab, { wrapper });
		expect(result.current).toBe(false);

		act(() => store.set(noteGrabPointerAtom, "touch"));
		expect(result.current).toBe(true);
		act(() => store.set(noteGrabPointerAtom, "mouse"));
		expect(result.current).toBe(false);
		act(() => store.set(noteGrabPointerAtom, "pen"));
		expect(result.current).toBe(true);
	});

	it("keeps the drag's kind when another pointer goes down mid-drag", () => {
		const { result } = renderHook(
			() => ({ handlers: useItemDragHandlers(), touchGrab: useIsTouchGrab() }),
			{ wrapper },
		);
		act(() => result.current.handlers.onDragStart());
		act(() => store.set(noteGrabPointerAtom, "touch"));
		expect(result.current.touchGrab).toBe(false);

		act(() => result.current.handlers.onDragEnd(end("open", "open")));
		act(() => store.set(noteGrabPointerAtom, "touch"));
		expect(result.current.touchGrab).toBe(true);
	});
});
