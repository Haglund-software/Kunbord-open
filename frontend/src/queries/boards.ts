import type { QueryClient } from "@tanstack/react-query";
import { queryOptions } from "@tanstack/react-query";
import { getBoardItems, getBoardNames, getBoardSummaries } from "@/api/boards";
import type { Board, BoardHeader, BoardSummary } from "@/lib/types/board";
import type { Item } from "@/lib/types/item";
import { invalidateArchivedItems } from "./archive";
import { queryKeys } from "./keys";
import { requireWorkspaceId } from "./shared";

// A workspace's boards are cached in parts: the boards without their items, and
// each board's items on their own, so a change refetches only the boards it
// touched. `readBoards` puts them back together.

export const boardNamesQuery = (workspaceId: string | null, enabled: boolean) =>
	queryOptions({
		queryKey: queryKeys.boardNames(workspaceId),
		queryFn: () => getBoardNames(requireWorkspaceId(workspaceId)),
		refetchOnWindowFocus: true,
		retry: 3,
		enabled: enabled && !!workspaceId,
	});

export const boardItemsQuery = (
	workspaceId: string | null,
	boardId: string,
	{
		enabled,
		isLive,
	}: {
		enabled: boolean;
		/** Whether BoardChanges events reach this tab, see `useIsWorkspaceLive`. */
		isLive: boolean;
	},
) =>
	queryOptions({
		queryKey: queryKeys.boardItems(workspaceId, boardId),
		queryFn: () => getBoardItems(requireWorkspaceId(workspaceId), boardId),
		// One request per board: going back and forth between tabs shouldn't
		// repeat them all each time. BoardChanges marks them stale before that.
		// Without it (a private workspace has no live connection) coming back is
		// the only time to pick up what changed in another tab.
		staleTime: isLive ? 30 * 1000 : 0,
		refetchOnWindowFocus: true,
		retry: 3,
		enabled: enabled && !!workspaceId,
	});

export const boardSummariesQuery = (
	workspaceId: string | undefined,
	enabled: boolean,
) =>
	queryOptions({
		queryKey: queryKeys.boardSummaries(workspaceId),
		queryFn: () => getBoardSummaries(requireWorkspaceId(workspaceId)),
		staleTime: 30 * 60 * 1000,
		enabled: enabled && !!workspaceId,
		retry: 3,
	});

/** The boards themselves: their names, colors and order. Not their items. */
export function invalidateBoardNames(
	queryClient: QueryClient,
	workspaceId: string | null | undefined,
) {
	if (!workspaceId) return;
	const queryKey = queryKeys.boardNames(workspaceId);
	// The first fetch may have been answered before the change, and TanStack
	// Query would keep waiting for it instead of starting another.
	void queryClient.cancelQueries({ queryKey });
	void queryClient.invalidateQueries({ queryKey });
}

/** The mutation key of every write to a workspace's board items (useBoardActions). */
export const boardWriteKey = (workspaceId: string) =>
	["boardWrite", workspaceId] as const;

/** Notes that these boards' cached items are out of date, for `refetchStaleBoardItems`. */
export function markBoardItemsStale(
	queryClient: QueryClient,
	workspaceId: string,
	boardIds: Iterable<string>,
) {
	for (const boardId of boardIds) {
		const queryKey = queryKeys.boardItems(workspaceId, boardId);
		// A fetch that is under way may have been answered before the change, and
		// finishing it would clear the mark.
		void queryClient.cancelQueries({ queryKey });
		void queryClient.invalidateQueries({ queryKey, refetchType: "none" });
	}
}

/** Refetches the boards on screen that are marked stale. The others wait until they are shown. */
export function refetchStaleBoardItems(
	queryClient: QueryClient,
	workspaceId: string,
) {
	void queryClient.refetchQueries(
		{
			queryKey: queryKeys.boardItemsAll(workspaceId),
			type: "active",
			predicate: (query) => query.state.isInvalidated,
		},
		// Marking a board cancelled its fetch, so one under way is new enough.
		{ cancelRefetch: false },
	);
}

