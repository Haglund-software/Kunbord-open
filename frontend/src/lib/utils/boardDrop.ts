import type { DropResult } from "@hello-pangea/dnd";
import type { BoardPosition } from "@/lib/utils/boardItems";

// The rules for dragging cards between boards.

export interface ItemMove {
	from: BoardPosition;
	to: BoardPosition;
}

/**
 * The move a finished drag asks for, or null when it asks for none: dropped
 * outside a board or back on its own spot, or by a user who can't move cards
 * right now.
 */
export function toItemMove(
	{ source, destination }: Pick<DropResult, "source" | "destination">,
	{
		canEditItems,
		multiselect,
	}: { canEditItems: boolean; multiselect: boolean },
): ItemMove | null {
	if (!canEditItems || multiselect || !destination) return null;

	const isSameSpot =
		source.droppableId === destination.droppableId &&
		source.index === destination.index;
	if (isSameSpot) return null;

	return {
		from: { boardId: source.droppableId, index: source.index },
		to: { boardId: destination.droppableId, index: destination.index },
	};
}

/**
 * What a card does under the pointer:
 * - `select`: multiselect is on, so a click selects it.
 * - `paused`: its board's search is open, so drags wait until it closes.
 * - `drag`: it can be dragged.
 * - `static`: read-only, for a user who can't edit items.
 */
export type CardInteraction = "select" | "paused" | "drag" | "static";

/** The same for every card on a board, so work it out once per board. */
export function cardInteraction({
	multiselect,
	searchOpen,
	canEditItems,
}: {
	multiselect: boolean;
	searchOpen: boolean;
	canEditItems: boolean;
}): CardInteraction {
	if (multiselect) return "select";
	if (searchOpen) return "paused";
	return canEditItems ? "drag" : "static";
}
