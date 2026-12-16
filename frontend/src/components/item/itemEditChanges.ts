import type { Priorities } from "@/lib/types/item";

export interface ItemEditBaseline {
	name: string;
	description: string;
	priority: Priorities;
	categoryId: string | null;
	assigneeUserId: string | null;
}

export interface ItemEditDraft {
	name: string;
	description: string;
	priority: Priorities;
	categoryId: string | null;
	assigneeUserId: string | null;
	/** Private workspaces do not show an assignee, so that field is not a change. */
	trackAssignee: boolean;
	moveToBoardId: string | null;
}

/** One count per field that would be written on save. */
export function countItemEditChanges(
	baseline: ItemEditBaseline,
	draft: ItemEditDraft,
): number {
	let count = 0;
	if (draft.name.trim() !== baseline.name) count += 1;
	if (draft.description !== baseline.description) count += 1;
	if (draft.priority !== baseline.priority) count += 1;
	if (draft.categoryId !== baseline.categoryId) count += 1;
	if (draft.trackAssignee && draft.assigneeUserId !== baseline.assigneeUserId) {
		count += 1;
	}
	if (draft.moveToBoardId) count += 1;
	return count;
}
