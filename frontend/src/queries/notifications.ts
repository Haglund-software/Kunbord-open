import { queryOptions } from "@tanstack/react-query";
import { getNotifications } from "@/api/notifications";
import { queryKeys } from "./keys";

export const notificationsQuery = (userId: string | null | undefined) =>
	queryOptions({
		queryKey: queryKeys.notifications(userId),
		queryFn: getNotifications,
		enabled: !!userId,
		staleTime: 60_000,
		// The hub only reaches connected tabs, so always catch up on focus.
		refetchOnWindowFocus: "always",
		retry: 3,
	});
