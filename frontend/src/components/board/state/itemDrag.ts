import { atom, useAtomValue, useStore } from "jotai";
import { useEffect } from "react";
import { boardAtom, PrivateBoardAtom } from "@/lib/hooks/boardsStore";
import { useBoardActions } from "@/lib/hooks/useBoardActions";
import type { Item } from "@/lib/types/item";
import type { ItemDrop } from "@/lib/utils/boardDrop";
import { toItemMove } from "@/lib/utils/boardDrop";
import { multiselectModeAtom } from "@/utils/jotai/Multiselect";
import { useBoardMultiselect, useBoardSettings } from "../BoardSettings";
import { useIsBoardSearchOpen } from "./boardSearch";
import { visibleItemsAtom } from "./visibleItems";

// The card being dragged between boards. The handlers write it without
// subscribing the board grid, so starting or ending a drag re-renders the
// boards that show it, not the rows and splitters around them.

type CardsByBoard = ReadonlyMap<string, ReadonlyArray<Item>>;

/**
 * The cards each board showed when the drag started, or null while no card is
 * dragged. The library counts a drop's position among these, also when someone
 * else changes the boards during the drag.
 */
const shownAtStartAtom = atom<CardsByBoard | null>(null);

const dragActiveAtom = atom((get) => get(shownAtStartAtom) !== null);

const startDragAtom = atom(null, (get, set) => {
	const boards = get(PrivateBoardAtom) ?? [];
	set(
		shownAtStartAtom,
		new Map(boards.map(({ id }) => [id, get(visibleItemsAtom(id))])),
	);
});

/** Whether a card is being dragged. */
export function useIsItemDragActive(): boolean {
	return useAtomValue(dragActiveAtom);
}

// A touch drag moves the card itself, not a drag preview. With a preview the
// library unmounts the card the finger is on, and the browser keeps sending
// that finger's touchmove and touchend to the removed card, where they never
// reach the library's listeners on window: the drag would freeze.

/** The last card grab was a finger or a pen, not a mouse. */
const touchGrabAtom = atom(false);

/** For a card's pointerdown: notes how a drag from it would be made. */
export const noteGrabPointerAtom = atom(
	null,
	(get, set, pointerType: string) => {
		// A touch during a mouse drag (or the reverse) can't start a second
		// drag, and switching the preview mid-drag would remount the card.
		if (get(dragActiveAtom)) return;
		set(touchGrabAtom, pointerType !== "mouse");
	},
);

/** Whether a drag would move the card itself rather than a preview (above). */
export function useIsTouchGrab(): boolean {
	return useAtomValue(touchGrabAtom);
}

/** Handlers for the board's `DragDropContext`. */
export function useItemDragHandlers() {
	const store = useStore();
	const { moveItem } = useBoardActions();
	const { canEditItems } = useBoardSettings();

	// A board that goes away mid-drag (a workspace switch, lost access) gets
	// no onDragEnd; don't leave the next board thinking a card is dragged.
	useEffect(() => () => store.set(shownAtStartAtom, null), [store]);

	return {
		onDragStart: () => store.set(startDragAtom),
		onDragEnd: (drop: ItemDrop) => {
			// Read at drop time, without subscribing to every change.
			const shownAtStart = store.get(shownAtStartAtom);
			store.set(shownAtStartAtom, null);
			if (!canEditItems || store.get(multiselectModeAtom)) return;

			const move = toItemMove(drop, (boardId) => ({
				shownAtStart: shownAtStart?.get(boardId) ?? [],
				current: store.get(boardAtom(boardId))?.items ?? [],
			}));
			// moveItem updates the cached boards before it returns, as
			// @hello-pangea/dnd needs, and reports its own failures.
			if (move !== null) void moveItem(move);
		},
	};
}

export interface BoardDropState {
	isDragActive: boolean;
	/** No drops for now: the board's search is open, or multiselect is on. */
	paused: boolean;
}

/** Whether a board takes the card being dragged now. */
export function useBoardDropState(boardId: string): BoardDropState {
	const isDragActive = useAtomValue(dragActiveAtom);
	const searchOpen = useIsBoardSearchOpen(boardId);
	const multiselect = useBoardMultiselect();

	return {
		isDragActive,
		paused: searchOpen || multiselect,
	};
}
