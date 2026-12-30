import { atom, useAtomValue } from "jotai";
import { atomPerKey } from "@/lib/jotai/atomPerKey";

/** Older builds kept the mode in localStorage under this key. */
export const LEGACY_MULTISELECT_MODE_KEY = "multiselectMode";

/**
 * Multiselect mode on/off, for this page load only: a reload or a new tab
 * starts with it off, instead of reopening in bulk-select mode.
 */
export const multiselectModeAtom = atom(false);

// Drop the value an older build saved, the first time the mode is used.
multiselectModeAtom.onMount = () => {
	try {
		localStorage.removeItem(LEGACY_MULTISELECT_MODE_KEY);
	} catch {
		// Storage blocked: there is nothing stored to remove.
	}
};

/** The archive confirmation, opened from the dock or toolbar; shown by ArchiveSelectedDialog on the board. */
export const archiveSelectedOpenAtom = atom(false);

/** True while a board that can handle multiselect actions is mounted. */
export const multiselectHostReadyAtom = atom(false);

// ─── Selection ────────────────────────────────────────────────────────────
// The selected items, by id alone: a card stays selected when it moves to
// another board. A card subscribes to whether it is selected, never to the
// whole set.

/** Every selected item id, across boards. */
export const selectedItemIdsAtom = atom<ReadonlySet<string>>(new Set<string>());

const itemSelectedAtom = atomPerKey((itemId) =>
	atom((get) => get(selectedItemIdsAtom).has(itemId)),
);

/** Whether one card is selected. Re-renders only when that changes. */
export function useIsItemSelected(itemId: string): boolean {
	return useAtomValue(itemSelectedAtom(itemId));
}

/** Selects the item, or deselects it if it is selected. */
export const toggleItemSelectionAtom = atom(
	null,
	(get, set, itemId: string) => {
		const ids = new Set(get(selectedItemIdsAtom));
		if (!ids.delete(itemId)) ids.add(itemId);
		set(selectedItemIdsAtom, ids);
	},
);

/** Selects or deselects each of `itemIds`; others keep theirs. */
export const setItemsSelectedAtom = atom(
	null,
	(get, set, itemIds: ReadonlyArray<string>, selected: boolean) => {
		const ids = new Set(get(selectedItemIdsAtom));
		for (const id of itemIds) {
			if (selected) ids.add(id);
			else ids.delete(id);
		}
		set(selectedItemIdsAtom, ids);
	},
);

/** Deselects everything. */
export const clearSelectionAtom = atom(null, (get, set) => {
	if (get(selectedItemIdsAtom).size > 0) {
		set(selectedItemIdsAtom, new Set<string>());
	}
});
