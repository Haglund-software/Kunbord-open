import { useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { openSettingsMenu } from "@/components/settings/SettingsMenuOverlayViewport";
import { aiErrorToast } from "@/components/ui/common/aiErrorToast";
import { AI_DISABLED_CODE } from "@/lib/aiUsage";
import {
	SelectedWorkspaceIdAtom,
	useSelectedWorkspace,
} from "@/lib/workspace/selectedWorkspace";
import { isWorkspaceAccountOwner } from "@/lib/workspaceAccess";
import { queryKeys } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";

/**
 * Toasts a failed AI request in the new-item dialog, saying why when the quota, a cap, the rate limit or a
 * turned-off workspace refused it. Turned off since the settings loaded, it refetches them, which hides the
 * AI buttons.
 */
export function useItemAiErrorToast(tryAgain: string) {
	const locale = useAtomValue(LocaleAtom);
	const selectedWorkspaceId =
		useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const workspace = useSelectedWorkspace();
	const queryClient = useQueryClient();

	return async (error: Error, fallbackTitle: string) => {
		const code = await aiErrorToast(error, {
			locale,
			fallbackTitle,
			fallbackDescription: tryAgain,
			viewerIsOwner: isWorkspaceAccountOwner(workspace),
			onViewUsage: () => void openSettingsMenu("workspace-ai-usage"),
		});
		if (code === AI_DISABLED_CODE) {
			void queryClient.invalidateQueries({
				queryKey: queryKeys.workspaceSettings(selectedWorkspaceId),
			});
		}
	};
}
