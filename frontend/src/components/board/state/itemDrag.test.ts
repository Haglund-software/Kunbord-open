// @vitest-environment jsdom

import type { DragStart, DropResult } from "@hello-pangea/dnd";
import { QueryClient } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ReactNode } from "react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mirrorBoardsCache } from "@/lib/hooks/boardsStore";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys } from "@/queries";
import { multiselectModeAtom } from "@/utils/jotai/Multiselect";
import { openSearchAtom } from "./boardSearch";
import {
	noteGrabPointerAtom,
	useBoardDropState,
	useIsItemDragActive,
	useIsTouchGrab,
	useItemDragHandlers,
} from "./itemDrag";
import { makeBoard } from "./testBoards";

const moveItem = vi.fn();

vi.mock("@/lib/hooks/useBoardActions", () => ({
	useBoardActions: () => ({ moveItem }),
}));

vi.mock("../BoardSettings", async () => {
	const { useAtomValue } = await import("jotai");
	const { multiselectModeAtom } = await import("@/utils/jotai/Multiselect");
	return {
		useBoardSettings: () => ({ canEditItems: true }),
		useBoardMultiselect: () => useAtomValue(multiselectModeAtom),
	};
});

const WORKSPACE = "ws-1";

let queryClient: QueryClient;
let store: ReturnType<typeof createStore>;
let stop: () => void;

function renderDrag() {
	const wrapper = ({ children }: { children: ReactNode }) =>
		createElement(JotaiProvider, { store }, children);
	return renderHook(
		() => ({
			handlers: useItemDragHandlers(),
			active: useIsItemDragActive(),
			open: useBoardDropState("open"),
			other: useBoardDropState("other"),
		}),
		{ wrapper },
	);
}

const start = (boardId: string) =>
	({ source: { droppableId: boardId, index: 0 } }) as DragStart;
const end = (from: string, to: string) =>
	({
		source: { droppableId: from, index: 0 },
		destination: { droppableId: to, index: 0 },
	}) as DropResult;

beforeEach(() => {
	moveItem.mockClear();
	queryClient = new QueryClient();
	store = createStore();
	store.set(SelectedWorkspaceIdAtom, WORKSPACE);
	queryClient.setQueryData(queryKeys.boards(WORKSPACE), [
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
	it("marks the drag active on every board while a card is dragged", () => {
		const { result } = renderDrag();
		expect(result.current.other.isDragActive).toBe(false);

		act(() => result.current.handlers.onDragStart(start("open")));

		expect(result.current.active).toBe(true);
		expect(result.current.open.isDragActive).toBe(true);
		expect(result.current.other.isDragActive).toBe(true);
	});

	it("pauses drops while a board's search is open or multiselect is on", () => {
		const { result } = renderDrag();
		act(() => store.set(openSearchAtom, "open"));
		expect(result.current.open.paused).toBe(true);
		expect(result.current.other.paused).toBe(false);

		act(() => store.set(multiselectModeAtom, true));
		expect(result.current.other.paused).toBe(true);
	});

	it("moves the card on drop and ends the drag", () => {
		const { result } = renderDrag();
		act(() => result.current.handlers.onDragStart(start("open")));
		act(() => result.current.handlers.onDragEnd(end("open", "other")));

		expect(result.current.active).toBe(false);
		expect(moveItem).toHaveBeenCalledWith(
			{ boardId: "open", index: 0 },
			{ boardId: "other", index: 0 },
		);
	});

	it("ends the drag when the board unmounts during it", () => {
		const { result, unmount } = renderDrag();
		act(() => result.current.handlers.onDragStart(start("open")));
		unmount();

		expect(renderDrag().result.current.active).toBe(false);
	});

	it("drags the card itself, not a preview, when a finger or pen grabs it", () => {
		const { result } = renderHook(useIsTouchGrab, {
			wrapper: ({ children }: { children: ReactNode }) =>
				createElement(JotaiProvider, { store }, children),
		});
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
			{
				wrapper: ({ children }: { children: ReactNode }) =>
					createElement(JotaiProvider, { store }, children),
			},
		);
		act(() => result.current.handlers.onDragStart(start("open")));
		act(() => store.set(noteGrabPointerAtom, "touch"));
		expect(result.current.touchGrab).toBe(false);

		act(() => result.current.handlers.onDragEnd(end("open", "open")));
		act(() => store.set(noteGrabPointerAtom, "touch"));
		expect(result.current.touchGrab).toBe(true);
	});
});