/**
 * Refetches the items of boards that changed outside `useBoardActions`. While
 * this tab's own writes are pending they are only marked: the server may not
 * have those writes yet, so refetching would undo them on screen until they are
 * saved. The last write to settle refetches every marked board.
 */
export function invalidateBoardItems(
	queryClient: QueryClient,
	workspaceId: string,
	boardIds: Iterable<string>,
) {
	markBoardItemsStale(queryClient, workspaceId, boardIds);
	const writePending =
		queryClient.isMutating({ mutationKey: boardWriteKey(workspaceId) }) > 0;
	if (!writePending) refetchStaleBoardItems(queryClient, workspaceId);
}

/** `invalidateBoardItems` for every board with cached or loading items. */
export function invalidateAllBoardItems(
	queryClient: QueryClient,
	workspaceId: string,
) {
	const boardIds = queryClient
		.getQueryCache()
		.findAll({ queryKey: queryKeys.boardItemsAll(workspaceId) })
		.map((query) => String(query.queryKey.at(-1)));
	invalidateBoardItems(queryClient, workspaceId, boardIds);
}

const NO_ITEMS: Array<Item> = [];

/**
 * A workspace's boards with their items, from the cache. Undefined until the
 * boards are cached. A board whose items aren't has none here.
 */
export function readBoards(
	queryClient: QueryClient,
	workspaceId: string | null,
): Array<Board> | undefined {
	const itemsKey = (boardId: string) =>
		queryKeys.boardItems(workspaceId, boardId);
	const boards = queryClient
		.getQueryData<Array<BoardHeader>>(queryKeys.boardNames(workspaceId))
		?.map((board) => ({
			...board,
			items:
				queryClient.getQueryData<Array<Item>>(itemsKey(board.id)) ?? NO_ITEMS,
		}));
	return (
		boards &&
		withoutDuplicates(
			boards,
			(id) => queryClient.getQueryState(itemsKey(id))?.dataUpdatedAt ?? 0,
		)
	);
}

/**
 * Two boards' items are fetched at slightly different moments, so a card that
 * moved can be on both for a while. It stays on the one fetched last: the drag
 * and drop library can't show a card twice.
 */
function withoutDuplicates(
	boards: Array<Board>,
	fetchedAt: (boardId: string) => number,
): Array<Board> {
	const boardOf = new Map<string, string>();
	const outdated = new Set<string>();
	for (const board of boards) {
		for (const { id } of board.items) {
			const other = boardOf.get(id);
			if (other === undefined || fetchedAt(board.id) >= fetchedAt(other)) {
				boardOf.set(id, board.id);
				if (other !== undefined) outdated.add(other);
			} else {
				outdated.add(board.id);
			}
		}
	}
	return boards.map((board) =>
		outdated.has(board.id)
			? {
					...board,
					items: board.items.filter(({ id }) => boardOf.get(id) === board.id),
				}
			: board,
	);
}

let hasMoreToWrite = false;

/**
 * True while `applyBoardsUpdate` has written some of the boards it changes but
 * not all: a moved card is on neither board, or on both.
 */
export const isBoardsUpdateIncomplete = () => hasMoreToWrite;

/**
 * Applies `update` to a workspace's cached boards, synchronously, and returns
 * the ids of the boards whose items it changed. Anything that reads the boards
 * through `PrivateBoardAtom` sees it in the same task and as one change, so a
 * drag and drop renders its drop and its move together.
 *
 * A refetch in flight would land on top of the update, so it is cancelled
 * first. Cancelling reverts it synchronously, and data written during a fetch
 * is what a later cancel reverts to, so there is no need to await it.
 *
 * A board whose items haven't loaded is left alone: one card would look like
 * all of them. It is still among the ids, for the refetch after the write.
 */
