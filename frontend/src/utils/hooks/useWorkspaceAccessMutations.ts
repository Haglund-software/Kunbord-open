import type { QueryClient } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import {
	deleteWorkspaceAccess,
	leaveWorkspace,
	updateWorkspaceAccess,
} from "@/api";
import { errorToast, successToast } from "@/components/ui/common/toaster";
import type { ISettingsWorkspaceAccess } from "@/i18n/ITranslations";
import type { Locale } from "@/i18n/translations";
import { translations } from "@/i18n/translations";
import type {
	WorkspaceAccess,
	WorkspacePermission,
} from "@/lib/types/workspaceAccess";
import { getWorkspaceAccessErrorToast } from "@/lib/workspaceAccessError";
import {
	invalidateUserWorkspaces,
	queryKeys,
	requireWorkspaceId,
} from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";

function invalidateAccessList(
	queryClient: QueryClient,
	workspaceId: string | undefined,
) {
	void queryClient.invalidateQueries({
		queryKey: queryKeys.workspaceAccess(workspaceId),
	});
	// Invites name their creator only while they are a member, and removing
	// someone revokes their open links.
	void queryClient.invalidateQueries({
		queryKey: queryKeys.workspaceInvites(workspaceId),
	});
	invalidateUserWorkspaces(queryClient);
}

async function showAccessError(
	error: unknown,
	toasts: ISettingsWorkspaceAccess["toasts"],
	locale: Locale,
) {
	const toast = await getWorkspaceAccessErrorToast(error, toasts);
	errorToast(toast.title, toast.description, locale);
}

/**
 * Changes what one collaborator may do. Call it once per collaborator shown, so each has its own pending state. The
 * server tells everyone who has the workspace open over SignalR (`UserUpdatedWorkspaceAccess`).
 */
export function useCollaboratorPermissionMutation({
	workspaceId,
	userId,
}: Pick<WorkspaceAccess, "workspaceId" | "userId">) {
	const queryClient = useQueryClient();
	const locale = useAtomValue(LocaleAtom);
	const { toasts } = translations[locale].settings.workspaceAccess;
	const queryKey = queryKeys.workspaceAccess(workspaceId);

	return useMutation({
		mutationKey: ["updateWorkspaceAccess", workspaceId],
		mutationFn: (permission: WorkspacePermission) =>
			updateWorkspaceAccess(workspaceId, userId, permission),
		onSuccess: async (saved) => {
			// A list requested before the save would put the old permission back.
			await queryClient.cancelQueries({ queryKey });
			queryClient.setQueryData<Array<WorkspaceAccess>>(queryKey, (rows) =>
				rows?.map((row) =>
					row.userId === userId
						? { ...row, permission: saved.permission }
						: row,
				),
			);
			successToast(toasts.updated);
		},
		onError: (error) => showAccessError(error, toasts, locale),
		// After a refusal too: someone else may just have changed it.
		onSettled: () => invalidateAccessList(queryClient, workspaceId),
	});
}

export function useWorkspaceAccessMutations({
	workspaceId,
	toasts,
	locale,
}: {
	workspaceId: string | undefined;
	toasts: ISettingsWorkspaceAccess["toasts"];
	locale: Locale;
}) {
	const queryClient = useQueryClient();

	const handleMutationError = (error: unknown) =>
		showAccessError(error, toasts, locale);

	const removeMutation = useMutation({
		mutationKey: ["deleteWorkspaceAccess", workspaceId],
		mutationFn: async (userId: string) => {
			const id = requireWorkspaceId(workspaceId);
			await deleteWorkspaceAccess(id, userId);
		},
		onSuccess: () => {
			invalidateAccessList(queryClient, workspaceId);
			successToast(toasts.removed);
		},
		onError: handleMutationError,
	});

	const leaveMutation = useMutation({
		mutationKey: ["leaveWorkspace", workspaceId],
		mutationFn: async () => {
			const id = requireWorkspaceId(workspaceId);
			await leaveWorkspace(id);
		},
		onSuccess: async () => {
			// The refreshed list drops this workspace, so the selection moves off
			// it. Its access list is left alone: refetching it would only 404.
			await queryClient.invalidateQueries({
				queryKey: queryKeys.userWorkspaces,
			});
			successToast(toasts.left);
		},
		onError: handleMutationError,
	});

	return { removeMutation, leaveMutation };
}
