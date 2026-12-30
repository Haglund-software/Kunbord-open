import { atom, useAtom, useAtomValue, useSetAtom } from "jotai";
import { PrivateBoardAtom } from "@/lib/hooks/boardsStore";
import type { Item } from "@/lib/types/item";
import { findItems } from "@/lib/utils/boardItems";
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

/**
 * Selected items that still exist on a board (drops items removed elsewhere),
 * in the order they are on the boards.
 */
export const selectedItemsAtom = atom((get) =>
	findItems(get(PrivateBoardAtom) ?? [], get(selectedItemIdsAtom)),
);

/** See {@link selectedItemsAtom}. */
export function useSelectedItems(): Array<Item> {
	return useAtomValue(selectedItemsAtom);
}

/** Ids of {@link useSelectedItems}. */
export function useSelectedItemIds(): ReadonlySet<string> {
	return new Set(useSelectedItems().map((item) => item.id));
}
