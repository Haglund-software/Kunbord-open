import type { QueryClient } from "@tanstack/react-query";
import { mutationOptions, queryOptions } from "@tanstack/react-query";
import { isHTTPError } from "ky";
import {
	getAllUsers,
	getUserInfo,
	getUserPreferences,
	updateUserInfo,
} from "@/api/users";
import type { PutUserInfoRequest } from "@/lib/types/userInfo";
import { queryKeys } from "./keys";
import { MINUTE_MS, WEEK_MS } from "./shared";

export const userInfoQuery = (enabled: boolean, userId?: string) =>
	queryOptions({
		queryKey: queryKeys.userInfo(userId),
		queryFn: () => getUserInfo(userId),
		enabled,
		staleTime: WEEK_MS,
		retry: (failureCount, error) => {
			if (isHTTPError(error) && error.response.status === 404) return false;
			return failureCount < 3;
		},
	});

/**
 * Every account on this Kunbord. Soon stale: sign-ups, and changes to people who share no workspace with the
 * signed-in user, send no realtime event.
 */
export const allUsersQuery = queryOptions({
	queryKey: queryKeys.allUsers,
	queryFn: getAllUsers,
	staleTime: MINUTE_MS,
});

export const updateUserInfoMutation = (queryClient: QueryClient) =>
	mutationOptions({
		mutationFn: (body: PutUserInfoRequest) => updateUserInfo(body),
		onSuccess: async (result) => {
			queryClient.setQueryData(queryKeys.userInfo(), result);
			await queryClient.invalidateQueries({ queryKey: queryKeys.userInfoAll });
			await queryClient.invalidateQueries({
				queryKey: queryKeys.workspaceAccessAll,
			});
		},
	});

export const userPreferencesQuery = (
	userId: string | null | undefined,
	enabled: boolean,
) =>
	queryOptions({
		queryKey: queryKeys.userPreferences(userId),
		queryFn: getUserPreferences,
		enabled: enabled && !!userId,
		staleTime: WEEK_MS,
		retry: 3,
	});
