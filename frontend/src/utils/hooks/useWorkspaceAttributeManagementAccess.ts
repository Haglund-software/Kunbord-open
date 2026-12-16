import type { Workspace } from "@/lib/types/workspace";
import {
	canManageWorkspaceAttributes,
	isSharedWorkspaceReadOnly,
} from "@/lib/workspaceAccess";
import { useWorkspaceUserAccess } from "@/utils/hooks/useWorkspaceUserAccess";

export function useWorkspaceAttributeManagementAccess(
	workspace: Workspace | undefined,
) {
	const { permission, isShared, isAccessPending } =
		useWorkspaceUserAccess(workspace);
	const canManage = canManageWorkspaceAttributes(isShared, permission);
	const readOnly = isSharedWorkspaceReadOnly(
		isShared,
		isAccessPending,
		canManage,
	);

	return { canManage, readOnly, isAccessPending, permission, isShared };
}
