import { atom, useAtomValue } from "jotai";
import { selectAtom } from "jotai/utils";
import { boardAtom, isStructurallyEqual } from "@/lib/hooks/boardsStore";
import { atomPerKey } from "@/lib/jotai/atomPerKey";
import type { Item } from "@/lib/types/item";
import { searchMatcherAtom } from "./boardSearch";

const NO_ITEMS: Array<Item> = [];

/**
 * The board's items that match the search, or all of them without one. Worked
 * out once per change and shared by everything that shows the board. The list
 * stays the same while the same items match, so typing only re-renders the
 * boards it changes.
 */
export const visibleItemsAtom = atomPerKey((boardId) =>
	selectAtom(
		atom((get) => {
			const items = get(boardAtom(boardId))?.items ?? NO_ITEMS;
			const matches = get(searchMatcherAtom);
			return matches ? items.filter(matches) : items;
		}),
		(items) => items,
		isStructurallyEqual,
	),
);

/** See {@link visibleItemsAtom}. */
export function useVisibleItems(boardId: string): Array<Item> {
	return useAtomValue(visibleItemsAtom(boardId));
}
