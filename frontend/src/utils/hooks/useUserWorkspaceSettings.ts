import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { updateUserWorkspaceSettings } from "@/api";
import type { UserWorkspaceSettings } from "@/lib/types/userWorkspaceSettings";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import {
	queryKeys,
	requireWorkspaceId,
	userWorkspaceSettingsQuery,
} from "@/queries";
import { useSaveSettings } from "./useSaveSettings";

/**
 * What the selected workspace's boards show the signed-in user. `data` includes
 * the changes that are still being saved.
 */
export function useUserWorkspaceSettings() {
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;

	const query = useQuery(userWorkspaceSettingsQuery(workspaceId, true));
	const { mutation, unsavedChanges } = useSaveSettings<
		UserWorkspaceSettings,
		Partial<UserWorkspaceSettings>
	>({
		mutationKey: ["updateUserWorkspaceSettings", workspaceId],
		queryKey: queryKeys.userWorkspaceSettings(workspaceId),
		save: async (change) =>
			updateUserWorkspaceSettings(change, requireWorkspaceId(workspaceId)),
	});

	const data: UserWorkspaceSettings | undefined =
		query.data && Object.assign({}, query.data, ...unsavedChanges);

	return { ...query, data, mutation };
}
