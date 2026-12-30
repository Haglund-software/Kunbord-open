import { HubConnectionState } from "@microsoft/signalr";
import { useQueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import type { ReactNode } from "react";
import {
	createContext,
	useContext,
	useEffect,
	useState,
	useSyncExternalStore,
} from "react";
import { useAuth } from "@/lib/auth/session";
import { useSelectedWorkspace } from "@/lib/workspace/selectedWorkspace";
import { isSharedWorkspace } from "@/lib/workspacePublicity";
import { createWorkspaceHubConnection, WorkspaceHub } from "./WorkspaceHub";
import { WorkspaceHubEventRouter } from "./WorkspaceHubEventRouter";
import { workspaceHubUrl } from "./workspaceHubContract";

export type SignalRContextValue = {
	status: HubConnectionState;
	/** The shared workspace the live connection follows, or null. */
	workspaceId: string | null;
	reconnect: () => Promise<void>;
};

export const SignalRContext = createContext<SignalRContextValue | null>(null);

/**
 * Whether changes to this workspace reach this tab as they happen. Never for a
 * private workspace, nor while the connection is down.
 */
export function useIsWorkspaceLive(workspaceId: string | null): boolean {
	const signalR = useContext(SignalRContext);
	return (
		workspaceId !== null &&
		signalR?.workspaceId === workspaceId &&
		signalR.status === HubConnectionState.Connected
	);
}

/** Live updates for the selected workspace while it is shared. */
export function WorkspaceHubProvider({ children }: { children: ReactNode }) {
	const { isSignedIn, userId } = useAuth();
	if (!isSignedIn || !userId) return children;
	// One hub per signed-in user; a different user gets a fresh hub.
	return (
		<SignedInWorkspaceHubProvider key={userId}>
			{children}
		</SignedInWorkspaceHubProvider>
	);
}

function SignedInWorkspaceHubProvider({ children }: { children: ReactNode }) {
	const store = useStore();
	const queryClient = useQueryClient();
	const selectedWorkspace = useSelectedWorkspace();

	const [hub] = useState(
		() =>
			new WorkspaceHub({
				createConnection: () => createWorkspaceHubConnection(workspaceHubUrl()),
				router: new WorkspaceHubEventRouter(queryClient, store),
			}),
	);

	const activeSharedId =
		selectedWorkspace && isSharedWorkspace(selectedWorkspace.publicity)
			? selectedWorkspace.id
			: null;

	useEffect(() => {
		void hub.watch(activeSharedId);
	}, [hub, activeSharedId]);

	useEffect(() => {
		return () => {
			void hub.stop();
		};
	}, [hub]);

	const snapshot = useSyncExternalStore(hub.subscribe, hub.getSnapshot);

	const value: SignalRContextValue = {
		status: snapshot.status,
		workspaceId: snapshot.workspaceId,
		reconnect: () => hub.reconnect(),
	};

	return (
		<SignalRContext.Provider value={value}>{children}</SignalRContext.Provider>
	);
}
