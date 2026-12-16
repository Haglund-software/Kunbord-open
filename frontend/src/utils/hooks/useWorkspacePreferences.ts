import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { updateWorkspacePreferences } from "@/api";
import { toaster } from "@/components/ui/common/toaster";
import { translations } from "@/i18n/translations";
import type {
	WorkspacePreferences,
	WorkspaceSettings,
} from "@/lib/types/workspaceSettings";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys, workspaceSettingsQuery } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";

/** Preferences of `workspaceId`, or of the selected workspace when it is left out. */
export function useWorkspacePreferences(workspaceId?: string) {
	const queryClient = useQueryClient();
	const selectedWorkspaceId =
		useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const targetWorkspaceId = workspaceId ?? selectedWorkspaceId;
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.userPreferences;

	const query = useQuery(workspaceSettingsQuery(targetWorkspaceId, true));

	const mutation = useMutation({
		mutationFn: async (preferences: Partial<WorkspacePreferences>) => {
			if (!targetWorkspaceId) throw new Error("No workspace selected");
			return updateWorkspacePreferences(preferences, targetWorkspaceId);
		},
		onMutate: async (preferences) => {
			await queryClient.cancelQueries({
				queryKey: queryKeys.workspaceSettings(targetWorkspaceId),
			});
			const previous = queryClient.getQueryData<WorkspaceSettings>(
				queryKeys.workspaceSettings(targetWorkspaceId),
			);
			if (previous) {
				queryClient.setQueryData<WorkspaceSettings>(
					queryKeys.workspaceSettings(targetWorkspaceId),
					{
						...previous,
						preferences: { ...previous.preferences, ...preferences },
					},
				);
			}
			return { previous };
		},
		onSuccess: (result) => {
			queryClient.setQueryData(
				queryKeys.workspaceSettings(targetWorkspaceId),
				result,
			);
			toaster.create({
				title: t.saved,
				type: "success",
				closable: true,
			});
		},
		onError: (_, __, context) => {
			if (context?.previous !== undefined) {
				queryClient.setQueryData(
					queryKeys.workspaceSettings(targetWorkspaceId),
					context.previous,
				);
			}
			toaster.create({
				title: t.saveFailed,
				description: t.tryAgain,
				type: "error",
				closable: true,
			});
		},
		retry: 0,
	});

	return {
		...query,
		mutation,
	};
}
