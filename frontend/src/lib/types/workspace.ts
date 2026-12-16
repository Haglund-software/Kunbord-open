import type { WorkspacePermission } from "@/lib/types/workspaceAccess";

export enum WorkspacePublicity {
	private = 0,
	shared = 1,
}

export interface Workspace {
	id: string;
	name: string;
	boardCount: number;
	createdAt: string;
	numberOfMembers: number;
	updatedAt: string;
	publicity: WorkspacePublicity | "private" | "shared";
	access?: WorkspacePermission;
}
