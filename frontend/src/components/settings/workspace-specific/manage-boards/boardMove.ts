import type { DraggableLocation, DropResult } from "@hello-pangea/dnd";

/** Puts a board right after `afterBoardId`, or first when that is null. */
export interface BoardMove {
	boardId: string;
	afterBoardId: string | null;
}

/** The droppable id of a row of boards, which says which row it is. */
export const rowDroppableId = (rowIndex: number) => String(rowIndex);

/**
 * The move a finished drag asks for, or null when it asks for none: dropped
 * outside the rows or back on its own spot.
 *
 * `boardIds` are shown in rows of `rowLength`. The board stays on the spot it was
 * dropped on, and the ones it passed move over, also to another row.
 */
export function toBoardMove(
	{
		draggableId,
		source,
		destination,
	}: Pick<DropResult, "draggableId" | "source" | "destination">,
	boardIds: ReadonlyArray<string>,
	rowLength: number,
): BoardMove | null {
	if (!destination) return null;

	// Counted over all rows. Dropped after the last board of a row, there may be
	// no such spot: it gets the last one in the row, or of all boards.
	const spot = ({ droppableId, index }: DraggableLocation) =>
		Math.min(
			Number(droppableId) * rowLength + Math.min(index, rowLength - 1),
			boardIds.length - 1,
		);
	const from = spot(source);
	const to = spot(destination);
	if (from === to) return null;

	const others = boardIds.filter((id) => id !== draggableId);
	return { boardId: draggableId, afterBoardId: others[to - 1] ?? null };
}

/**
 * `boards` in the order `move` gives them. Unchanged when they already are, or
 * when a board in the move isn't there.
 */
export function withBoardMoved<T extends { id: string }>(
	boards: Array<T>,
	{ boardId, afterBoardId }: BoardMove,
): Array<T> {
	const moved = boards.find((board) => board.id === boardId);
	const others = boards.filter((board) => board.id !== boardId);
	const afterIndex = others.findIndex((board) => board.id === afterBoardId);
	if (!moved || (afterBoardId !== null && afterIndex === -1)) return boards;

	return [
		...others.slice(0, afterIndex + 1),
		moved,
		...others.slice(afterIndex + 1),
	];
}
