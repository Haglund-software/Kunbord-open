import type { BoardColor } from "./board";

export enum Priorities {
	None = 0,
	Lowest = 1,
	Low = 2,
	Medium = 3,
	High = 4,
	Highest = 5,
}

export interface Item {
	boardId: string;
	description: string;
	previousItem: string | null;
	id: string;
	name: string;
	colorTag: BoardColor | null;
	priority: Priorities;
	categoryId: string | null;
	/** Set on shared workspaces. Null when the item is unassigned. */
	assigneeUserId: string | null;
	/** Assigned to someone no longer in the workspace; assigneeUserId is null. */
	assigneeIsFormer?: boolean;
}
