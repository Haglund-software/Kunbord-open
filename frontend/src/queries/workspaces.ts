import type { QueryClient } from "@tanstack/react-query";
import { mutationOptions, queryOptions } from "@tanstack/react-query";
import { getWorkspaceInvites, joinWorkspaceInvite } from "@/api/invites";
import {
	getUserWorkspaceSettings,
	getWorkspaceSettings,
} from "@/api/workspaceSettings";
import {
	getEmailNotifications,
	getUserWorkspaces,
	getWorkspaceAccessList,
	getWorkspaceItemCounts,
} from "@/api/workspaces";
import type { Workspace } from "@/lib/types/workspace";
import type { JoinWorkspaceInviteRequest } from "@/lib/types/workspaceInvite";
import { queryKeys } from "./keys";
import { ACCESS_LIST_STALE_MS, requireWorkspaceId, WEEK_MS } from "./shared";

export const userWorkspacesQuery = (enabled: boolean) =>
	queryOptions({
		queryKey: queryKeys.userWorkspaces,
		queryFn: getUserWorkspaces,
		enabled,
		staleTime: WEEK_MS,
		refetchOnWindowFocus: true,
		retry: 3,
	});

/**
 * Always stale, so opening the workspace settings counts again: only changes in the selected workspace are
 * announced while it is open.
 */
export const workspaceItemCountsQuery = () =>
	queryOptions({
		queryKey: queryKeys.workspaceItemCounts,
		queryFn: getWorkspaceItemCounts,
	});

export const workspaceSettingsQuery = (
	workspaceId: string | undefined,
	enabled: boolean,
) =>
	queryOptions({
		queryKey: queryKeys.workspaceSettings(workspaceId),
		queryFn: () => getWorkspaceSettings(requireWorkspaceId(workspaceId)),
		enabled: enabled && !!workspaceId,
		staleTime: WEEK_MS,
		retry: 3,
	});

/**
 * What the workspace's boards show the signed-in user. The board waits for it,
 * and then shows the defaults if it failed, so it gives up sooner than others.
 */
export const userWorkspaceSettingsQuery = (
	workspaceId: string | undefined,
	enabled: boolean,
) =>
	queryOptions({
		queryKey: queryKeys.userWorkspaceSettings(workspaceId),
		queryFn: () => getUserWorkspaceSettings(requireWorkspaceId(workspaceId)),
		enabled: enabled && !!workspaceId,
		staleTime: WEEK_MS,
		retry: 1,
	});

export const workspaceAccessQuery = (
	workspaceId: string | undefined,
	enabled: boolean,
) =>
	queryOptions({
		queryKey: queryKeys.workspaceAccess(workspaceId),
		queryFn: () => getWorkspaceAccessList(requireWorkspaceId(workspaceId)),
		enabled: enabled && !!workspaceId,
		staleTime: ACCESS_LIST_STALE_MS,
		retry: 3,
	});

export const workspaceInvitesQuery = (
	workspaceId: string | undefined,
	enabled: boolean,
) =>
	queryOptions({
		queryKey: queryKeys.workspaceInvites(workspaceId),
		queryFn: () => getWorkspaceInvites(requireWorkspaceId(workspaceId)),
		enabled: enabled && !!workspaceId,
		staleTime: ACCESS_LIST_STALE_MS,
		retry: 3,
	});

/**
 * Always stale, so opening the settings lists workspaces that were just shared, joined or renamed: those changes
 * only refresh the workspace list.
 */
export const emailNotificationsQuery = (enabled: boolean) =>
	queryOptions({
		queryKey: queryKeys.emailNotifications,
		queryFn: getEmailNotifications,
		enabled,
	});

export const joinWorkspaceInviteMutation = () =>
	mutationOptions({
		mutationKey: ["joinWorkspaceInvite"],
		mutationFn: (request: JoinWorkspaceInviteRequest) =>
			joinWorkspaceInvite(request),
	});

export function invalidateUserWorkspaces(queryClient: QueryClient) {
	void queryClient.invalidateQueries({ queryKey: queryKeys.userWorkspaces });
}

export function invalidateWorkspaceAccess(
	queryClient: QueryClient,
	workspaceId: string,
) {
	void queryClient.invalidateQueries({
		queryKey: queryKeys.workspaceAccess(workspaceId),
	});
	invalidateUserWorkspaces(queryClient);
}

/** Give only the fields that were saved: the rest of a late answer can be older than what is in the cache. */
export function mergeWorkspaceInCache(
	queryClient: QueryClient,
	workspaceId: string,
	patch: Partial<Workspace>,
) {
	queryClient.setQueryData(
		queryKeys.userWorkspaces,
		(old: Array<Workspace> = []) =>
			old.map((w) =>
				w.id === workspaceId
					? { ...w, ...patch, access: patch.access ?? w.access }
					: w,
			),
	);
}
