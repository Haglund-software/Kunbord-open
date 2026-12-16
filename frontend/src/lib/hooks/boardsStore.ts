import type { QueryClient } from "@tanstack/react-query";
import {
	hashKey,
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
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { boardsQuery, queryKeys } from "@/queries";

// The boards query is the only board store: every write goes to the query
// cache (useBoardActions). Components read the boards from jotai instead, as a
// copy of that cache that changes in the same task as the cache does.
// TanStack Query tells its own subscribers in a later microtask, so a drag
// and drop would render the drop first and the moved card after it; the drop
// and the move have to land in one render (@hello-pangea/dnd reorders
// synchronously).

type Store = ReturnType<typeof useStore>;

interface BoardsCopy {
	workspaceId: string | null;
	boards: Array<Board> | undefined;
}

/** What the boards query holds. Written only by `mirrorBoardsCache`. */
const boardsCopyAtom = atom<BoardsCopy | null>(null);

/**
 * The selected workspace's boards, read-only. Undefined until they are
 * cached, and never another workspace's.
 */
export const PrivateBoardAtom = atom((get) => {
	const copy = get(boardsCopyAtom);
	if (copy === null || copy.workspaceId !== get(SelectedWorkspaceIdAtom)) {
		return undefined;
	}
	return copy.boards;
});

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
	const queryKey = queryKeys.boards(workspaceId);
	const queryHash = hashKey(queryKey);

	const sync = () => {
		const boards = queryClient.getQueryData<Array<Board>>(queryKey);
		const copy = store.get(boardsCopyAtom);
		if (copy?.workspaceId === workspaceId && copy.boards === boards) return;
		store.set(boardsCopyAtom, { workspaceId, boards });
	};

	sync();
	return queryClient.getQueryCache().subscribe((event) => {
		if (event.query.queryHash === queryHash) sync();
	});
}

/**
 * Keeps `PrivateBoardAtom` in step with the selected workspace's boards
 * query. Mount once, in the app shell.
 */
export function useBoardsMirror() {
	const queryClient = useQueryClient();
	const store = useStore();
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom);

	// Keeps the cached boards while no board view is open, for the shell's
	// readers. Never fetches (BoardIndexComponent does) and never re-renders.
	useQuery({ ...boardsQuery(workspaceId, false), notifyOnChangeProps: [] });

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

const itemAtom = atomPerKey((key) => {
	const [boardId, itemId] = key.split(" ");
	return selectAtom(PrivateBoardAtom, (boards) =>
		boards
			?.find((board) => board.id === boardId)
			?.items.find((item) => item.id === itemId),
	);
});

/** One item. Re-renders only when that item changes. */
export function useBoardItem(
	boardId: string,
	itemId: string,
): Item | undefined {
	return useAtomValue(itemAtom(`${boardId} ${itemId}`));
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
