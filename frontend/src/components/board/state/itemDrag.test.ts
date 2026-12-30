// @vitest-environment jsdom

import type { DragStart, DropResult } from "@hello-pangea/dnd";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ReactNode } from "react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { moveItems } from "@/api/items";
import { mirrorBoardsCache } from "@/lib/hooks/boardsStore";
import type { Board } from "@/lib/types/board";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys, readBoards } from "@/queries";
import {
	multiselectModeAtom,
	selectedItemIdsAtom,
	setItemsSelectedAtom,
} from "@/utils/jotai/Multiselect";
import { searchQueryAtom } from "./boardSearch";
import {
	noteGrabPointerAtom,
	useIsItemDragActive,
	useIsItemInDrag,
	useIsTouchGrab,
	useItemDragCount,
	useItemDragHandlers,
} from "./itemDrag";
import { cacheBoards, makeBoard } from "./testBoards";

const access = vi.hoisted(() => ({ canEditItems: true }));

vi.mock("@/api/items", () => ({ moveItems: vi.fn(async () => {}) }));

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

/** Picks up a board's first card. */
const start = (from: string): DragStart => ({
	draggableId: `${from}-0`,
	type: "DEFAULT",
	mode: "FLUID",
	source: { droppableId: from, index: 0 },
});

/** Drops it at `index` on another. */
const end = (from: string, to: string, index = 0): DropResult => ({
	...start(from),
	destination: { droppableId: to, index },
	combine: null,
	reason: "DROP",
});

