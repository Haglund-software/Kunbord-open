import type { QueryClient } from "@tanstack/react-query";
import type { Board, BoardHeader } from "@/lib/types/board";
import type { Item } from "@/lib/types/item";
import { Priorities } from "@/lib/types/item";
import { queryKeys } from "@/queries";

/** What `GET api/board/names` returns for these boards. */
export const toHeaders = (boards: Array<Board>): Array<BoardHeader> =>
	boards.map(({ items: _, ...header }) => header);

/** Caches boards and all their items, as if they had just been fetched. */
export function cacheBoards(
	queryClient: QueryClient,
	workspaceId: string,
	boards: Array<Board>,
) {
	for (const { id, items } of boards) {
		queryClient.setQueryData(queryKeys.boardItems(workspaceId, id), items);
	}
	queryClient.setQueryData(
		queryKeys.boardNames(workspaceId),
		toHeaders(boards),
	);
}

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
