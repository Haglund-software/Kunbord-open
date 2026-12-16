import type { QueryClient } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";
import type { createStore } from "jotai";
import { useStore } from "jotai";
import { RESET } from "jotai/utils";
import { useEffect, useRef } from "react";
import { clearSearchesAtom } from "@/components/board/state/boardSearch";
import { clearLastSettingsTab } from "@/components/settings/lastSettingsTab";
import { sessionQuery, useAuth } from "@/lib/auth/session";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import {
	clearSelectionAtom,
	multiselectActionRequestAtom,
	multiselectModeAtom,
} from "@/utils/jotai/Multiselect";
import { newItemRequestAtom } from "@/utils/jotai/NewItemRequest";
import {
	appViewSelectorAtom,
	boardViewModeAtom,
} from "@/utils/jotai/PrivateBoards";
import { WorkspaceAccessAtom } from "@/utils/jotai/WorkspaceAccessAtom";
import { workspacePresenceByIdAtom } from "@/utils/jotai/WorkspacePresenceCount";

type JotaiStore = ReturnType<typeof createStore>;

/**
 * Forgets what the signed-in account left in this tab, so the next person on
 * the browser starts clean. Not every cached query is keyed by user (the
 * workspace list stays fresh for a week), so the whole query cache goes, but
 * for the session itself.
 *
 * Kept on purpose: the theme and the dismissed cookie notice, which belong to
 * the device rather than the account, and the language, which follows the URL.
 */
export function clearSignedInState(
	queryClient: QueryClient,
	store: JotaiStore,
) {
	const session = queryClient.getQueryData(sessionQuery.queryKey);
	queryClient.clear();
	if (session) queryClient.setQueryData(sessionQuery.queryKey, session);

	// In memory only.
	store.set(clearSelectionAtom);
	store.set(clearSearchesAtom);
	store.set(multiselectModeAtom, false);
	store.set(multiselectActionRequestAtom, null);
	store.set(newItemRequestAtom, null);
	store.set(WorkspaceAccessAtom, []);
	store.set(workspacePresenceByIdAtom, new Map());

	// RESET puts each atom back to its default and removes its localStorage key.
	try {
		store.set(SelectedWorkspaceIdAtom, RESET);
		store.set(appViewSelectorAtom, RESET);
		store.set(boardViewModeAtom, RESET);
	} catch {
		// Storage blocked: the atoms above are already back to their defaults.
	}
	clearLastSettingsTab();
}

/**
 * Runs clearSignedInState when this tab sees the user sign out, whichever
 * button they used (or another tab, or an ended session), and when a
 * different account signs in without a reload.
 */
export function useClearSignedInStateOnSignOut() {
	const { isLoaded, userId } = useAuth();
	const queryClient = useQueryClient();
	const store = useStore();
	const lastUserId = useRef<string | null>(null);

	useEffect(() => {
		if (!isLoaded) return;
		const previous = lastUserId.current;
		lastUserId.current = userId ?? null;
		if (previous && previous !== userId) clearSignedInState(queryClient, store);
	}, [isLoaded, userId, queryClient, store]);
}

/** Mount once, inside the query client and Jotai providers. */
export function SignOutCleanup() {
	useClearSignedInStateOnSignOut();
	return null;
}