/** Drags the first card of "open", with nothing happening in between. */
function dragTo(
	{ current }: ReturnType<typeof renderDrag>["result"],
	to: string,
	index = 0,
) {
	act(() => current.handlers.onDragStart(start("open")));
	act(() => current.handlers.onDragEnd(end("open", to, index)));
}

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
	vi.mocked(moveItems).mockClear();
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

		act(() => result.current.handlers.onDragStart(start("open")));
		expect(result.current.active).toBe(true);
	});

	it("moves the card on drop and ends the drag", async () => {
		const { result } = renderDrag();
		dragTo(result, "other", 1);

		expect(result.current.active).toBe(false);
		expect(itemIds("open")).toEqual([]);
		expect(itemIds("other")).toEqual(["other-0", "open-0", "other-1"]);
		await vi.waitFor(() =>
			expect(moveItems).toHaveBeenCalledWith({
				ids: ["open-0"],
				workspaceId: WORKSPACE,
				targetBoardId: "other",
				afterItemId: "other-0",
			}),
		);
	});

	it("moves nothing for a user who can't move cards right now", () => {
		const { result, rerender } = renderDrag();
		access.canEditItems = false;
		rerender();
		dragTo(result, "other");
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
			// Between the two shown: other-1 and other-3.
			dragTo(result, "other", 1);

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
			dragTo(result, "other", 0);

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
			act(() => result.current.handlers.onDragStart(start("open")));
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
			act(() => result.current.handlers.onDragStart(start("open")));
			const [open, other] = cachedBoards();
			setBoards(open, { ...other, items: other.items.slice(0, 1) });
			act(() => result.current.handlers.onDragEnd(end("open", "other", 2)));

			expect(itemIds("other")).toEqual(["other-0", "open-0"]);
		});

		it("moves nothing when the dragged card is gone", async () => {
			const { result } = renderDrag();
			act(() => result.current.handlers.onDragStart(start("other")));
			const [open, other] = cachedBoards();
			setBoards(open, { ...other, items: other.items.slice(1) });
			await act(async () =>
				result.current.handlers.onDragEnd(end("other", "open")),
			);

			expect(itemIds("open")).toEqual(["open-0"]);
			expect(itemIds("other")).toEqual(["other-1"]);
			expect(moveItems).not.toHaveBeenCalled();
		});
	});

	it("lands on top of a board whose cards arrive during it", () => {
		queryClient.removeQueries({
			queryKey: queryKeys.boardItems(WORKSPACE, "other"),
		});
		const { result } = renderDrag();
		act(() => result.current.handlers.onDragStart(start("open")));
		setBoards(makeBoard("open", ["One"]), makeBoard("other", ["One", "Two"]));
		act(() => result.current.handlers.onDragEnd(end("open", "other")));

		expect(itemIds("open")).toEqual([]);
		expect(itemIds("other")).toEqual(["open-0", "other-0", "other-1"]);
	});

	it("ends the drag when the board unmounts during it", () => {
		const { result, unmount } = renderDrag();
		act(() => result.current.handlers.onDragStart(start("open")));
		unmount();

		expect(renderDrag().result.current.active).toBe(false);
	});

	describe("in multiselect", () => {
		const select = (...ids: Array<string>) =>
			act(() => store.set(setItemsSelectedAtom, ids, true));

		beforeEach(() => {
			setBoards(
				makeBoard("open", ["Pears", "Apples", "Bread"]),
				makeBoard("other", ["Pears", "Milk", "Pears"]),
			);
			store.set(multiselectModeAtom, true);
		});

		it("moves every selected card, in the order they are on the boards", async () => {
			const { result } = renderDrag();
			select("other-2", "open-2", "open-0");
			dragTo(result, "other", 1);

			expect(itemIds("open")).toEqual(["open-1"]);
			expect(itemIds("other")).toEqual([
				"other-0",
				"open-0",
				"open-2",
				"other-2",
				"other-1",
			]);
			await vi.waitFor(() =>
				expect(moveItems).toHaveBeenCalledExactlyOnceWith({
					ids: ["open-0", "open-2", "other-2"],
					workspaceId: WORKSPACE,
					targetBoardId: "other",
					afterItemId: "other-0",
				}),
			);
		});

		it("keeps them selected on the board they moved to", () => {
			const { result } = renderDrag();
			select("open-0", "open-1");
			dragTo(result, "other");

			expect(store.get(selectedItemIdsAtom)).toEqual(
				new Set(["open-0", "open-1"]),
			);
		});

		it("moves the selected cards a search hides too, and leaves the other hidden ones", () => {
			const { result } = renderDrag();
			select("open-0", "open-1");
			act(() => store.set(searchQueryAtom, "pears"));
			// Between the two shown: other-0 and other-2.
			dragTo(result, "other", 1);

			expect(itemIds("open")).toEqual(["open-2"]);
			expect(itemIds("other")).toEqual([
				"other-0",
				"open-0",
				"open-1",
				"other-1",
				"other-2",
			]);
		});

		it("moves only the dragged card when that isn't selected", () => {
			const { result } = renderDrag();
			select("open-1", "open-2");
			dragTo(result, "other");

			expect(itemIds("open")).toEqual(["open-1", "open-2"]);
			expect(store.get(selectedItemIdsAtom)).toEqual(
				new Set(["open-1", "open-2"]),
			);
		});

		it("moves the ones that are left when a teammate archives one during it", () => {
			const { result } = renderDrag();
			select("open-0", "open-1");
			act(() => result.current.handlers.onDragStart(start("open")));
			const [open, other] = cachedBoards();
			setBoards(
				{ ...open, items: open.items.filter(({ id }) => id !== "open-1") },
				other,
			);
			act(() => result.current.handlers.onDragEnd(end("open", "other")));

			expect(itemIds("open")).toEqual(["open-2"]);
			expect(itemIds("other")?.[0]).toBe("open-0");
		});

		it("knows which cards it moves, and how many, until the drop", () => {
			const { result } = renderHook(
				() => ({
					handlers: useItemDragHandlers(),
					count: useItemDragCount(),
					along: useIsItemInDrag("other-1"),
					staying: useIsItemInDrag("open-1"),
				}),
				{ wrapper },
			);
			// One was archived since it was selected.
			select("open-0", "other-1", "gone");
			expect(result.current).toMatchObject({ count: 0, along: false });

			act(() => result.current.handlers.onDragStart(start("open")));
			expect(result.current).toMatchObject({
				count: 2,
				along: true,
				staying: false,
			});

			act(() => result.current.handlers.onDragEnd(end("open", "open")));
			expect(result.current).toMatchObject({ count: 0, along: false });
		});

		describe("on a touch screen", () => {
			beforeEach(() => store.set(noteGrabPointerAtom, "touch"));

			const isSelected = () => store.get(selectedItemIdsAtom).has("open-0");

			it("selects a card on a slow tap, which the library takes for a drag", () => {
				const { result } = renderDrag();
				for (const expected of [true, false]) {
					dragTo(result, "open");
					expect(isSelected()).toBe(expected);
				}
			});

			it("doesn't select a card that was dragged away and back", () => {
				const { result } = renderDrag();
				act(() => result.current.handlers.onDragStart(start("open")));
				// Over another board, then over its own spot again.
				act(() => result.current.handlers.onDragUpdate());
				act(() => result.current.handlers.onDragUpdate());
				act(() => result.current.handlers.onDragEnd(end("open", "open")));
				expect(isSelected()).toBe(false);
			});

			it("doesn't select a card when the drag is cancelled", () => {
				const { result } = renderDrag();
				act(() => result.current.handlers.onDragStart(start("open")));
				act(() =>
					result.current.handlers.onDragEnd({
						...end("open", "open"),
						reason: "CANCEL",
					}),
				);
				expect(isSelected()).toBe(false);
			});
		});

		it("doesn't select a card a mouse drops back on its spot", () => {
			const { result } = renderDrag();
			act(() => store.set(noteGrabPointerAtom, "mouse"));
			dragTo(result, "open");
			expect(store.get(selectedItemIdsAtom).size).toBe(0);
		});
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
		act(() => result.current.handlers.onDragStart(start("open")));
		act(() => store.set(noteGrabPointerAtom, "touch"));
		expect(result.current.touchGrab).toBe(false);

		act(() => result.current.handlers.onDragEnd(end("open", "open")));
		act(() => store.set(noteGrabPointerAtom, "touch"));
		expect(result.current.touchGrab).toBe(true);
	});
});
