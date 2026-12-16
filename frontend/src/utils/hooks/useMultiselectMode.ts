import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useBoards } from "@/lib/hooks/boardsStore";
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

/** Selected item ids that still exist on a board (drops items removed elsewhere). */
export function useSelectedItemIds(): ReadonlySet<string> {
	const picked = useAtomValue(selectedItemIdsAtom);
	const boards = useBoards() ?? [];
	return new Set(
		boards
			.flatMap((board) => board.items)
			.filter((item) => picked.has(item.id))
			.map((item) => item.id),
	);
}
