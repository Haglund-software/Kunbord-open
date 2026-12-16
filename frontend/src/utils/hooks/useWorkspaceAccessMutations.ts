import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
	deleteWorkspaceAccess,
	leaveWorkspace,
	updateWorkspaceAccess,
} from "@/api";
import { errorToast, successToast } from "@/components/ui/common/toaster";
import type { ISettingsWorkspaceAccess } from "@/i18n/ITranslations";
import type { Locale } from "@/i18n/translations";
import type { WorkspacePermission } from "@/lib/types/workspaceAccess";
import { getWorkspaceAccessErrorToast } from "@/lib/workspaceAccessError";
import {
	invalidateUserWorkspaces,
	queryKeys,
	requireWorkspaceId,
} from "@/queries";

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

	const invalidateAccessList = () => {
		void queryClient.invalidateQueries({
			queryKey: queryKeys.workspaceAccess(workspaceId),
		});
		// Invites name their creator only while they are a member, and removing
		// someone revokes their open links.
		void queryClient.invalidateQueries({
			queryKey: queryKeys.workspaceInvites(workspaceId),
		});
		invalidateUserWorkspaces(queryClient);
	};

	const handleMutationError = async (error: unknown) => {
		const toast = await getWorkspaceAccessErrorToast(error, toasts);
		errorToast(toast.title, toast.description, locale);
	};

	const removeMutation = useMutation({
		mutationKey: ["deleteWorkspaceAccess", workspaceId],
		mutationFn: async (userId: string) => {
			const id = requireWorkspaceId(workspaceId);
			await deleteWorkspaceAccess(id, userId);
		},
		onSuccess: () => {
			invalidateAccessList();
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

	const updateMutation = useMutation({
		mutationKey: ["updateWorkspaceAccess", workspaceId],
		mutationFn: async ({
			userId,
			permission,
		}: {
			userId: string;
			permission: WorkspacePermission;
		}) => {
			const id = requireWorkspaceId(workspaceId);
			return updateWorkspaceAccess(id, userId, permission);
		},
		onSuccess: () => {
			invalidateAccessList();
			successToast(toasts.updated);
		},
		onError: handleMutationError,
	});

	return { removeMutation, leaveMutation, updateMutation };
}
