import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useAuth } from "@/lib/auth/session";
import { userPreferencesQuery } from "@/queries";
import type { BoardViewMode } from "@/utils/jotai/PrivateBoards";
import { boardViewModeAtom } from "@/utils/jotai/PrivateBoards";

/** Whether the user has opted in to the board table view (account-level preference). */
export function useBoardTableViewEnabled(): boolean {
	const { isSignedIn, userId } = useAuth();
	const { data } = useQuery(userPreferencesQuery(userId, isSignedIn === true));
	return data?.enableBoardTableView ?? false;
}

/** The stored board layout, falling back to the board when table view is not enabled. */
export function useBoardViewMode(): BoardViewMode {
	const stored = useAtomValue(boardViewModeAtom);
	const tableEnabled = useBoardTableViewEnabled();
	return tableEnabled && stored === "table" ? "table" : "board";
}
