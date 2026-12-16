import { useSelectedWorkspace } from "@/lib/workspace/selectedWorkspace";
import {
	canDeleteItems,
	canEditItems,
	canPurgeArchivedItems,
} from "@/lib/workspaceAccess";
import { useWorkspaceUserAccess } from "@/utils/hooks/useWorkspaceUserAccess";

export function useWorkspaceItemAccess() {
	const workspace = useSelectedWorkspace();
	const { permission, isShared } = useWorkspaceUserAccess(
		workspace ?? undefined,
	);

	if (!workspace) {
		return {
			canEditItems: false,
			canDeleteItems: false,
			canPurgeArchivedItems: false,
		};
	}

	return {
		canEditItems: canEditItems(isShared, permission),
		canDeleteItems: canDeleteItems(isShared, permission),
		canPurgeArchivedItems: canPurgeArchivedItems(isShared, permission),
	};
}
