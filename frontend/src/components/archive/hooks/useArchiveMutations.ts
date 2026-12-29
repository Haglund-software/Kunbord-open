import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { isHTTPError } from "ky";
import { deleteArchivedItems, restoreArchivedItems } from "@/api";
import { errorToast, successToast } from "@/components/ui/common/toaster";
import { translations } from "@/i18n/translations";
import { invalidateArchivedItems, invalidateBoardContents } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";

/** Restore and permanent delete for archived items, with toasts for every outcome. */
export function useArchiveMutations(
	workspaceId: string,
	onSettled: () => void,
) {
	const queryClient = useQueryClient();
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].archive;

	/** Maps an HTTP status to a message; a 404 also refreshes the stale list. */
	const reportError = (
		error: unknown,
		messages: Partial<Record<number, string>> & { fallback: string },
	) => {
		const status = isHTTPError(error) ? error.response.status : null;
		if (status === 404) invalidateArchivedItems(queryClient, workspaceId);
		errorToast(
			(status != null ? messages[status] : undefined) ?? messages.fallback,
			undefined,
			locale,
		);
	};

	const restore = useMutation({
		mutationFn: async ({
			boardId,
			itemIds,
		}: {
			boardId: string;
			itemIds: Array<string>;
		}) => {
			await restoreArchivedItems(workspaceId, boardId, itemIds);
		},
		onSuccess: (_, { boardId, itemIds }) => {
			// Also refreshes the archive list.
			invalidateBoardContents(queryClient, workspaceId, boardId);
			successToast(t.restoredToast(itemIds.length));
			onSettled();
		},
		onError: (error) =>
			reportError(error, {
				400: t.restoreValidationFailed,
				403: t.restoreForbidden,
				404: t.restoreNotFound,
				409: t.restoreConflict,
				fallback: t.restoreFailed,
			}),
	});

	const remove = useMutation({
		mutationFn: async (itemIds: Array<string>) => {
			await deleteArchivedItems(workspaceId, itemIds);
		},
		onSuccess: (_, itemIds) => {
			invalidateArchivedItems(queryClient, workspaceId);
			successToast(t.deletedToast(itemIds.length));
			onSettled();
		},
		onError: (error) =>
			reportError(error, {
				400: t.deleteValidationFailed,
				403: t.deleteForbidden,
				404: t.deleteNotFound,
				fallback: t.deleteFailed,
			}),
	});

	return { restore, remove };
}
