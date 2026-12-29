import type { QueryClient } from "@tanstack/react-query";
import type { createStore } from "jotai";
import {
	invalidateAllBoardItems,
	invalidateBoardItems,
	invalidateBoardNames,
	invalidateBoardRelatedData,
	invalidateItemCounts,
	invalidateUserWorkspaces,
	invalidateWorkspaceAccess,
	queryKeys,
} from "@/queries";
import {
	applyWorkspacePresence,
	workspacePresenceByIdAtom,
} from "@/utils/jotai/WorkspacePresenceCount";

type Store = ReturnType<typeof createStore>;

/**
 * Every server → client hub event lives here.
 * A row either invalidates TanStack Query or is marked `cache: "none"`.
 * `WorkspaceHub` subscribes to these keys and hands each event to
 * `WorkspaceHubEventRouter`, so a new event with neither fails to compile and
 * is not received.
 */

type InvalidateHandler<TArgs extends ReadonlyArray<unknown>> = (
	queryClient: QueryClient,
	...args: TArgs
) => void;

type UiHandler<TArgs extends ReadonlyArray<unknown>> = (
	store: Store,
	...args: TArgs
) => void;

type InvalidateEvent<TArgs extends ReadonlyArray<unknown>> = {
	invalidate: InvalidateHandler<TArgs>;
};

type UiEvent<TArgs extends ReadonlyArray<unknown>> = {
	cache: "none";
	onUi?: UiHandler<TArgs>;
};

// The row check accepts any argument tuple; the object type itself stays
// narrow, so event payloads are still inferred.
type RegistryRow =
	| {
			invalidate: (queryClient: QueryClient, ...args: never) => void;
	  }
	| {
			cache: "none";
			onUi?: (store: Store, ...args: never) => void;
	  };

function invalidate<TArgs extends ReadonlyArray<unknown>>(
	handler: InvalidateHandler<TArgs>,
): InvalidateEvent<TArgs> {
	return { invalidate: handler };
}

function uiOnly<TArgs extends ReadonlyArray<unknown>>(): UiEvent<TArgs>;
function uiOnly<TArgs extends ReadonlyArray<unknown>>(
	onUi: UiHandler<TArgs>,
): UiEvent<TArgs>;
function uiOnly<TArgs extends ReadonlyArray<unknown>>(
	onUi?: UiHandler<TArgs>,
): UiEvent<TArgs> {
	return { cache: "none", onUi };
}

/** Refetches the activity log only while it is displayed. Every change that writes a log row also
 * sends one of the events below, so the log needs no event of its own. */
export function invalidateWorkspaceLogs(
	queryClient: QueryClient,
	workspaceId: string,
) {
	void queryClient.invalidateQueries({
		queryKey: queryKeys.workspaceLogs(workspaceId),
	});
}

/**
 * The AI usage page, what the signed-in user has left to use here, and the owner's account-wide totals. Only
 * queries on screen refetch.
 */
function invalidateWorkspaceAiUsage(
	queryClient: QueryClient,
	workspaceId: string,
) {
	void queryClient.invalidateQueries({
		queryKey: queryKeys.workspaceAiUsage(workspaceId),
	});
	void queryClient.invalidateQueries({
		queryKey: queryKeys.aiAllowance(workspaceId),
	});
	void queryClient.invalidateQueries({
		queryKey: queryKeys.aiUsage,
		exact: true,
	});
}

function defineRegistry<T extends Record<string, RegistryRow>>(registry: T): T {
	return registry;
}

function readPresenceCount(value: number | string): number {
	if (typeof value === "number") return Number.isFinite(value) ? value : 0;
	const parsed = Number.parseInt(value, 10);
	return Number.isNaN(parsed) ? 0 : parsed;
}

