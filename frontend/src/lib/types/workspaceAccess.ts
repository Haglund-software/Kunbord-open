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
