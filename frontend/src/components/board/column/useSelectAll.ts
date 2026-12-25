import { useSetAtom } from "jotai";
import {
	setBoardSelectionAtom,
	useBoardSelection,
} from "@/utils/jotai/Multiselect";
import { useVisibleItems } from "../state/visibleItems";

/** Selects or deselects every card the board shows under its search. */
export function useSelectAll(boardId: string) {
	const visibleItems = useVisibleItems(boardId);
	const selected = useBoardSelection(boardId);
	const setBoardSelection = useSetAtom(setBoardSelectionAtom);

	const isEmpty = visibleItems.length === 0;
	const allSelected =
		!isEmpty && visibleItems.every((item) => selected.has(item.id));

	return {
		isEmpty,
		allSelected,
		toggle: () =>
			setBoardSelection(
				boardId,
				visibleItems.map((item) => item.id),
				!allSelected,
			),
	};
}
