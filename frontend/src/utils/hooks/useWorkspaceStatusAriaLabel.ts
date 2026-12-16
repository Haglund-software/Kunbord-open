import { useAtomValue } from "jotai";
import type { Workspace } from "@/lib/types/workspace";
import { getWorkspaceStatusAriaLabel } from "@/lib/workspaceStatusLabel";
import { useWorkspaceUserAccess } from "@/utils/hooks/useWorkspaceUserAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";

export function useWorkspaceStatusAriaLabel(
	workspace: Workspace | undefined,
	options?: { namePrefix?: string },
) {
	const locale = useAtomValue(LocaleAtom);
	const { permission } = useWorkspaceUserAccess(workspace);

	if (!workspace) return options?.namePrefix ?? "";

	return getWorkspaceStatusAriaLabel(workspace, locale, {
		...options,
		permission,
	});
}
