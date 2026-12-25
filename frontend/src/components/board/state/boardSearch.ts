import { atom, useAtomValue, useSetAtom } from "jotai";
import { selectAtom } from "jotai/utils";
import { atomPerKey } from "@/lib/jotai/atomPerKey";
import type { Item } from "@/lib/types/item";
import { textMatcher } from "@/lib/utils/textMatcher";
import { LocaleAtom } from "@/utils/jotai/Locale";

// Each board's item search. Only the hooks and actions below read or change
// it, so a board subscribes to its own search, never to the others'.

/** What each board with its search box open is searching for. */
const searchesAtom = atom<ReadonlyMap<string, string>>(new Map());

/** The board's query, or undefined while its search box is closed. */
const queryAtom = atomPerKey((boardId) =>
	selectAtom(searchesAtom, (searches) => searches.get(boardId)),
);

const searchOpenAtom = atomPerKey((boardId) =>
	atom((get) => get(queryAtom(boardId)) !== undefined),
);

/** Opens the board's search box, with an empty query. */
export const openSearchAtom = atom(null, (get, set, boardId: string) => {
	const searches = get(searchesAtom);
	if (searches.has(boardId)) return;
	set(searchesAtom, new Map(searches).set(boardId, ""));
});

/** Closes the board's search box and forgets its query. */
export const closeSearchAtom = atom(null, (get, set, boardId: string) => {
	const searches = get(searchesAtom);
	if (!searches.has(boardId)) return;
	const next = new Map(searches);
	next.delete(boardId);
	set(searchesAtom, next);
});

export const setSearchQueryAtom = atom(
	null,
	(get, set, boardId: string, query: string) => {
		const searches = get(searchesAtom);
		// Typing into a box that is closing doesn't open it again.
		if (!searches.has(boardId)) return;
		set(searchesAtom, new Map(searches).set(boardId, query));
	},
);

/** Closes every search box, for sign-out. */
export const clearSearchesAtom = atom(null, (get, set) => {
	if (get(searchesAtom).size > 0) set(searchesAtom, new Map());
});

/** Tests an item against the board's search. Null while there is no query. */
export const searchMatcherAtom = atomPerKey((boardId) =>
	atom((get) => {
		const query = get(queryAtom(boardId)) ?? "";
		const matches = textMatcher(query, get(LocaleAtom));
		return matches && ((item: Item) => matches([item.name, item.description]));
	}),
);

export interface BoardSearch {
	isOpen: boolean;
	/** What the user typed; empty while the box is closed. */
	query: string;
	open: () => void;
	close: () => void;
	setQuery: (query: string) => void;
}

/** One board's search box. */
export function useBoardSearch(boardId: string): BoardSearch {
	const query = useAtomValue(queryAtom(boardId));
	const open = useSetAtom(openSearchAtom);
	const close = useSetAtom(closeSearchAtom);
	const setQuery = useSetAtom(setSearchQueryAtom);

	return {
		isOpen: query !== undefined,
		query: query ?? "",
		open: () => open(boardId),
		close: () => close(boardId),
		setQuery: (next) => setQuery(boardId, next),
	};
}

/** Whether the board's search box is open. Drags wait while it is. */
export function useIsBoardSearchOpen(boardId: string): boolean {
	return useAtomValue(searchOpenAtom(boardId));
}
