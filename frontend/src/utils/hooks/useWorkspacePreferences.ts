import type { Mutation } from "@tanstack/react-query";
import {
	useMutation,
	useMutationState,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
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

type PreferencesChange = Partial<WorkspacePreferences>;

function withChanges(
	settings: WorkspaceSettings,
	changes: ReadonlyArray<PreferencesChange>,
): WorkspaceSettings {
	const preferences = { ...settings.preferences };
	for (const change of changes) Object.assign(preferences, change);
	return { ...settings, preferences };
}

/**
 * Preferences of `workspaceId`, or of the selected workspace when it is left
 * out. `data` includes the changes that are still being saved.
 */
export function useWorkspacePreferences(workspaceId?: string) {
	const queryClient = useQueryClient();
	const selectedWorkspaceId =
		useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const targetWorkspaceId = workspaceId ?? selectedWorkspaceId;
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.userPreferences;

	const query = useQuery(workspaceSettingsQuery(targetWorkspaceId, true));

	const mutationKey = ["updateWorkspacePreferences", targetWorkspaceId];
	const mutation = useMutation({
		mutationKey,
		// In order, so quick changes can't overtake each other.
		scope: { id: mutationKey.join() },
		mutationFn: async (preferences: PreferencesChange) => {
			if (!targetWorkspaceId) throw new Error("No workspace selected");
			return updateWorkspacePreferences(preferences, targetWorkspaceId);
		},
		onSuccess: async (result) => {
			// A read that started before the save would put the old ones back.
			await queryClient.cancelQueries({
				queryKey: queryKeys.workspaceSettings(targetWorkspaceId),
			});
			queryClient.setQueryData(
				queryKeys.workspaceSettings(targetWorkspaceId),
				result,
			);
			// One message for a row of quick changes.
			if (queryClient.isMutating({ mutationKey }) > 1) return;
			toaster.create({
				title: t.saved,
				type: "success",
				closable: true,
			});
		},
		onError: () => {
			toaster.create({
				title: t.saveFailed,
				description: t.tryAgain,
				type: "error",
				closable: true,
			});
		},
		retry: 0,
	});

	// Laid over the saved preferences instead of written into the query's data,
	// so a failed change needs no undo and a refetch can't hide one.
	const unsavedChanges = useMutationState<
		PreferencesChange,
		Mutation<WorkspaceSettings, Error, PreferencesChange>
	>({
		filters: { mutationKey, status: "pending" },
		select: ({ state }) => state.variables ?? {},
	});

	return {
		...query,
		data: query.data && withChanges(query.data, unsavedChanges),
		mutation,
	};
}
