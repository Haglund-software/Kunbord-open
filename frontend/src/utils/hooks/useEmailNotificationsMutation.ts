import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { updateEmailNotifications } from "@/api/workspaces";
import { errorToast, successToast } from "@/components/ui/common/toaster";
import { translations } from "@/i18n/translations";
import type {
	EmailInterval,
	WorkspaceEmailNotifications,
} from "@/lib/types/workspaceAccess";
import { queryKeys } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";

const mutationKey = ["updateEmailNotifications"] as const;

/**
 * Changes how often the signed-in user is emailed about one workspace. Call it once per workspace shown, so each
 * has its own pending state. Writes only that workspace's row, so saving two at once cannot undo either.
 */
export function useEmailNotificationsMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.userPreferences;
	const queryKey = queryKeys.emailNotifications;

	const writeInterval = (interval: EmailInterval) =>
		queryClient.setQueryData<Array<WorkspaceEmailNotifications>>(
			queryKey,
			(rows) =>
				rows?.map((row) =>
					row.workspaceId === workspaceId ? { ...row, interval } : row,
				),
		);

	return useMutation({
		mutationKey,
		mutationFn: (interval: EmailInterval) =>
			updateEmailNotifications(workspaceId, interval),
		onMutate: async (interval) => {
			await queryClient.cancelQueries({ queryKey });
			const previous = queryClient
				.getQueryData<Array<WorkspaceEmailNotifications>>(queryKey)
				?.find((row) => row.workspaceId === workspaceId)?.interval;
			writeInterval(interval);
			return { previous };
		},
		onSuccess: (result) => {
			writeInterval(result.interval);
			successToast(t.saved);
		},
		onError: (_, __, context) => {
			if (context?.previous !== undefined) writeInterval(context.previous);
			errorToast(t.saveFailed, t.tryAgain, locale);
		},
		onSettled: () => {
			// Only after the last save: an earlier refetch could bring back the old value of one still running.
			if (queryClient.isMutating({ mutationKey }) > 1) return;
			void queryClient.invalidateQueries({ queryKey });
		},
		retry: 0,
	});
}
