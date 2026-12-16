/** Mirrors the backend's NotificationKind enum, sent by name. */
export type NotificationKind =
	| "None"
	| "ItemAssigned"
	| "PermissionChanged"
	| "WorkspaceLoggingEnabled"
	| "WorkspaceLoggingDisabled"
	| "WorkspaceLogRetentionChanged";

/** Mirrors the backend's NotificationCategory enum, sent by name. */
export type NotificationCategory = "Info" | "Warning" | "Error" | "Marketing";

/**
 * Snapshot taken when the notification was created. Never holds people's
 * names: the actor is `actorUserId`, resolved to a name when shown.
 */
export interface NotificationData {
	workspaceId?: string | null;
	workspaceName?: string | null;
	boardId?: string | null;
	boardName?: string | null;
	itemName?: string | null;
	from?: string | null;
	to?: string | null;
}

export interface AppNotification {
	id: string;
	kind: NotificationKind;
	category: NotificationCategory;
	/** Null for system notifications and once the actor's account is deleted. */
	actorUserId: string | null;
	entityId: string | null;
	data: NotificationData | null;
	isRead: boolean;
	createdAt: string;
}

export interface NotificationList {
	/** Every visible unread notification, not only the ones in `items`. */
	unreadCount: number;
	/** The newest visible notifications, newest first (at most 50). */
	items: Array<AppNotification>;
}
