import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useAuth } from "@/lib/auth/session";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { boardSummariesQuery } from "@/queries";

/**
 * Board name and item-count summaries. Only the selected workspace's are loaded,
 * so any other `workspaceId` gets nothing, and pending is true only while the
 * selected one is still loading.
 */
export function useBoardSummaries(workspaceId: string | null | undefined) {
	const { isSignedIn } = useAuth();
	const selectedId = useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const query = useQuery(boardSummariesQuery(selectedId, isSignedIn === true));
	const matches = workspaceId != null && workspaceId === selectedId;
	return {
		boards: matches ? query.data : undefined,
		pending: matches && query.isPending,
		error: matches && query.isError,
	};
}
