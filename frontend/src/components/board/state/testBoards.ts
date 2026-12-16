import type { Board } from "@/lib/types/board";
import type { Item } from "@/lib/types/item";
import { Priorities } from "@/lib/types/item";

/** A board with one item per name, for the board state tests. */
export function makeBoard(
	id: string,
	itemNames: Array<string>,
	extra: Partial<Board> = {},
): Board {
	const items = itemNames.map(
		(name, i): Item => ({
			id: `${id}-${i}`,
			boardId: id,
			name,
			description: "",
			categoryId: null,
			assigneeUserId: null,
			colorTag: null,
			previousItem: i === 0 ? null : `${id}-${i - 1}`,
			priority: Priorities.None,
		}),
	);
	return {
		id,
		name: id,
		description: "",
		previousBoard: null,
		boardColorId: "c1",
		boardColor: { id: "c1", name: "Blue", hexCode: "#0000ff" },
		items,
		...extra,
	};
}
