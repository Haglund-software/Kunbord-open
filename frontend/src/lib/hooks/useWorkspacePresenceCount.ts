import { useAtomValue } from "jotai";
import { workspacePresenceByIdAtom } from "@/utils/jotai/WorkspacePresenceCount";

/** Latest distinct user count for this workspace, or null until the first presence event. */
export function useWorkspacePresenceCount(workspaceId: string | null) {
	const byWorkspaceId = useAtomValue(workspacePresenceByIdAtom);
	if (!workspaceId) return null;
	return byWorkspaceId.get(workspaceId) ?? null;
}
