import { useSetAtom } from "jotai";
import { useBoard } from "@/lib/hooks/boardsStore";
import {
	setBoardSelectionAtom,
	useBoardSelection,
} from "@/utils/jotai/Multiselect";
import { useBoardMultiselect, useBoardSettings } from "../BoardSettings";
import { useBoardSearch } from "../state/boardSearch";
import { useBoardDropState } from "../state/itemDrag";
import { useVisibleItems } from "../state/visibleItems";

/** What a board's column shows, worked out from the board and its state. */
export function useBoardColumn(boardId: string) {
	const board = useBoard(boardId);
	const { canEditItems } = useBoardSettings();
	const search = useBoardSearch(boardId);
	const visibleItems = useVisibleItems(boardId);
	const multiselect = useBoardMultiselect();
	const selected = useBoardSelection(boardId);
	const setBoardSelection = useSetAtom(setBoardSelectionAtom);
	const drop = useBoardDropState(boardId);

	// Select all only targets the items visible under the current search.
	const allVisibleSelected =
		visibleItems.length > 0 &&
		visibleItems.every((item) => selected.has(item.id));

	return {
		board,
		color: board?.boardColor.hexCode ?? "",
		canAddItems: canEditItems,
		search,
		visibleCount: visibleItems.length,
		/** The select-all button, while multiselect is on. */
		selectAll: multiselect
			? {
					allSelected: allVisibleSelected,
					disabled: visibleItems.length === 0,
					toggle: () =>
						setBoardSelection(
							boardId,
							visibleItems.map((item) => item.id),
							!allVisibleSelected,
						),
				}
			: undefined,
		isDragActive: drop.isDragActive,
		/** Dimmed while the dragged card can't drop here. */
		muted: drop.isDragActive && search.isOpen,
		hints: {
			/** The open search keeps the dragged card out. */
			searchBlocksDrop: drop.isDragActive && search.isOpen,
			/** Cards here can't be dragged while the search is open. */
			dragPaused: !multiselect && search.isOpen,
		},
	};
}
