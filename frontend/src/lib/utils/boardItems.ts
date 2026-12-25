import type { Board } from "@/lib/types/board";
import type { Item } from "@/lib/types/item";

/** A card's new place: on `boardId`, below `afterItemId` or on top when it is null. */
export interface ItemMove {
	itemId: string;
	boardId: string;
	afterItemId: string | null;
}

/** Item fields an edit can change. Position and identity stay with the move functions. */
export type ItemFields = Partial<Omit<Item, "id" | "boardId" | "previousItem">>;

/** Inserts `item` at `index` of `boardId`, linking it to the item before it and the item after it to it. */
export function insertItemAt(
	boards: ReadonlyArray<Board>,
	boardId: string,
	index: number,
	item: Item,
): Array<Board> {
	return boards.map((board) => {
		if (board.id !== boardId) return board;

		const before = board.items.slice(0, index);
		const [next, ...rest] = board.items.slice(index);
		const inserted: Item = {
			...item,
			boardId,
			previousItem: before.at(-1)?.id ?? null,
		};
		return {
			...board,
			items: next
				? [...before, inserted, { ...next, previousItem: inserted.id }, ...rest]
				: [...before, inserted],
		};
	});
}

/** Inserts `newItem` at the top of `boardId`, re-linking the previous head. Other boards are untouched. */
export function insertItemAtHead(
	boards: ReadonlyArray<Board>,
	boardId: string,
	newItem: Item,
): Array<Board> {
	return insertItemAt(boards, boardId, 0, newItem);
}

/** Removes `itemId` from `boardId`, linking its successor to its predecessor. */
export function removeItem(
	boards: ReadonlyArray<Board>,
	boardId: string,
	itemId: string,
): Array<Board> {
	return boards.map((board) => {
		if (board.id !== boardId) return board;

		const removed = board.items.find((item) => item.id === itemId);
		if (!removed) return board;
		return {
			...board,
			items: board.items
				.filter((item) => item.id !== itemId)
				.map((item) =>
					item.previousItem === itemId
						? { ...item, previousItem: removed.previousItem }
						: item,
				),
		};
	});
}

/** Removes every item in `itemIds`, pointing each remaining item past the removed run in front of it. */
export function removeItems(
	boards: ReadonlyArray<Board>,
	itemIds: ReadonlySet<string>,
): Array<Board> {
	return boards.map((board) => {
		if (!board.items.some((item) => itemIds.has(item.id))) return board;

		const byId = new Map(board.items.map((item) => [item.id, item]));
		return {
			...board,
			items: board.items
				.filter((item) => !itemIds.has(item.id))
				.map((item) => {
					let previous = item.previousItem;
					while (previous != null && itemIds.has(previous)) {
						previous = byId.get(previous)?.previousItem ?? null;
					}
					return previous === item.previousItem
						? item
						: { ...item, previousItem: previous };
				}),
		};
	});
}

/** The item with `itemId`, whichever board it is on. */
export function findItem(
	boards: ReadonlyArray<Board>,
	itemId: string,
): Item | undefined {
	return boards
		.flatMap((board) => board.items)
		.find((item) => item.id === itemId);
}

/**
 * Moves an item, from whichever board it is on. Returns `boards` as they were
 * when the item or the target board doesn't exist, and puts the item on top
 * when `afterItemId` isn't on the target board.
 */
export function moveItem(
	boards: ReadonlyArray<Board>,
	{ itemId, boardId, afterItemId }: ItemMove,
): Array<Board> {
	const item = findItem(boards, itemId);
	if (!item || !boards.some((board) => board.id === boardId)) {
		return [...boards];
	}

	const others = removeItems(boards, new Set([itemId]));
	const target = others.find((board) => board.id === boardId);
	const above =
		target?.items.findIndex((other) => other.id === afterItemId) ?? -1;
	return insertItemAt(others, boardId, above + 1, item);
}

/** Applies `fields` to every item in `itemIds`. Boards without one of them are returned as they were. */
export function updateItems(
	boards: ReadonlyArray<Board>,
	itemIds: ReadonlySet<string>,
	fields: ItemFields,
): Array<Board> {
	return boards.map((board) =>
		board.items.some((item) => itemIds.has(item.id))
			? {
					...board,
					items: board.items.map((item) =>
						itemIds.has(item.id) ? { ...item, ...fields } : item,
					),
				}
			: board,
	);
}
