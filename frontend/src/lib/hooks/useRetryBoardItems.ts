import { useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys } from "@/queries";

/** Asks again for items that failed to load, and leaves the boards that have theirs alone. */
export function useRetryBoardItems() {
	const queryClient = useQueryClient();
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom);

	return (boardIds: ReadonlyArray<string>) => {
		for (const boardId of boardIds) {
			void queryClient.refetchQueries({
				queryKey: queryKeys.boardItems(workspaceId, boardId),
				predicate: (query) => query.state.status === "error",
			});
		}
	};
}