export const workspaceHubRegistry = defineRegistry({
	/** The boards themselves, the categories or the archive changed. `BoardChanges` covers the items. */
	WorkspaceChange: invalidate((queryClient, workspaceId: string) => {
		invalidateBoardNames(queryClient, workspaceId);
		invalidateBoardRelatedData(queryClient, workspaceId);
		invalidateWorkspaceLogs(queryClient, workspaceId);
	}),
	/** The items on these boards changed, and with them the item counts of the boards and categories. */
	BoardChanges: invalidate(
		(queryClient, workspaceId: string, boardIds: ReadonlyArray<string>) => {
			invalidateBoardItems(queryClient, workspaceId, boardIds);
			invalidateItemCounts(queryClient, workspaceId);
			invalidateWorkspaceLogs(queryClient, workspaceId);
		},
	),
	WorkspaceUpdated: invalidate((queryClient, workspaceId: string) => {
		invalidateUserWorkspaces(queryClient);
		invalidateWorkspaceLogs(queryClient, workspaceId);
	}),
	UserUpdatedWorkspaceAccess: invalidate((queryClient, workspaceId: string) => {
		invalidateWorkspaceAccess(queryClient, workspaceId);
		invalidateWorkspaceLogs(queryClient, workspaceId);
	}),
	WorkspaceInviteChanged: invalidate((queryClient, workspaceId: string) => {
		void queryClient.invalidateQueries({
			queryKey: queryKeys.workspaceInvites(workspaceId),
		});
		invalidateWorkspaceLogs(queryClient, workspaceId);
	}),
	WorkspaceSettingsChanged: invalidate((queryClient, workspaceId: string) => {
		void queryClient.invalidateQueries({
			queryKey: queryKeys.workspaceSettings(workspaceId),
		});
		invalidateWorkspaceLogs(queryClient, workspaceId);
	}),
	/** Someone used AI here, or a member's AI limit changed. */
	WorkspaceAiUsageChanged: invalidate((queryClient, workspaceId: string) => {
		invalidateWorkspaceAiUsage(queryClient, workspaceId);
	}),
	UserProfileChanged: invalidate((queryClient, userId: string) => {
		void userId;
		void queryClient.invalidateQueries({ queryKey: queryKeys.userInfoAll });
		void queryClient.invalidateQueries({
			queryKey: queryKeys.workspaceAccessAll,
		});
	}),
	/** Sent to the user's own connections when their inbox changed. */
	NotificationsChanged: invalidate((queryClient) => {
		void queryClient.invalidateQueries({
			queryKey: queryKeys.notificationsAll,
		});
	}),
	UserJoinedWorkspace: uiOnly<[workspaceId: string, message: string]>(),
	WorkspacePresence: uiOnly(
		(store, workspaceId: string, connectedUserCount: number | string) => {
			const count = readPresenceCount(connectedUserCount);
			store.set(workspacePresenceByIdAtom, (prev) =>
				applyWorkspacePresence(prev, workspaceId, count),
			);
		},
	),
});

/**
 * Hub events sent while the connection was down are lost, so after a reconnect
 * invalidate everything the registry above can invalidate for this workspace.
 */
export function resyncWorkspaceQueries(
	queryClient: QueryClient,
	workspaceId: string,
) {
	invalidateBoardNames(queryClient, workspaceId);
	invalidateAllBoardItems(queryClient, workspaceId);
	invalidateBoardRelatedData(queryClient, workspaceId);
	invalidateWorkspaceAccess(queryClient, workspaceId);
	void queryClient.invalidateQueries({
		queryKey: queryKeys.workspaceInvites(workspaceId),
	});
	void queryClient.invalidateQueries({
		queryKey: queryKeys.workspaceSettings(workspaceId),
	});
	invalidateWorkspaceAiUsage(queryClient, workspaceId);
	void queryClient.invalidateQueries({ queryKey: queryKeys.userInfoAll });
	void queryClient.invalidateQueries({ queryKey: queryKeys.notificationsAll });
	invalidateWorkspaceLogs(queryClient, workspaceId);
}

type EventArgs<T> =
	T extends InvalidateEvent<infer TArgs>
		? TArgs
		: T extends UiEvent<infer TArgs>
			? TArgs
			: never;

export type WorkspaceHubEvents = {
	[TEvent in keyof typeof workspaceHubRegistry]: EventArgs<
		(typeof workspaceHubRegistry)[TEvent]
	>;
};

export type HubEventName = keyof WorkspaceHubEvents;

export function applyWorkspaceHubEvent<TEvent extends HubEventName>(
	queryClient: QueryClient,
	store: Store,
	event: TEvent,
	args: WorkspaceHubEvents[TEvent],
) {
	const row = workspaceHubRegistry[event];
	const eventArgs = args as ReadonlyArray<unknown>;
	if ("invalidate" in row) {
		const invalidateRow = row.invalidate as (
			queryClient: QueryClient,
			...eventArgs: ReadonlyArray<unknown>
		) => void;
		invalidateRow(queryClient, ...eventArgs);
		return;
	}
	if (!row.onUi) return;
	const onUi = row.onUi as (
		store: Store,
		...eventArgs: ReadonlyArray<unknown>
	) => void;
	onUi(store, ...eventArgs);
}
