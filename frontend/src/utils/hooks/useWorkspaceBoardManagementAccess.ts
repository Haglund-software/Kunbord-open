import type { Workspace } from "@/lib/types/workspace";
import {
	canManageWorkspaceBoards,
	isSharedWorkspaceReadOnly,
} from "@/lib/workspaceAccess";
import { useWorkspaceUserAccess } from "@/utils/hooks/useWorkspaceUserAccess";

export function useWorkspaceBoardManagementAccess(
	workspace: Workspace | undefined,
) {
	const { permission, isShared, isAccessPending } =
		useWorkspaceUserAccess(workspace);
	const canManage = canManageWorkspaceBoards(isShared, permission);
	const readOnly = isSharedWorkspaceReadOnly(
		isShared,
		isAccessPending,
		canManage,
	);

	return { canManage, readOnly, isAccessPending, permission, isShared };
}
