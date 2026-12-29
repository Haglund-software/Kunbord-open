import { useAuth } from "@/lib/auth/session";
import type { WorkspaceSettings } from "@/lib/types/workspaceSettings";
import { DEFAULT_WORKSPACE_PREFERENCES } from "@/lib/types/workspaceSettings";

/**
 * Whether the signed-in user may use AI at all: it is on for the whole Kunbord, and they have the permission. False
 * until the session is known. UI guard only; the backend checks every AI call.
 */
export function useCanUseAi(): boolean {
	const { session } = useAuth();
	return session?.aiEnabled === true && session.canUseAi;
}

/** Whether to show AI suggestions in the workspace: the user may use AI, and its owner turned suggestions on there. */
export function useShowAiSuggestions(
	settings: WorkspaceSettings | undefined,
): boolean {
	const canUseAi = useCanUseAi();
	const enabledInWorkspace =
		settings?.preferences.isAiTextSuggestionsEnabled ??
		DEFAULT_WORKSPACE_PREFERENCES.isAiTextSuggestionsEnabled;
	return canUseAi && enabledInWorkspace;
}
