import type { WorkspacePermission } from "@/lib/types/workspaceAccess";

export enum WorkspacePublicity {
	private = 0,
	shared = 1,
}

export const WORKSPACE_NAME_MAX = 50;

export type WorkspaceIconName =
	| "astroid"
	| "bird"
	| "bug"
	| "clover"
	| "club"
	| "coffee"
	| "duck"
	| "feather"
	| "flower"
	| "leaf"
	| "mountain"
	| "rose"
	| "spade"
	| "sprout"
	| "stone"
	| "volcano";

export interface WorkspaceAppearance {
	/** Null shows the first letter of the name. */
	icon: WorkspaceIconName | null;
	/** Chosen instead of the icon's default colour. Null follows the icon. */
	colorId: string | null;
}

export interface Workspace extends Partial<WorkspaceAppearance> {
	id: string;
	name: string;
	boardCount: number;
	createdAt: string;
	numberOfMembers: number;
	updatedAt: string;
	publicity: WorkspacePublicity | "private" | "shared";
	access?: WorkspacePermission;
}

export interface WorkspaceItemCount {
	workspaceId: string;
	itemCount: number;
}
