import type { QueryClient } from "@tanstack/react-query";
import {
	matchQuery,
	replaceEqualDeep,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { atom, useAtomValue, useStore } from "jotai";
import { selectAtom } from "jotai/utils";
import { useLayoutEffect } from "react";
import { atomPerKey } from "@/lib/jotai/atomPerKey";
import type { Board } from "@/lib/types/board";
import type { Item } from "@/lib/types/item";
import { findItem } from "@/lib/utils/boardItems";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import {
	boardNamesQuery,
	isBoardsUpdateIncomplete,
	queryKeys,
	readBoards,
} from "@/queries";

// The query cache is the only board store: every write goes there
// (useBoardActions). It holds the boards and each board's items apart, so they
// load and refetch on their own. Components read them from jotai instead, put
// together, as a copy that changes in the same task as the cache does.
// TanStack Query tells its own subscribers in a later microtask, so a drag
// and drop would render the drop first and the moved card after it; the drop
// and the move have to land in one render (@hello-pangea/dnd reorders
// synchronously).

type Store = ReturnType<typeof useStore>;

/** Whether a board's items are here, still loading, or failed to load. */
export type BoardItemsStatus = "loading" | "failed" | "ready";

interface BoardsCopy {
	workspaceId: string | null;
	boards: Array<Board> | undefined;
	/** By board id. */
	itemsStatus: Record<string, BoardItemsStatus>;
}

/** What the query cache holds. Written only by `mirrorBoardsCache`. */
const boardsCopyAtom = atom<BoardsCopy | null>(null);

const selectedCopyAtom = atom((get) => {
	const copy = get(boardsCopyAtom);
	return copy?.workspaceId === get(SelectedWorkspaceIdAtom) ? copy : null;
});

/**
 * The selected workspace's boards, read-only. Undefined until they are
 * cached, and never another workspace's. A board has no items until they have
 * loaded: see `useBoardItemsStatus`.
 */
export const PrivateBoardAtom = atom((get) => get(selectedCopyAtom)?.boards);

/** Puts together what `boardsCopyAtom` holds, from the query cache. */
function copyBoards(
	queryClient: QueryClient,
	workspaceId: string | null,
): BoardsCopy {
	const statusOf = (boardId: string): BoardItemsStatus => {
		const state = queryClient.getQueryState(
			queryKeys.boardItems(workspaceId, boardId),
		);
		if (state?.data !== undefined) return "ready";
		return state?.status === "error" ? "failed" : "loading";
	};

	const boards = readBoards(queryClient, workspaceId);
	return {
		workspaceId,
		boards,
		itemsStatus: Object.fromEntries(
			(boards ?? []).map(({ id }) => [id, statusOf(id)]),
		),
	};
}

/**
 * Copies a workspace's cached boards into `PrivateBoardAtom` now and after
 * every change to them. Query cache listeners run inside `setQueryData`, and
 * jotai tells its subscribers at once, so a write made in an event handler
 * renders with that event. Returns the unsubscribe.
 */
export function mirrorBoardsCache(
	queryClient: QueryClient,
	store: Store,
	workspaceId: string | null,
): () => void {
	const boardQueries = { queryKey: queryKeys.boardsAll(workspaceId) };

	const sync = () => {
		const before = store.get(boardsCopyAtom);
		// Keeps every board and item that didn't change, so only what shows a
		// changed one re-renders.
		const after = replaceEqualDeep(
			before,
			copyBoards(queryClient, workspaceId),
		);
		if (after !== before) store.set(boardsCopyAtom, after);
	};

	sync();
	return queryClient.getQueryCache().subscribe((event) => {
		const isChange = event.type === "updated" || event.type === "removed";
		if (!isChange || isBoardsUpdateIncomplete()) return;
		if (matchQuery(boardQueries, event.query)) sync();
	});
}

/**
 * Keeps `PrivateBoardAtom` in step with the selected workspace's cached
 * boards. Mount once, in the app shell, next to `BoardItemsQueries`.
 */
export function useBoardsMirror() {
	const queryClient = useQueryClient();
	const store = useStore();
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom);

	// Keeps the cached boards while no board view is open, for the shell's
	// readers. Never fetches (BoardIndexComponent does) and never re-renders.
	useQuery({ ...boardNamesQuery(workspaceId, false), notifyOnChangeProps: [] });

	// Layout effect: a workspace switch shows its boards before the next paint.
	useLayoutEffect(
		() => mirrorBoardsCache(queryClient, store, workspaceId),
		[queryClient, store, workspaceId],
	);
}

/** True when `b` holds the same data as `a`, for selectors that build arrays. */
export function isStructurallyEqual<T>(a: T, b: T): boolean {
	return replaceEqualDeep(a, b) === a;
}

// ─── Reading ──────────────────────────────────────────────────────────────
// Cached boards are structurally shared: a write keeps every board and item it
// didn't change, so a per-board selector only re-renders the boards it changed.

const itemsStatusAtom = atomPerKey((boardId) =>
	atom((get) => get(selectedCopyAtom)?.itemsStatus[boardId] ?? "loading"),
);

/** Whether one board's items have loaded. Until then the board looks empty. */
export function useBoardItemsStatus(boardId: string): BoardItemsStatus {
	return useAtomValue(itemsStatusAtom(boardId));
}

const NO_STATUSES: BoardsCopy["itemsStatus"] = {};

const allItemsStatusAtom = atom(
	(get) => get(selectedCopyAtom)?.itemsStatus ?? NO_STATUSES,
);

/** Every board's items status by board id, for views that show the boards together. */
export function useAllBoardItemsStatus(): Readonly<
	Record<string, BoardItemsStatus>
> {
	return useAtomValue(allItemsStatusAtom);
}

/** All of the selected workspace's boards. Re-renders on any board change. */
export function useBoards(): Array<Board> | undefined {
	return useAtomValue(PrivateBoardAtom);
}

/** One board, by id. */
export const boardAtom = atomPerKey((boardId) =>
	selectAtom(PrivateBoardAtom, (boards) =>
		boards?.find((board) => board.id === boardId),
	),
);

/** One board. Re-renders only when that board changes. */
export function useBoard(boardId: string): Board | undefined {
	return useAtomValue(boardAtom(boardId));
}

const itemAtom = atomPerKey((itemId) =>
	selectAtom(PrivateBoardAtom, (boards) => boards && findItem(boards, itemId)),
);

/**
 * One item, on whichever board it is now. Re-renders only when that item
 * changes. Searches every board, so not for each card in a list.
 */
export function useItem(itemId: string): Item | undefined {
	return useAtomValue(itemAtom(itemId));
}

const moveTargetsAtom = atomPerKey((boardId) =>
	selectAtom(
		PrivateBoardAtom,
		(boards) => boards?.filter((board) => board.id !== boardId),
		isStructurallyEqual,
	),
);

/** Boards an item on `boardId` can move to: all the others. */
export function useMoveTargetBoards(boardId: string): Array<Board> | undefined {
	return useAtomValue(moveTargetsAtom(boardId));
}

const boardIdsAtom = selectAtom(
	PrivateBoardAtom,
	(boards) => boards?.map((board) => board.id),
	isStructurallyEqual,
);

/** Board ids in order. Re-renders when boards are added, removed or moved. */
export function useBoardIds(): Array<string> | undefined {
	return useAtomValue(boardIdsAtom);
}

/** Whether the selected workspace has any boards. */
export const hasBoardsAtom = atom(
	(get) => (get(PrivateBoardAtom)?.length ?? 0) > 0,
);
