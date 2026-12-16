import type { QueryClient } from "@tanstack/react-query";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useStore } from "jotai";
import { atomWithStorage, createJSONStorage } from "jotai/utils";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth/session";
import type { Workspace } from "@/lib/types/workspace";
import { queryKeys, userWorkspacesQuery } from "@/queries";

/**
 * The selected workspace is stored as an id only. The `Workspace` itself is
 * always read from the `userWorkspaces` query, so there is no second copy that
 * can drift from the server and has to be reconciled.
 */

export const SELECTED_ID_KEY = "selected-workspace-id";
/** Older builds stored the whole `Workspace` object under this key. */
const LEGACY_SELECTED_KEY = "selected-workspace";

/** Moves a selection saved by an older build to the id key, once. */
function migrateLegacySelection() {
	try {
		const legacy = localStorage.getItem(LEGACY_SELECTED_KEY);
		if (legacy == null) return;
		localStorage.removeItem(LEGACY_SELECTED_KEY);
		if (localStorage.getItem(SELECTED_ID_KEY) != null) return;
		const parsed: unknown = JSON.parse(legacy);
		const id =
			parsed && typeof parsed === "object" && "id" in parsed ? parsed.id : null;
		if (typeof id === "string" && id) {
			localStorage.setItem(SELECTED_ID_KEY, JSON.stringify(id));
		}
	} catch {
		// Unreadable legacy value: start without a selection.
	}
}

const jsonStorage = createJSONStorage<string | null>();

const selectedIdStorage: typeof jsonStorage = {
	...jsonStorage,
	getItem: (key, initialValue) => {
		if (typeof window !== "undefined") migrateLegacySelection();
		return jsonStorage.getItem(key, initialValue);
	},
};

export const SelectedWorkspaceIdAtom = atomWithStorage<string | null>(
	SELECTED_ID_KEY,
	null,
	selectedIdStorage,
	{ getOnInit: true },
);

function useUserWorkspacesQuery<TData = Array<Workspace>>(
	select?: (list: Array<Workspace>) => TData,
) {
	const { isSignedIn } = useAuth();
	return useQuery({
		...userWorkspacesQuery(isSignedIn === true),
		select,
	});
}

/** The selected workspace as the server last described it, or null. */
export function useSelectedWorkspace(): Workspace | null {
	const selectedId = useAtomValue(SelectedWorkspaceIdAtom);
	const { data } = useUserWorkspacesQuery((list) =>
		selectedId ? (list.find((w) => w.id === selectedId) ?? null) : null,
	);
	return data ?? null;
}

/** A list fetched this recently is trusted without re-checking it. */
const AUTHORITATIVE_LIST_MS = 5_000;

// Per query client, so tests and separate clients do not share state.
const currentSelectedId = new WeakMap<QueryClient, string | null>();
const pendingListRefetch = new WeakMap<QueryClient, Promise<void>>();
const confirmedMissing = new WeakMap<
	QueryClient,
	{ id: string; dataUpdatedAt: number }
>();

/**
 * True when a missing selection can be trusted: the list was just fetched, or a refetch
 * already showed this workspace is gone. The list is cached for a week and other tabs
 * share the persisted selection, so an older list may simply not know about a workspace
 * the user was (re-)invited to in another tab.
 */
function isListAuthoritativeFor(
	queryClient: QueryClient,
	selectedId: string,
): boolean {
	const state = queryClient.getQueryState(queryKeys.userWorkspaces);
	if (!state) return true;
	if (Date.now() - state.dataUpdatedAt <= AUTHORITATIVE_LIST_MS) return true;
	const confirmed = confirmedMissing.get(queryClient);
	return (
		confirmed?.id === selectedId &&
		confirmed.dataUpdatedAt === state.dataUpdatedAt
	);
}

/**
 * Refetches the workspace list once (shared by every caller), then falls back to the first
 * workspace only if the selection is still missing and still the current selection.
 * A failed refetch keeps the selection, so an offline tab does not discard it.
 */
function refetchThenFallBack(
	queryClient: QueryClient,
	selectedId: string,
	setSelectedId: (id: string) => void,
) {
	let pending = pendingListRefetch.get(queryClient);
	if (!pending) {
		pending = queryClient
			.refetchQueries(
				{ queryKey: queryKeys.userWorkspaces },
				{ cancelRefetch: false },
			)
			.finally(() => {
				pendingListRefetch.delete(queryClient);
			});
		pendingListRefetch.set(queryClient, pending);
	}

	void pending.then(() => {
		if (currentSelectedId.get(queryClient) !== selectedId) return;

		const state = queryClient.getQueryState(queryKeys.userWorkspaces);
		const list = queryClient.getQueryData<Array<Workspace>>(
			queryKeys.userWorkspaces,
		);
		if (!state || state.status === "error" || !list || list.length === 0)
			return;

		// Found after all: the changed list re-runs the repair with the workspace present.
		if (list.some((w) => w.id === selectedId)) return;

		confirmedMissing.set(queryClient, {
			id: selectedId,
			dataUpdatedAt: state.dataUpdatedAt,
		});
		setSelectedId(list[0].id);
	});
}

/**
 * Picks a workspace when there is none, and moves off one that no longer exists.
 * It never rewrites a selection that is in the list, whatever its fields or position.
 */
export function repairSelectedWorkspaceId(
	queryClient: QueryClient,
	workspaces: Array<Workspace> | undefined,
	selectedId: string | null,
	setSelectedId: (id: string) => void,
) {
	currentSelectedId.set(queryClient, selectedId);

	if (!Array.isArray(workspaces) || workspaces.length === 0) return;

	if (!selectedId) {
		setSelectedId(workspaces[0].id);
		return;
	}

	if (workspaces.some((w) => w.id === selectedId)) return;

	if (!isListAuthoritativeFor(queryClient, selectedId)) {
		refetchThenFallBack(queryClient, selectedId, setSelectedId);
		return;
	}
	setSelectedId(workspaces[0].id);
}

/** Mount once (in the app layout): the only code that repairs the selected id. */
export function useWorkspaceSelection() {
	const queryClient = useQueryClient();
	const store = useStore();
	const { data: workspaces } = useUserWorkspacesQuery();
	const selectedId = useAtomValue(SelectedWorkspaceIdAtom);

	// biome-ignore lint/correctness/useExhaustiveDependencies: selectedId re-runs the repair when the selection changes; the effect reads the store instead (see below).
	useEffect(() => {
		// Read the store, not the render value: storage may have just loaded a
		// newer id (on mount or from another tab) that this render has not seen.
		repairSelectedWorkspaceId(
			queryClient,
			workspaces,
			store.get(SelectedWorkspaceIdAtom),
			(id) => store.set(SelectedWorkspaceIdAtom, id),
		);
	}, [queryClient, store, workspaces, selectedId]);
}
