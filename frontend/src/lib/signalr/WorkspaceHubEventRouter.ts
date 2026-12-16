import type { QueryClient } from "@tanstack/react-query";
import type { createStore } from "jotai";
import { workspacePresenceByIdAtom } from "@/utils/jotai/WorkspacePresenceCount";
import type { HubEventName, WorkspaceHubEvents } from "./workspaceHubEvents";
import {
	applyWorkspaceHubEvent,
	resyncWorkspaceQueries,
} from "./workspaceHubEvents";

type Store = ReturnType<typeof createStore>;

/** Where `WorkspaceHub` sends what it hears. Tests pass a fake. */
export interface IWorkspaceHubEventRouter {
	/** A server → client event for the joined workspace. */
	handle: <TEvent extends HubEventName>(
		event: TEvent,
		args: WorkspaceHubEvents[TEvent],
	) => void;
	/** Events sent while the connection was down were lost; refetch what they cover. */
	resync: (workspaceId: string) => void;
	/** Presence counts are only valid while joined to a group. */
	clearPresence: () => void;
}

/** Maps hub events onto TanStack Query invalidation and jotai presence state. */
export class WorkspaceHubEventRouter implements IWorkspaceHubEventRouter {
	constructor(
		private readonly queryClient: QueryClient,
		private readonly store: Store,
	) {}

	handle<TEvent extends HubEventName>(
		event: TEvent,
		args: WorkspaceHubEvents[TEvent],
	) {
		applyWorkspaceHubEvent(this.queryClient, this.store, event, args);
	}

	resync(workspaceId: string) {
		resyncWorkspaceQueries(this.queryClient, workspaceId);
	}

	clearPresence() {
		if (this.store.get(workspacePresenceByIdAtom).size === 0) return;
		this.store.set(workspacePresenceByIdAtom, new Map());
	}
}
