import { atom } from "jotai";
import type { Item } from "@/lib/types/item";
import { textMatcher } from "@/lib/utils/textMatcher";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { LocaleAtom } from "@/utils/jotai/Locale";

// The search above the boards, which filters the cards on all of them.

interface Search {
	workspaceId: string | null;
	query: string;
}

const searchAtom = atom<Search | null>(null);

/** What the user typed. Empty in any workspace but the one they typed it in. */
export const searchQueryAtom = atom(
	(get) => {
		const search = get(searchAtom);
		if (search === null) return "";
		return search.workspaceId === get(SelectedWorkspaceIdAtom)
			? search.query
			: "";
	},
	(get, set, query: string) =>
		set(searchAtom, { workspaceId: get(SelectedWorkspaceIdAtom), query }),
);

/** Forgets a search from another workspace, so going back starts without it. */
export const dropOldSearchAtom = atom(null, (get, set) => {
	const search = get(searchAtom);
	if (search && search.workspaceId !== get(SelectedWorkspaceIdAtom)) {
		set(searchAtom, null);
	}
});

/** Forgets the search, for sign-out. */
export const clearSearchAtom = atom(null, (_get, set) => set(searchAtom, null));

/** Tests an item against the search. Null while there is nothing to look for. */
export const searchMatcherAtom = atom((get) => {
	const matches = textMatcher(get(searchQueryAtom), get(LocaleAtom));
	return matches && ((item: Item) => matches([item.name, item.description]));
});
