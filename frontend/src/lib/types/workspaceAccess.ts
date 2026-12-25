import type { BoardColor } from "./board";

export const WorkspacePermissions = [
	"read",
	"edit",
	"delete",
	"admin",
	"owner",
] as const;

export type WorkspacePermission = (typeof WorkspacePermissions)[number];

export type WorkspaceAccess = {
	userId: string;
	workspaceId: string;
	permission: WorkspacePermission;
	id: string;
	username: string;
	avatarColor?: BoardColor | null;
};

/** Mirrors the backend's EmailNotificationInterval enum, sent by name. In the order the select shows them. */
export const EMAIL_INTERVALS = [
	"off",
	"hourly",
	"sixHours",
	"daily",
	"threeDays",
	"weekly",
	"monthly",
] as const;

export type EmailInterval = (typeof EMAIL_INTERVALS)[number];

/** How often the signed-in user is emailed about new notifications in one shared workspace. */
export type WorkspaceEmailNotifications = {
	workspaceId: string;
	workspaceName: string;
	interval: EmailInterval;
};
