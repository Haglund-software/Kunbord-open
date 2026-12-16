import { useMutation, useQueryClient } from "@tanstack/react-query";
import { isHTTPError } from "ky";
import { createWorkspaceInvite, deleteWorkspaceInvite } from "@/api";
import { errorToast, successToast } from "@/components/ui/common/toaster";
import type { ISettingsWorkspaceInvites } from "@/i18n/ITranslations";
import type { Locale } from "@/i18n/translations";
import type { WorkspaceInviteCreated } from "@/lib/types/workspaceInvite";
import { WORKSPACE_ACCESS_BACKEND_ERRORS } from "@/lib/workspaceAccessError";
import { queryKeys, requireWorkspaceId } from "@/queries";

function readApiErrorMessage(payload: unknown): string {
	if (
		typeof payload !== "object" ||
		payload === null ||
		!("error" in payload)
	) {
		return "";
	}

	const { error } = payload as { error?: unknown };
	return typeof error === "string" ? error : "";
}

export function useWorkspaceInviteMutations({
	workspaceId,
	toasts,
	locale,
	onCreateSuccess,
}: {
	workspaceId: string | undefined;
	toasts: ISettingsWorkspaceInvites["toasts"];
	locale: Locale;
	onCreateSuccess?: (created: WorkspaceInviteCreated) => void;
}) {
	const queryClient = useQueryClient();

	const invalidateInvitesList = () => {
		void queryClient.invalidateQueries({
			queryKey: queryKeys.workspaceInvites(workspaceId),
		});
	};

	const handleMutationError = async (error: unknown) => {
		if (!isHTTPError(error)) {
			errorToast(toasts.failed, toasts.tryAgain, locale);
			return;
		}

		const status = error.response.status;
		let apiError: string;
		try {
			const data: unknown = await error.response.json();
			apiError = readApiErrorMessage(data);
		} catch {
			apiError = "";
		}

		if (status === 403) {
			errorToast(toasts.cannotManage, undefined, locale);
			return;
		}

		if (
			status === 400 &&
			apiError === WORKSPACE_ACCESS_BACKEND_ERRORS.NOT_SHARED_INVITE
		) {
			errorToast(toasts.notShared, undefined, locale);
			return;
		}

		errorToast(toasts.failed, toasts.tryAgain, locale);
	};

	const createMutation = useMutation({
		mutationKey: ["createWorkspaceInvite", workspaceId],
		mutationFn: async () => {
			const id = requireWorkspaceId(workspaceId);
			return createWorkspaceInvite(id);
		},
		onSuccess: (created) => {
			invalidateInvitesList();
			onCreateSuccess?.(created);
		},
		onError: handleMutationError,
	});

	const deleteMutation = useMutation({
		mutationKey: ["deleteWorkspaceInvite", workspaceId],
		mutationFn: async (inviteId: string) => {
			const id = requireWorkspaceId(workspaceId);
			await deleteWorkspaceInvite(id, inviteId);
		},
		onSuccess: () => {
			invalidateInvitesList();
			successToast(toasts.inviteDeleted);
		},
		onError: handleMutationError,
	});

	return { createMutation, deleteMutation };
}
