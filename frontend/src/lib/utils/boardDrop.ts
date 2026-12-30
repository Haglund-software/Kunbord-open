import type { DropResult } from "@hello-pangea/dnd";
import type { Item } from "@/lib/types/item";
import type { ItemMove } from "@/lib/utils/boardItems";

// The rules for dragging cards between boards.

/** The parts of the library's drop result that say what moved where. */
type ItemDrop = Pick<DropResult, "draggableId" | "source" | "destination">;

/** The cards on the board a card is dropped on. */
interface DropTarget {
	/** The ones it showed when the drag started, which the drop's index counts. */
	shownAtStart: ReadonlyArray<Item>;
	/** The ones on it now. Someone else can change them during the drag. */
	current: ReadonlyArray<Item>;
}

/**
 * The move a finished drag asks for, or null when it asks for none: dropped
 * outside a board, back on its own spot, or where every card already is.
 * `itemIds` are the cards it moves: the dragged one and any that go with it.
 */
export function toItemMove(
	{ draggableId, source, destination }: ItemDrop,
	itemIds: ReadonlySet<string>,
	cardsOn: (boardId: string) => DropTarget,
): ItemMove | null {
	if (!destination) return null;

	const isSameSpot =
		source.droppableId === destination.droppableId &&
		source.index === destination.index;
	if (isSameSpot) return null;

	const { shownAtStart, current } = cardsOn(destination.droppableId);
	const currentIds = new Set(current.map((item) => item.id));
	// A drop's index doesn't count the dragged card itself. It does count the
	// ones that go with it, which stay in their lists until the drop, but none of
	// those can be what the cards land below.
	const above = shownAtStart
		.filter((item) => item.id !== draggableId)
		.slice(0, destination.index)
		.filter((item) => currentIds.has(item.id) && !itemIds.has(item.id));
	const afterItemId = above.at(-1)?.id ?? null;

	const landing = current.findIndex((item) => item.id === afterItemId) + 1;
	const alreadyThere = current
		.slice(landing, landing + itemIds.size)
		.filter((item) => itemIds.has(item.id));
	if (alreadyThere.length === itemIds.size) return null;

	return { itemIds, boardId: destination.droppableId, afterItemId };
}
