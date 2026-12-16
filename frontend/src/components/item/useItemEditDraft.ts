import { useState } from "react";
import type { Item } from "@/lib/types/item";

export type EditableField =
	| "name"
	| "description"
	| "priority"
	| "categoryId"
	| "assigneeUserId";

export type ItemEditValues = Pick<Item, EditableField>;

export interface ItemEditConflict {
	field: EditableField;
	/** The value someone else saved while this dialog was open. */
	theirs: Item[EditableField];
}

const EDITABLE_FIELDS: ReadonlyArray<EditableField> = [
	"name",
	"description",
	"priority",
	"categoryId",
	"assigneeUserId",
];

/**
 * Stands in for an assignee who left: the server withholds their id. The
 * assignee select shows it as "Former collaborator", and it is never saved,
 * because it only ever equals the untouched original.
 */
export const FORMER_ASSIGNEE = "__former_assignee__";

function pickEditable(item: Item): ItemEditValues {
	return {
		name: item.name,
		description: item.description,
		priority: item.priority,
		categoryId: item.categoryId ?? null,
		assigneeUserId: item.assigneeIsFormer
			? FORMER_ASSIGNEE
			: (item.assigneeUserId ?? null),
	};
}

/**
 * Edit-dialog draft. The form is built from a snapshot taken when the dialog
 * opens, so a live update from another user never changes what the user is
 * looking at. Instead, any editable field where the live item differs from
 * the snapshot is reported as a conflict, and the user picks their version or
 * the other user's before saving.
 */
export function useItemEditDraft(
	item: Item,
	options: { trackAssignee?: boolean } = {},
) {
	// The snapshot is taken from the live item on mount, and again on reset.
	const [snapshot, setSnapshot] = useState(() => pickEditable(item));
	const [edits, setEdits] = useState<Partial<ItemEditValues>>({});

	const liveValues = pickEditable(item);
	const base = snapshot;

	/** Value to show in the form. */
	const fieldValue = <TField extends EditableField>(
		field: TField,
	): Item[TField] =>
		// null is a real edit (cleared category or assignee), so test for undefined.
		(edits[field] !== undefined ? edits[field] : base[field]) as Item[TField];

	/** Value the field is compared against to decide whether it changed. */
	const originalOf = <TField extends EditableField>(
		field: TField,
	): Item[TField] => base[field] as Item[TField];

	const setField = <TField extends EditableField>(
		field: TField,
		value: Item[TField],
	) => {
		setEdits((prev) => ({ ...prev, [field]: value }));
	};

	const conflicts: Array<ItemEditConflict> = [];
	for (const field of EDITABLE_FIELDS) {
		// Private workspaces hide the assignee, so a conflict there can't be resolved.
		if (field === "assigneeUserId" && options.trackAssignee === false) continue;
		const live = liveValues[field];
		if (live !== base[field] && live !== fieldValue(field)) {
			conflicts.push({ field, theirs: live });
		}
	}

	/** Adopt the live value and drop any edit of this field. */
	const acceptTheirs = (field: EditableField) => {
		setSnapshot({ ...base, [field]: liveValues[field] });
		setEdits((prev) => {
			const next = { ...prev };
			delete next[field];
			return next;
		});
	};

	/** Keep the form's value; it replaces the live value on save. */
	const keepMine = (field: EditableField) => {
		const mine = fieldValue(field);
		setSnapshot({ ...base, [field]: liveValues[field] });
		setEdits((prev) => ({ ...prev, [field]: mine }));
	};

	/** After a save: the saved values become the new starting point. */
	const commit = (saved: Partial<ItemEditValues> = {}) => {
		setSnapshot({
			name: fieldValue("name"),
			description: fieldValue("description"),
			priority: fieldValue("priority"),
			categoryId: fieldValue("categoryId"),
			assigneeUserId: fieldValue("assigneeUserId"),
			...saved,
		});
		setEdits({});
	};

	/** Forget everything and start again from the live item. */
	const reset = () => {
		setSnapshot(pickEditable(item));
		setEdits({});
	};

	return {
		fieldValue,
		originalOf,
		setField,
		conflicts,
		acceptTheirs,
		keepMine,
		commit,
		reset,
	};
}
