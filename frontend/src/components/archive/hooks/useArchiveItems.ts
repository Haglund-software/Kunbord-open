import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useAuth } from "@/lib/auth/session";
import {
	SelectedWorkspaceIdAtom,
	useSelectedWorkspace,
} from "@/lib/workspace/selectedWorkspace";
import { archivedItemsQuery, workspaceSettingsQuery } from "@/queries";

/**
 * Archived items for the selected workspace. The query is keyed by workspace
 * and keeps no placeholder data, so items from the previous workspace never
 * show while the next one loads.
 */
export function useArchiveItems() {
	const { isSignedIn } = useAuth();
	// Queries are keyed by the stored id, not `workspace?.id`: the id is there
	// at once, while `workspace` is null until the workspace list has loaded
	// (or while a stale cached list is refetched). `workspace` is for display.
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom);
	const workspace = useSelectedWorkspace();
	const signedIn = isSignedIn === true;

	const settingsQuery = useQuery(
		workspaceSettingsQuery(workspaceId ?? undefined, signedIn),
	);
	const onboarded = settingsQuery.data?.completedOnboarding === true;

	const itemsQuery = useQuery(
		archivedItemsQuery(workspaceId, signedIn && onboarded),
	);

	const isError = settingsQuery.isError || itemsQuery.isError;

	return {
		workspace,
		items: itemsQuery.data ?? [],
		needsOnboarding: settingsQuery.data?.completedOnboarding === false,
		isLoading: !isError && itemsQuery.data === undefined,
		isError,
		retry: () => {
			void settingsQuery.refetch();
			void itemsQuery.refetch();
		},
	};
}
