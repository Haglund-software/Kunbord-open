import type { Workspace } from "@/lib/types/workspace";
import { resolveWorkspacePermission } from "@/lib/workspaceAccess";
import { isSharedWorkspace } from "@/lib/workspacePublicity";

export function useWorkspaceUserAccess(workspace: Workspace | undefined) {
	const isShared = workspace != null && isSharedWorkspace(workspace.publicity);
	const permission = resolveWorkspacePermission(workspace);

	return {
		permission,
		isShared,
		isAccessPending: isShared && permission == null,
	};
}
