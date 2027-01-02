import type { WorkspacePermission } from "@/lib/types/workspaceAccess";

/** Mirrors the backend's WorkspaceLogAction enum, sent by name. */
export const WORKSPACE_LOG_ACTIONS = [
	"ItemCreated",
	"ItemUpdated",
	"ItemMoved",
	"ItemsMoved",
	"ItemsCategoryChanged",
	"ItemsPriorityChanged",
	"ItemArchived",
	"ArchivedItemCreated",
	"ArchivedItemsDeleted",
	"ArchivedItemsRestored",
	"ItemsArchived",
	"BoardCreated",
	"BoardsCreatedFromTemplate",
	"BoardUpdated",
	"BoardMoved",
	"BoardCleared",
	"BoardDeleted",
	"CategoryCreated",
	"CategoryUpdated",
	"CategoryDeleted",
	"MemberAdded",
	"MemberPermissionChanged",
	"MemberRemoved",
	"MemberJoined",
	"InviteCreated",
	"InviteDeleted",
	"MemberLeft",
	"WorkspaceUpdated",
	"LogRetentionChanged",
] as const;

export type WorkspaceLogAction = (typeof WORKSPACE_LOG_ACTIONS)[number];

export type WorkspaceLogEntityType =
	| "Item"
	| "Board"
	| "Category"
	| "Member"
	| "Invite"
	| "Workspace";

/** The snapshot stored with an entry. Which fields are present depends on the action. */
export interface WorkspaceLogPayload {
	name?: string;
	boardName?: string;
	names?: Array<string>;
	count?: number;
	itemCount?: number;
	toBoard?: string;
	fromBoard?: string;
	categoryName?: string;
	priority?: string;
	fromDays?: number;
	toDays?: number;
	/** Member*: [from, to]. from is null when added, to is null when removed. */
	permission?: [WorkspacePermission | null, WorkspacePermission | null];
	/** Invite*. */
	defaultPermission?: WorkspacePermission;
	/**
	 * WorkspaceUpdated has `name: [from, to]`, or what changed about the icon. ItemUpdated may have
	 * `assignee: [from, to]`, each null when unassigned.
	 */
	changes?: {
		name?: [string | null, string | null];
		iconChanged?: true;
		colorChanged?: true;
		assignee?: [WorkspaceLogPerson | null, WorkspaceLogPerson | null];
	} & Record<string, unknown>;
}

/** Both null when the person left the workspace or deleted their account. */
export interface WorkspaceLogPerson {
	userId: string | null;
	displayName: string | null;
}

export interface WorkspaceLogEntry {
	id: string;
	action: WorkspaceLogAction;
	entityType: WorkspaceLogEntityType;
	entityId: string | null;
	actor: WorkspaceLogPerson;
	/** The member a Member* entry is about; null for other actions. */
	subject: WorkspaceLogPerson | null;
	payload: WorkspaceLogPayload;
	createdAt: string;
}

export interface WorkspaceLogsPage {
	items: Array<WorkspaceLogEntry>;
	nextCursor: string | null;
}
