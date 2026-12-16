import type { NotificationList } from "@/lib/types/notification";
import { api } from "./client";

export const getNotifications = () =>
	api.get("api/notifications").json<NotificationList>();

export const markNotificationRead = (id: string) =>
	api.put(`api/notifications/${id}/read`);

export const hideNotification = (id: string) =>
	api.put(`api/notifications/${id}/hide`);

export const markAllNotificationsRead = () =>
	api.put("api/notifications/read-all");
