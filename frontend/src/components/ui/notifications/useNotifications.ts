import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	hideNotification,
	markAllNotificationsRead,
	markNotificationRead,
} from "@/api";
import { useAuth } from "@/lib/auth/session";
import type { NotificationList } from "@/lib/types/notification";
import { notificationsQuery, queryKeys } from "@/queries";

export function useNotifications() {
	const { userId } = useAuth();
	return useQuery(notificationsQuery(userId));
}

const notificationMutationKey = ["notifications", "mutation"] as const;

type NotificationChange =
	| { type: "read"; id: string }
	| { type: "hide"; id: string }
	| { type: "readAll" };

function applyChange(
	list: NotificationList,
	change: NotificationChange,
): NotificationList {
	if (change.type === "readAll") {
		return {
			unreadCount: 0,
			items: list.items.map((n) => ({ ...n, isRead: true })),
		};
	}

	const target = list.items.find((n) => n.id === change.id);
	if (!target) return list;
	const unreadCount = target.isRead ? list.unreadCount : list.unreadCount - 1;

	if (change.type === "hide") {
		return {
			unreadCount,
			items: list.items.filter((n) => n.id !== change.id),
		};
	}
	return {
		unreadCount,
		items: list.items.map((n) =>
			n.id === change.id ? { ...n, isRead: true } : n,
		),
	};
}

/**
 * Read, hide and read-all, applied to the cached list right away. The server
 * tells the user's other tabs; this tab refetches once the request settles.
 */
export function useNotificationMutation() {
	const { userId } = useAuth();
	const queryClient = useQueryClient();
	const queryKey = queryKeys.notifications(userId);

	return useMutation({
		mutationKey: notificationMutationKey,
		mutationFn: async (change: NotificationChange) => {
			if (change.type === "readAll") return markAllNotificationsRead();
			if (change.type === "hide") return hideNotification(change.id);
			return markNotificationRead(change.id);
		},
		onMutate: async (change) => {
			await queryClient.cancelQueries({ queryKey });
			const previous = queryClient.getQueryData<NotificationList>(queryKey);
			if (previous) {
				queryClient.setQueryData<NotificationList>(
					queryKey,
					applyChange(previous, change),
				);
			}
			return { previous };
		},
		onError: (_error, _change, context) => {
			if (context?.previous) {
				queryClient.setQueryData(queryKey, context.previous);
			}
		},
		// Refetch only after the last of several quick clicks, or an early
		// refetch would undo the optimistic state of the ones still in flight.
		onSettled: () => {
			if (queryClient.isMutating({ mutationKey: notificationMutationKey }) > 1)
				return;
			return queryClient.invalidateQueries({ queryKey });
		},
	});
}
