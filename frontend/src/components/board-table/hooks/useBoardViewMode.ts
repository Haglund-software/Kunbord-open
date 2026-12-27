import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useAuth } from "@/lib/auth/session";
import { DEFAULT_USER_WORKSPACE_SETTINGS } from "@/lib/types/userWorkspaceSettings";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { userWorkspaceSettingsQuery } from "@/queries";
import type { BoardViewMode } from "@/utils/jotai/PrivateBoards";
import { boardViewModeAtom } from "@/utils/jotai/PrivateBoards";

/** Whether the user has turned on the Board | Table switch in the selected workspace. */
export function useBoardTableViewEnabled(): boolean {
	const { isSignedIn } = useAuth();
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const { data: view = DEFAULT_USER_WORKSPACE_SETTINGS } = useQuery(
		userWorkspaceSettingsQuery(workspaceId, isSignedIn === true),
	);
	return view.showBoardTableSwitch;
}

/** The stored board layout, falling back to the board in a workspace without the switch. */
export function useBoardViewMode(): BoardViewMode {
	const stored = useAtomValue(boardViewModeAtom);
	const tableEnabled = useBoardTableViewEnabled();
	return tableEnabled && stored === "table" ? "table" : "board";
}
