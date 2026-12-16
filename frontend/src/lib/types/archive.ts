import type { Priorities } from "./item";

export interface ArchivedItem {
	id: string;
	name: string;
	description: string;
	priority: Priorities;
	categoryId: string | null;
	assigneeUserId: string | null;
	/** Assigned to someone no longer in the workspace; assigneeUserId is null. */
	assigneeIsFormer?: boolean;
	sourceBoardName: string | null;
	archivedByUserId: string | null;
	/** Archived by someone who left; archivedByUserId is null. */
	archivedByIsFormer?: boolean;
	archivedAt: string;
}
