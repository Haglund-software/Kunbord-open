import type { DragStart, DropResult } from "@hello-pangea/dnd";
import { atom, useAtomValue, useStore } from "jotai";
import { useEffect, useRef } from "react";
import { boardAtom, PrivateBoardAtom } from "@/lib/hooks/boardsStore";
import { useBoardActions } from "@/lib/hooks/useBoardActions";
import { atomPerKey } from "@/lib/jotai/atomPerKey";
import type { Item } from "@/lib/types/item";
import { toItemMove } from "@/lib/utils/boardDrop";
import { selectedItemsAtom } from "@/utils/hooks/useMultiselectMode";
import {
	multiselectModeAtom,
	toggleItemSelectionAtom,
} from "@/utils/jotai/Multiselect";
import { useBoardSettings } from "../BoardSettings";
import { visibleItemsAtom } from "./visibleItems";

// The card being dragged between boards. The handlers write it without
// subscribing the board grid, so starting or ending a drag re-renders the
// boards that show it, not the rows and splitters around them.

interface ItemDrag {
	/**
	 * The cards each board showed when the drag started. The library counts a
	 * drop's position among these, also when someone else changes the boards
	 * during the drag.
	 */
	shownAtStart: ReadonlyMap<string, ReadonlyArray<Item>>;
	/**
	 * The cards it moves: the dragged one, or every selected one when that is
	 * selected, with those the search hides.
	 */
	itemIds: ReadonlySet<string>;
}

/** Null while no card is dragged. */
const dragAtom = atom<ItemDrag | null>(null);

const dragActiveAtom = atom((get) => get(dragAtom) !== null);

const startDragAtom = atom(null, (get, set, draggedId: string) => {
	const boards = get(PrivateBoardAtom) ?? [];
	const selectedIds = get(selectedItemsAtom).map((item) => item.id);
	set(dragAtom, {
		shownAtStart: new Map(
			boards.map(({ id }) => [id, get(visibleItemsAtom(id))]),
		),
		itemIds: new Set(
			selectedIds.includes(draggedId) ? selectedIds : [draggedId],
		),
	});
});

/** Whether a card is being dragged. */
export function useIsItemDragActive(): boolean {
	return useAtomValue(dragActiveAtom);
}

const dragCountAtom = atom((get) => get(dragAtom)?.itemIds.size ?? 0);

/** How many cards the drag moves. 0 while no card is dragged. */
export function useItemDragCount(): number {
	return useAtomValue(dragCountAtom);
}

const inDragAtom = atomPerKey((itemId) =>
	atom((get) => get(dragAtom)?.itemIds.has(itemId) === true),
);

/** Whether the drag moves this card, as the dragged one or along with it. */
export function useIsItemInDrag(itemId: string): boolean {
	return useAtomValue(inDragAtom(itemId));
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
	const { moveItems } = useBoardActions();
	const { canEditItems } = useBoardSettings();
	// Whether the card has been over another spot than its own.
	const hasLeftSpot = useRef(false);

	// A board that goes away mid-drag (a workspace switch, lost access) gets
	// no onDragEnd; don't leave the next board thinking a card is dragged.
	useEffect(() => () => store.set(dragAtom, null), [store]);

	// The library takes a finger that rests on a card for more than a moment for
	// a drag, and then there is no click. In multiselect that was a slow tap.
	const isTap = ({ mode, reason }: DropResult) =>
		reason === "DROP" &&
		mode === "FLUID" &&
		!hasLeftSpot.current &&
		store.get(touchGrabAtom) &&
		store.get(multiselectModeAtom);

	return {
		onDragStart: ({ draggableId }: DragStart) => {
			hasLeftSpot.current = false;
			store.set(startDragAtom, draggableId);
		},
		// Only called when the spot under the card changes.
		onDragUpdate: () => {
			hasLeftSpot.current = true;
		},
		onDragEnd: (drop: DropResult) => {
			// Read at drop time, without subscribing to every change.
			const drag = store.get(dragAtom);
			store.set(dragAtom, null);
			if (drag === null || !canEditItems) return;

			if (isTap(drop)) {
				store.set(toggleItemSelectionAtom, drop.draggableId);
				return;
			}
			const move = toItemMove(drop, drag.itemIds, (boardId) => ({
				shownAtStart: drag.shownAtStart.get(boardId) ?? [],
				current: store.get(boardAtom(boardId))?.items ?? [],
			}));
			// moveItems updates the cached boards before it returns, as
			// @hello-pangea/dnd needs, and reports its own failures.
			if (move !== null) void moveItems(move);
		},
	};
}