export function applyBoardsUpdate(
	queryClient: QueryClient,
	workspaceId: string,
	update: (boards: Array<Board>) => Array<Board>,
): Array<string> {
	const boards = readBoards(queryClient, workspaceId) ?? [];
	const itemsBefore = new Map(boards.map(({ id, items }) => [id, items]));
	const changed = update(boards).filter(
		({ id, items }) => items !== itemsBefore.get(id),
	);
	const loaded = changed.filter(({ id }) => itemsBefore.get(id) !== NO_ITEMS);

	const itemsKey = (boardId: string) =>
		queryKeys.boardItems(workspaceId, boardId);

	for (const { id } of loaded) {
		void queryClient.cancelQueries({ queryKey: itemsKey(id) });
	}
	try {
		loaded.forEach(({ id, items }, index) => {
			hasMoreToWrite = index < loaded.length - 1;
			queryClient.setQueryData<Array<Item>>(itemsKey(id), items);
		});
	} finally {
		hasMoreToWrite = false;
	}
	return changed.map(({ id }) => id);
}

/** Per-board item counts (Manage boards, the archive). */
export function invalidateBoardSummaries(
	queryClient: QueryClient,
	workspaceId: string,
) {
	void queryClient.invalidateQueries({
		queryKey: queryKeys.boardSummaries(workspaceId),
	});
}

/** What counts items: the board summaries, the categories and the workspace settings. */
export function invalidateItemCounts(
	queryClient: QueryClient,
	workspaceId: string,
) {
	invalidateBoardSummaries(queryClient, workspaceId);
	void queryClient.invalidateQueries({
		queryKey: queryKeys.categories(workspaceId),
	});
	void queryClient.invalidateQueries({
		queryKey: queryKeys.workspaceItemCounts,
	});
}

/** What a board change can touch besides the boards themselves: item counts, categories and the archive. */
export function invalidateBoardRelatedData(
	queryClient: QueryClient,
	workspaceId: string,
) {
	invalidateItemCounts(queryClient, workspaceId);
	invalidateArchivedItems(queryClient, workspaceId);
}

/** After items were put on a board or taken off it outside `useBoardActions`: its items, and all they touch. */
export function invalidateBoardContents(
	queryClient: QueryClient,
	workspaceId: string,
	boardId: string,
) {
	invalidateBoardItems(queryClient, workspaceId, [boardId]);
	invalidateBoardRelatedData(queryClient, workspaceId);
}

/** Drops the cached boards outright, so the next read cannot show stale ones. */
export function removeWorkspaceBoardCaches(
	queryClient: QueryClient,
	workspaceId: string,
) {
	queryClient.removeQueries({ queryKey: queryKeys.boardsAll(workspaceId) });
	queryClient.removeQueries({
		queryKey: queryKeys.boardSummaries(workspaceId),
	});
}

export function boardsToSummaries(boards: Array<Board>): Array<BoardSummary> {
	return boards.map((b) => ({
		id: b.id,
		name: b.name,
		description: b.description,
		previousBoard: b.previousBoard,
		boardColor: b.boardColor,
		itemCount: b.items.length,
	}));
}

/** After a template creates the boards: seed the caches from the response. */
export function syncBoardCachesAfterTemplate(
	queryClient: QueryClient,
	workspaceId: string,
	boards: Array<Board>,
) {
	if (boards.length > 0) {
		// The items first, so no board shows up as still loading.
		for (const { id, items } of boards) {
			queryClient.setQueryData(queryKeys.boardItems(workspaceId, id), items);
		}
		queryClient.setQueryData<Array<BoardHeader>>(
			queryKeys.boardNames(workspaceId),
			boards.map(({ items: _, ...board }) => board),
		);
		queryClient.setQueryData(
			queryKeys.boardSummaries(workspaceId),
			boardsToSummaries(boards),
		);
	} else {
		invalidateBoardNames(queryClient, workspaceId);
		invalidateBoardSummaries(queryClient, workspaceId);
	}
}
