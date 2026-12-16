import { useState } from "react";

/**
 * Selected ids in a list. Ids that are no longer available (removed, or
 * filtered out by search) are dropped from the result, so actions only ever
 * touch items the user can see.
 */
export function useListSelection(availableIds: ReadonlySet<string>) {
	const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
	const selectedIds = [...selected].filter((id) => availableIds.has(id));

	const update = (ids: ReadonlyArray<string>, checked: boolean) => {
		setSelected((prev) => {
			const next = new Set(prev);
			for (const id of ids) {
				if (checked) next.add(id);
				else next.delete(id);
			}
			return next;
		});
	};

	return {
		selectedIds,
		isSelected: (id: string) => selected.has(id) && availableIds.has(id),
		toggle: (id: string) => update([id], !selected.has(id)),
		setMany: update,
		clear: () => setSelected(new Set()),
	};
}
