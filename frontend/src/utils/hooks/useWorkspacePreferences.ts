import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { updateWorkspacePreferences } from "@/api";
import type {
	WorkspacePreferences,
	WorkspaceSettings,
} from "@/lib/types/workspaceSettings";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import {
	queryKeys,
	requireWorkspaceId,
	workspaceSettingsQuery,
} from "@/queries";
import { useSaveSettings } from "./useSaveSettings";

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
	const selectedWorkspaceId =
		useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const targetWorkspaceId = workspaceId ?? selectedWorkspaceId;

	const query = useQuery(workspaceSettingsQuery(targetWorkspaceId, true));
	const { mutation, unsavedChanges } = useSaveSettings<
		WorkspaceSettings,
		PreferencesChange
	>({
		mutationKey: ["updateWorkspacePreferences", targetWorkspaceId],
		queryKey: queryKeys.workspaceSettings(targetWorkspaceId),
		save: async (change) =>
			updateWorkspacePreferences(change, requireWorkspaceId(targetWorkspaceId)),
	});

	return {
		...query,
		data: query.data && withChanges(query.data, unsavedChanges),
		mutation,
	};
}
