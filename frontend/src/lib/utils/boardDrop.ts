import type { DropResult } from "@hello-pangea/dnd";
import type { Item } from "@/lib/types/item";
import type { ItemMove } from "@/lib/utils/boardItems";

// The rules for dragging cards between boards.

/** The parts of the library's drop result that say what moved where. */
export type ItemDrop = Pick<
	DropResult,
	"draggableId" | "source" | "destination"
>;

/** The cards on the board a card is dropped on. */
interface DropTarget {
	/** The ones it showed when the drag started, which the drop's index counts. */
	shownAtStart: ReadonlyArray<Item>;
	/** The ones on it now. Someone else can change them during the drag. */
	current: ReadonlyArray<Item>;
}

/**
 * The move a finished drag asks for, or null when it asks for none: dropped
 * outside a board or back on its own spot.
 */
export function toItemMove(
	{ draggableId, source, destination }: ItemDrop,
	cardsOn: (boardId: string) => DropTarget,
): ItemMove | null {
	if (!destination) return null;

	const isSameSpot =
		source.droppableId === destination.droppableId &&
		source.index === destination.index;
	if (isSameSpot) return null;

	const { shownAtStart, current } = cardsOn(destination.droppableId);
	const currentIds = new Set(current.map((item) => item.id));
	// A drop's index doesn't count the dragged card itself.
	const above = shownAtStart
		.filter((item) => item.id !== draggableId)
		.slice(0, destination.index)
		.filter((item) => currentIds.has(item.id));

	return {
		itemId: draggableId,
		boardId: destination.droppableId,
		afterItemId: above.at(-1)?.id ?? null,
	};
}
