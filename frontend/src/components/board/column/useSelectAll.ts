import { atom, useAtomValue, useSetAtom } from "jotai";
import { atomPerKey } from "@/lib/jotai/atomPerKey";
import {
	selectedItemIdsAtom,
	setItemsSelectedAtom,
} from "@/utils/jotai/Multiselect";
import { useVisibleItems, visibleItemsAtom } from "../state/visibleItems";

/** Whether every card the board shows is selected. Never for a board that shows none. */
const allSelectedAtom = atomPerKey((boardId) =>
	atom((get) => {
		const visibleItems = get(visibleItemsAtom(boardId));
		const selected = get(selectedItemIdsAtom);
		return (
			visibleItems.length > 0 &&
			visibleItems.every((item) => selected.has(item.id))
		);
	}),
);

/** Selects or deselects every card the board shows under the search. */
export function useSelectAll(boardId: string) {
	const visibleItems = useVisibleItems(boardId);
	const allSelected = useAtomValue(allSelectedAtom(boardId));
	const setItemsSelected = useSetAtom(setItemsSelectedAtom);

	return {
		isEmpty: visibleItems.length === 0,
		allSelected,
		toggle: () =>
			setItemsSelected(
				visibleItems.map((item) => item.id),
				!allSelected,
			),
	};
}
