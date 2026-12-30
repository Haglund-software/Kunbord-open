import type { Board } from "@/lib/types/board";
import type { Item } from "@/lib/types/item";

/**
 * The new place of one or more cards: on `boardId`, below `afterItemId` or on
 * top when it is null. They land together, in the order `findItems` gives.
 */
export interface ItemMove {
	itemIds: ReadonlySet<string>;
	boardId: string;
	/** Never one of `itemIds`. */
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

/** The items in `itemIds` that exist, in the order of the boards and of the items on them. */
export function findItems(
	boards: ReadonlyArray<Board>,
	itemIds: ReadonlySet<string>,
): Array<Item> {
	return boards
		.flatMap((board) => board.items)
		.filter((item) => itemIds.has(item.id));
}

/**
 * Moves items, from whichever boards they are on. Returns `boards` as they were
 * when none of the items or the target board exists, and puts the items on top
 * when `afterItemId` isn't on the target board.
 */
export function moveItems(
	boards: ReadonlyArray<Board>,
	{ itemIds, boardId, afterItemId }: ItemMove,
): Array<Board> {
	const moved = findItems(boards, itemIds);
	if (moved.length === 0 || !boards.some((board) => board.id === boardId)) {
		return [...boards];
	}

	const others = removeItems(boards, itemIds);
	const target = others.find((board) => board.id === boardId);
	const above =
		target?.items.findIndex((other) => other.id === afterItemId) ?? -1;
	return moved.reduce(
		(result, item, i) => insertItemAt(result, boardId, above + 1 + i, item),
		others,
	);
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
