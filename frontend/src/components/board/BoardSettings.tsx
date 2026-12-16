import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import type { ReactNode } from "react";
import { createContext, useContext } from "react";
import { useAuth } from "@/lib/auth/session";
import type { Category } from "@/lib/types/category";
import { DEFAULT_USER_PREFERENCES } from "@/lib/types/userPreferences";
import type { WorkspaceAccess } from "@/lib/types/workspaceAccess";
import type {
	BoardColumnLayout,
	CardDensity,
} from "@/lib/types/workspaceSettings";
import { DEFAULT_WORKSPACE_PREFERENCES } from "@/lib/types/workspaceSettings";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import {
	categoriesQuery,
	userPreferencesQuery,
	workspaceSettingsQuery,
} from "@/queries";
import { useSharedWorkspaceCollaborators } from "@/utils/hooks/useSharedWorkspaceCollaborators";
import { useWorkspaceItemAccess } from "@/utils/hooks/useWorkspaceItemAccess";
import { multiselectModeAtom } from "@/utils/jotai/Multiselect";

/**
 * What every board and card on the kanban board shares: the workspace's and
 * the user's settings and access. Read once, for the whole
 * board, instead of in every board and card. They change rarely; state that
 * changes as the user works (drag, search, selection) lives in jotai.
 */
export interface BoardSettings {
	canEditItems: boolean;
	columnLayout: BoardColumnLayout;
	wrapColumns: boolean;
	cardDensity: CardDensity;
	showItemCount: boolean;
	showBoardDescription: boolean;
	stripedBoards: boolean;
	categories: Array<Category>;
	isSharedWorkspace: boolean;
	collaborators: Array<WorkspaceAccess>;
	collaboratorsPending: boolean;
}

const BoardSettingsContext = createContext<BoardSettings | null>(null);

const NO_CATEGORIES: Array<Category> = [];

export function BoardSettingsProvider({ children }: { children: ReactNode }) {
	const { isSignedIn, userId } = useAuth();
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom);
	const { canEditItems } = useWorkspaceItemAccess();
	const { data: settings } = useQuery(
		workspaceSettingsQuery(workspaceId ?? undefined, isSignedIn === true),
	);
	const { data: preferences } = useQuery(
		userPreferencesQuery(userId, isSignedIn === true),
	);
	const { data: categories = NO_CATEGORIES } = useQuery(
		categoriesQuery(workspaceId, isSignedIn === true),
	);
	const {
		isShared,
		collaborators,
		isPending: collaboratorsPending,
	} = useSharedWorkspaceCollaborators();

	const workspacePrefs = settings?.preferences;
	const value: BoardSettings = {
		canEditItems,
		columnLayout:
			workspacePrefs?.columnLayout ??
			DEFAULT_WORKSPACE_PREFERENCES.columnLayout,
		wrapColumns:
			workspacePrefs?.wrapColumns ?? DEFAULT_WORKSPACE_PREFERENCES.wrapColumns,
		cardDensity:
			workspacePrefs?.cardDensity ?? DEFAULT_WORKSPACE_PREFERENCES.cardDensity,
		showItemCount:
			preferences?.showItemCount ?? DEFAULT_USER_PREFERENCES.showItemCount,
		showBoardDescription:
			preferences?.showBoardDescriptions ??
			DEFAULT_USER_PREFERENCES.showBoardDescriptions,
		stripedBoards:
			preferences?.stripedBoards ?? DEFAULT_USER_PREFERENCES.stripedBoards,
		categories,
		isSharedWorkspace: isShared,
		collaborators,
		collaboratorsPending,
	};

	return (
		<BoardSettingsContext.Provider value={value}>
			{children}
		</BoardSettingsContext.Provider>
	);
}

/** See {@link BoardSettings}. Only inside a `BoardSettingsProvider`. */
export function useBoardSettings(): BoardSettings {
	const settings = useContext(BoardSettingsContext);
	if (settings === null) {
		throw new Error("useBoardSettings needs a BoardSettingsProvider");
	}
	return settings;
}

/** Multiselect is on, for a user who can edit items (as useMultiselectMode). */
export function useBoardMultiselect(): boolean {
	const { canEditItems } = useBoardSettings();
	return useAtomValue(multiselectModeAtom) && canEditItems;
}
