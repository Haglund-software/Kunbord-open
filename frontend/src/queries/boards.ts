import type { QueryClient } from "@tanstack/react-query";
import { queryOptions } from "@tanstack/react-query";
import { getBoardSummaries, getBoards } from "@/api/boards";
import type { Board, BoardSummary } from "@/lib/types/board";
import { invalidateArchivedItems } from "./archive";
import { queryKeys } from "./keys";
import { requireWorkspaceId } from "./shared";

export const boardsQuery = (workspaceId: string | null, enabled: boolean) =>
	queryOptions({
		queryKey: queryKeys.boards(workspaceId),
		queryFn: () => getBoards(requireWorkspaceId(workspaceId)),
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

export function invalidateBoards(
	queryClient: QueryClient,
	workspaceId: string | null | undefined,
) {
	if (!workspaceId) return;
	void queryClient.invalidateQueries({
		queryKey: queryKeys.boards(workspaceId),
	});
}

/**
 * Applies `update` to a workspace's cached boards, synchronously. Anything
 * that reads the boards through `PrivateBoardAtom` sees it in the same task,
 * so a drag and drop renders its drop and its move together.
 *
 * A refetch in flight would land on top of the update, so it is cancelled
 * first. Cancelling reverts it synchronously, and data written during a fetch
 * is what a later cancel reverts to, so there is no need to await it.
 */
export function applyBoardsUpdate(
	queryClient: QueryClient,
	queryKey: ReturnType<typeof queryKeys.boards>,
	update: (boards: Array<Board>) => Array<Board>,
) {
	void queryClient.cancelQueries({ queryKey, exact: true });
	queryClient.setQueryData<Array<Board>>(
		queryKey,
		(boards) => boards && update(boards),
	);
}

/** Per-board item counts (Settings › Workspaces, Manage boards). */
export function invalidateBoardSummaries(
	queryClient: QueryClient,
	workspaceId: string,
) {
	void queryClient.invalidateQueries({
		queryKey: queryKeys.boardSummaries(workspaceId),
	});
}

/** What a board change can touch besides the boards themselves. */
function invalidateBoardRelatedData(
	queryClient: QueryClient,
	workspaceId: string,
) {
	invalidateBoardSummaries(queryClient, workspaceId);
	void queryClient.invalidateQueries({
		queryKey: queryKeys.categories(workspaceId),
	});
	invalidateArchivedItems(queryClient, workspaceId);
}

/** Boards, their summaries, categories and the archive: everything a board change can touch. */
export function invalidateWorkspaceBoardData(
	queryClient: QueryClient,
	workspaceId: string,
) {
	invalidateBoards(queryClient, workspaceId);
	invalidateBoardRelatedData(queryClient, workspaceId);
}

/** The mutation key of every write to a workspace's board items (useBoardActions). */
export const boardWriteKey = (workspaceId: string) =>
	["boardWrite", workspaceId] as const;

/**
 * `invalidateWorkspaceBoardData` for a change heard over SignalR, which can
 * arrive while this tab's own writes are pending. The server may not have those
 * yet, so refetching the boards would undo them on screen until they are saved.
 * The last write to settle refetches the boards, and that brings in this change
 * too.
 */
export function invalidateWorkspaceBoardDataFromHub(
	queryClient: QueryClient,
	workspaceId: string,
) {
	const writePending =
		queryClient.isMutating({ mutationKey: boardWriteKey(workspaceId) }) > 0;
	if (!writePending) invalidateBoards(queryClient, workspaceId);
	invalidateBoardRelatedData(queryClient, workspaceId);
}

/** Drops the cached boards outright, so the next read cannot show stale ones. */
export function removeWorkspaceBoardCaches(
	queryClient: QueryClient,
	workspaceId: string,
) {
	queryClient.removeQueries({ queryKey: queryKeys.boards(workspaceId) });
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

/** After a template creates the boards: seed both caches from the response. */
export function syncBoardCachesAfterTemplate(
	queryClient: QueryClient,
	workspaceId: string,
	boards: Array<Board>,
) {
	if (boards.length > 0) {
		queryClient.setQueryData(queryKeys.boards(workspaceId), boards);
		queryClient.setQueryData(
			queryKeys.boardSummaries(workspaceId),
			boardsToSummaries(boards),
		);
	} else {
		invalidateBoards(queryClient, workspaceId);
		invalidateBoardSummaries(queryClient, workspaceId);
	}
}
