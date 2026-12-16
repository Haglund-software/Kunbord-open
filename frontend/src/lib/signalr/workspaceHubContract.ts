import type { HubConnection } from "@microsoft/signalr";
import { API_URL } from "@/config/api";

export type { HubEventName, WorkspaceHubEvents } from "./workspaceHubEvents";

/**
 * Wire contract between the client and `/hubs/workspace`.
 * Server → client events are listed in `workspaceHubEvents`.
 */

/** Client → server hub methods (connection lifecycle: join/leave workspace group). */
export interface WorkspaceHubMethods {
	AddToGroup: (workspaceId: string) => void;
	LeaveWorkspace: (workspaceId: string) => void;
}

export function workspaceHubUrl() {
	const base = API_URL.replace(/\/$/, "");
	return `${base}/hubs/workspace`;
}

export type HubInvokeResult = { ok: boolean };

/** Like `hub.invoke`, but typed and reports failure instead of throwing. */
export async function tryInvokeHubMethod<
	TMethod extends keyof WorkspaceHubMethods,
>(
	hub: Pick<HubConnection, "invoke">,
	method: TMethod,
	...args: Parameters<WorkspaceHubMethods[TMethod]>
): Promise<HubInvokeResult> {
	try {
		await hub.invoke(method, ...args);
		return { ok: true };
	} catch {
		return { ok: false };
	}
}

/**
 * API requests carry the live hub connection id so the server can skip echoing
 * a change back to the tab that made it. Only `WorkspaceHub` writes it.
 */
export const signalRConnectionIdHeader = "X-Kunbord-SignalR-ConnectionId";

let connectionId: string | null = null;

export function setSignalRConnectionId(id: string | null) {
	connectionId = id;
}

export function getSignalRConnectionId(): string | null {
	return connectionId;
}
