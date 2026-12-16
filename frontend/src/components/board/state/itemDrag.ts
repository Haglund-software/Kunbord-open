import type { DragStart, DropResult } from "@hello-pangea/dnd";
import { atom, useAtomValue, useStore } from "jotai";
import { useEffect } from "react";
import { useBoardActions } from "@/lib/hooks/useBoardActions";
import { toItemMove } from "@/lib/utils/boardDrop";
import { multiselectModeAtom } from "@/utils/jotai/Multiselect";
import { useBoardMultiselect, useBoardSettings } from "../BoardSettings";
import { useIsBoardSearchOpen } from "./boardSearch";

// The card being dragged between boards. The handlers write it without
// subscribing the board grid, so starting or ending a drag re-renders the
// boards that show it, not the rows and splitters around them.

/** The board the drag started from, or null while no card is dragged. */
const dragSourceAtom = atom<string | null>(null);

const dragActiveAtom = atom((get) => get(dragSourceAtom) !== null);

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
		if (get(dragSourceAtom) !== null) return;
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
	useEffect(() => () => store.set(dragSourceAtom, null), [store]);

	return {
		onDragStart: (start: DragStart) => {
			store.set(dragSourceAtom, start.source.droppableId);
		},
		onDragEnd: (result: DropResult) => {
			store.set(dragSourceAtom, null);
			// Read at drop time, without subscribing to every change.
			const move = toItemMove(result, {
				canEditItems,
				multiselect: store.get(multiselectModeAtom),
			});
			// moveItem updates the cached boards before it returns, as
			// @hello-pangea/dnd needs, and reports its own failures.
			if (move !== null) void moveItem(move.from, move.to);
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
