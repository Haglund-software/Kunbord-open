import { atom, useAtomValue } from "jotai";
import { boardAtom } from "@/lib/hooks/boardsStore";
import { atomPerKey } from "@/lib/jotai/atomPerKey";
import type { Item } from "@/lib/types/item";
import { searchMatcherAtom } from "./boardSearch";

const NO_ITEMS: Array<Item> = [];

/**
 * The board's items that match its search, or all of them while it has none.
 * Worked out once per change and shared by everything that shows the board.
 */
export const visibleItemsAtom = atomPerKey((boardId) =>
	atom((get) => {
		const items = get(boardAtom(boardId))?.items ?? NO_ITEMS;
		const matches = get(searchMatcherAtom(boardId));
		return matches ? items.filter(matches) : items;
	}),
);

/** See {@link visibleItemsAtom}. */
export function useVisibleItems(boardId: string): Array<Item> {
	return useAtomValue(visibleItemsAtom(boardId));
}
