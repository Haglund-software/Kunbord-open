import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useBoards } from "@/lib/hooks/boardsStore";
import type { Item } from "@/lib/types/item";
import { useWorkspaceItemAccess } from "@/utils/hooks/useWorkspaceItemAccess";
import {
	clearSelectionAtom,
	multiselectModeAtom,
	selectedItemIdsAtom,
} from "@/utils/jotai/Multiselect";

/** Multiselect mode, only active for users who can edit items. Turning it off clears the selection. */
export function useMultiselectMode() {
	const [mode, setMode] = useAtom(multiselectModeAtom);
	const clearSelection = useSetAtom(clearSelectionAtom);
	const { canEditItems } = useWorkspaceItemAccess();

	const setActive = (next: boolean) => {
		if (!next) clearSelection();
		setMode(next);
	};

	return { isActive: mode && canEditItems, setActive };
}

/** Selected items that still exist on a board (drops items removed elsewhere). */
export function useSelectedItems(): Array<Item> {
	const picked = useAtomValue(selectedItemIdsAtom);
	const boards = useBoards() ?? [];
	return boards
		.flatMap((board) => board.items)
		.filter((item) => picked.has(item.id));
}

/** Ids of {@link useSelectedItems}. */
export function useSelectedItemIds(): ReadonlySet<string> {
	return new Set(useSelectedItems().map((item) => item.id));
}
