import {
	useInfiniteQuery,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";
import { getWorkspaceLogs, updateLogRetention } from "@/api";
import type {
	LogRetentionDays,
	WorkspaceSettings,
} from "@/lib/types/workspaceSettings";
import { queryKeys } from "@/queries";

/** Pages of the activity log, newest first. Nothing is fetched while logging is off. */
export function useWorkspaceLogs(
	workspaceId: string | undefined,
	enabled: boolean,
) {
	return useInfiniteQuery({
		queryKey: queryKeys.workspaceLogs(workspaceId),
		queryFn: async ({ pageParam }) => {
			// `enabled` keeps this from running without a workspace.
			if (!workspaceId) throw new Error("No workspace selected");
			return getWorkspaceLogs(workspaceId, pageParam);
		},
		initialPageParam: undefined as string | undefined,
		getNextPageParam: (page) => page.nextCursor ?? undefined,
		enabled: enabled && !!workspaceId,
	});
}

export function useLogRetentionMutation(
	workspaceId: string | undefined,
	callbacks: { onSuccess: () => void; onError: () => void },
) {
	const queryClient = useQueryClient();
	const settingsKey = queryKeys.workspaceSettings(workspaceId ?? "");

	return useMutation({
		mutationFn: async (logRetentionDays: LogRetentionDays) => {
			if (!workspaceId) throw new Error("No workspace selected");
			return updateLogRetention(logRetentionDays, workspaceId);
		},
		onMutate: async (logRetentionDays) => {
			await queryClient.cancelQueries({ queryKey: settingsKey });
			const previous = queryClient.getQueryData<WorkspaceSettings>(settingsKey);
			if (previous) {
				queryClient.setQueryData<WorkspaceSettings>(settingsKey, {
					...previous,
					logRetentionDays,
				});
			}
			return { previous };
		},
		onSuccess: (result) => {
			queryClient.setQueryData(settingsKey, result);
			void queryClient.invalidateQueries({
				queryKey: queryKeys.workspaceLogs(workspaceId),
			});
			callbacks.onSuccess();
		},
		onError: (_, __, context) => {
			if (context?.previous !== undefined) {
				queryClient.setQueryData(settingsKey, context.previous);
			}
			callbacks.onError();
		},
		retry: 0,
	});
}
