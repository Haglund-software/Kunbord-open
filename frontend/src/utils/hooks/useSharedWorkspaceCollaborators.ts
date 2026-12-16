import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth/session";
import { useSelectedWorkspace } from "@/lib/workspace/selectedWorkspace";
import { compareWorkspaceAccessByPermission } from "@/lib/workspaceAccess";
import { isSharedWorkspace } from "@/lib/workspacePublicity";
import { workspaceAccessQuery } from "@/queries";

/** Collaborators for the selected workspace. Disabled unless it is shared. */
export function useSharedWorkspaceCollaborators() {
	const { isSignedIn } = useAuth();
	const workspace = useSelectedWorkspace();
	const isShared = workspace != null && isSharedWorkspace(workspace.publicity);

	const query = useQuery(
		workspaceAccessQuery(workspace?.id, isSignedIn === true && isShared),
	);

	const collaborators = [...(query.data ?? [])].sort(
		compareWorkspaceAccessByPermission,
	);

	return {
		isShared,
		collaborators,
		isPending: isShared && query.isLoading,
	};
}
