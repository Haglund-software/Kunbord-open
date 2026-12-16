import { atom, useAtomValue } from "jotai";
import { selectAtom } from "jotai/utils";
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

export type MultiselectAction =
	| "category"
	| "priority"
	| "assignee"
	| "archive";

/** Bulk action requested from the dock or toolbar; handled by MultiselectActionHost on the board. */
export const multiselectActionRequestAtom = atom<MultiselectAction | null>(
	null,
);

/** True while a board that can handle multiselect actions is mounted. */
export const multiselectHostReadyAtom = atom(false);

// ─── Selection ────────────────────────────────────────────────────────────
// The selected items, per board. Only the hooks and actions below read or
// change it, so a card subscribes to whether it is selected, and a board to
// its own selection, never to the whole map.

type Selection = ReadonlyMap<string, ReadonlySet<string>>;

const NOTHING_SELECTED: ReadonlySet<string> = new Set();

const selectionAtom = atom<Selection>(new Map());

const boardSelectionAtom = atomPerKey((boardId) =>
	selectAtom(
		selectionAtom,
		(selection) => selection.get(boardId) ?? NOTHING_SELECTED,
	),
);

/** Ids of the items selected on one board. */
export function useBoardSelection(boardId: string): ReadonlySet<string> {
	return useAtomValue(boardSelectionAtom(boardId));
}

const itemSelectedAtom = atomPerKey((key) => {
	const [boardId, itemId] = key.split(" ");
	return selectAtom(
		selectionAtom,
		(selection) => selection.get(boardId)?.has(itemId) === true,
	);
});

/** Whether one card is selected. Re-renders only when that changes. */
export function useIsItemSelected(boardId: string, itemId: string): boolean {
	return useAtomValue(itemSelectedAtom(`${boardId} ${itemId}`));
}

/** Every selected item id, across boards. */
export const selectedItemIdsAtom = atom(
	(get) => new Set([...get(selectionAtom).values()].flatMap((ids) => [...ids])),
);

function withBoardSelection(
	selection: Selection,
	boardId: string,
	ids: ReadonlySet<string>,
): Selection {
	const next = new Map(selection);
	next.set(boardId, ids);
	return next;
}

/** Selects the item, or deselects it if it is selected. */
export const toggleItemSelectionAtom = atom(
	null,
	(get, set, boardId: string, itemId: string) => {
		const selection = get(selectionAtom);
		const ids = new Set(selection.get(boardId));
		if (!ids.delete(itemId)) ids.add(itemId);
		set(selectionAtom, withBoardSelection(selection, boardId, ids));
	},
);

/** Selects or deselects each of `itemIds` on the board; others keep theirs. */
export const setBoardSelectionAtom = atom(
	null,
	(
		get,
		set,
		boardId: string,
		itemIds: ReadonlyArray<string>,
		selected: boolean,
	) => {
		const selection = get(selectionAtom);
		const ids = new Set(selection.get(boardId));
		for (const id of itemIds) {
			if (selected) ids.add(id);
			else ids.delete(id);
		}
		set(selectionAtom, withBoardSelection(selection, boardId, ids));
	},
);

/** Deselects everything. */
export const clearSelectionAtom = atom(null, (get, set) => {
	if (get(selectionAtom).size > 0) set(selectionAtom, new Map());
});
